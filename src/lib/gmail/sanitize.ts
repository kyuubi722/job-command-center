import { parseDocument } from "htmlparser2";
import type { ChildNode, Element } from "domhandler";

/**
 * Deterministic email sanitizer. Pure, no I/O.
 * Email content is untrusted: anything a human would not see (hidden text,
 * tracking pixels, invisible characters) must never reach the model.
 */

export const MAX_BODY_CHARS = 8000;
export const TRUNCATION_MARKER = "\n[truncated]";

// Zero-width, soft hyphen, bidi controls, BOM, word joiner & invisible operators.
const INVISIBLE_CHARS =
  /[­͏؜ᅟᅠ឴឵᠎​-‏‪-‮⁠-⁯ㅤ﻿ﾠ]/g;

const SKIP_TAGS = new Set([
  "script", "style", "head", "title", "noscript", "template", "iframe",
  "object", "embed", "svg", "img", "picture", "video", "audio", "canvas",
  "meta", "link", "button", "input", "select", "textarea",
]);

const BLOCK_TAGS = new Set([
  "p", "div", "br", "tr", "li", "ul", "ol", "table", "h1", "h2", "h3", "h4",
  "h5", "h6", "section", "article", "header", "footer", "hr", "pre", "dl", "dt", "dd",
]);

const QUOTE_CLASSES = ["gmail_quote", "gmail_extra", "moz-cite-prefix", "yahoo_quoted", "protonmail_quote"];
const QUOTE_IDS = ["divrplyfwdmsg", "appendonsend", "mail-app-auto-quote"];

function isInvisibleColor(value: string): boolean {
  const v = value.replace(/\s+/g, "").replace(/!important/, "").toLowerCase();
  if (v === "white" || v === "transparent" || v === "#fff" || v === "#ffffff" || v === "#fffffff0") return true;
  if (/^#ffffff[0-9a-f]{2}$/.test(v) && v.endsWith("00")) return true;
  if (/^rgb\(255,255,255\)$/.test(v)) return true;
  if (/^(rgba|hsla)\(.*,0(\.0+)?\)$/.test(v)) return true;
  if (/^rgba\(255,255,255,/.test(v)) return true;
  return false;
}

function isZeroSize(value: string): boolean {
  return /^0*\.?0*(px|pt|em|rem|%|ex|ch|vw|vh)?$/.test(value.replace(/\s+/g, "").replace(/!important/, "").toLowerCase());
}

/** Declared font-size of an inline style: "zero", "visible" (any other value) or null when absent. */
function fontSizeState(style: string | undefined): "zero" | "visible" | null {
  let state: "zero" | "visible" | null = null;
  for (const d of (style ?? "").split(";")) {
    const i = d.indexOf(":");
    if (i < 0 || d.slice(0, i).trim().toLowerCase() !== "font-size") continue;
    const val = d.slice(i + 1).trim().toLowerCase().replace(/\s*!important/, "");
    state = isZeroSize(val) ? "zero" : "visible";
  }
  return state;
}

export function isHiddenByStyle(style: string, { ignoreFontSize = false } = {}): boolean {
  const decls = style.split(";");
  let overflowHidden = false;
  let zeroBox = false;
  for (const d of decls) {
    const i = d.indexOf(":");
    if (i < 0) continue;
    const prop = d.slice(0, i).trim().toLowerCase();
    const val = d.slice(i + 1).trim().toLowerCase().replace(/\s*!important/, "");
    switch (prop) {
      case "display":
        if (val === "none") return true;
        break;
      case "visibility":
        if (val === "hidden" || val === "collapse") return true;
        break;
      case "font-size":
        if (!ignoreFontSize && isZeroSize(val)) return true;
        break;
      case "opacity":
        if (/^0*\.?0*$/.test(val) || val === "0%") return true;
        break;
      case "color":
        if (isInvisibleColor(val)) return true;
        break;
      case "overflow":
        if (val === "hidden") overflowHidden = true;
        break;
      case "max-height":
      case "max-width":
      case "height":
      case "width":
        if (isZeroSize(val)) zeroBox = true;
        break;
      case "text-indent":
        if (/^-\d{3,}/.test(val)) return true;
        break;
    }
  }
  return overflowHidden && zeroBox;
}

/**
 * font-size is inherited, so `font-size:0` only hides text until a descendant sets its own
 * size (layout tricks such as MJML wrap whole emails in `font-size:0` tables). It is therefore
 * tracked separately in htmlToText rather than hiding the whole subtree here.
 */
function isHiddenElement(el: Element): boolean {
  const a = el.attribs;
  if ("hidden" in a) return true;
  if (a.style && isHiddenByStyle(a.style, { ignoreFontSize: true })) return true;
  // Legacy <font color="white"> / bgcolor-less white text.
  if (el.name === "font" && a.color && isInvisibleColor(a.color)) return true;
  return false;
}

function isQuoteBlock(el: Element): boolean {
  if (el.name === "blockquote") return true;
  const cls = (el.attribs.class ?? "").toLowerCase().split(/\s+/);
  if (QUOTE_CLASSES.some((c) => cls.includes(c))) return true;
  const id = (el.attribs.id ?? "").toLowerCase();
  return QUOTE_IDS.includes(id);
}

function isElement(n: ChildNode): n is Element {
  return n.type === "tag" || n.type === "script" || n.type === "style";
}

/** Convert HTML to text, dropping hidden/quoted/non-visible content. */
export function htmlToText(html: string): string {
  const doc = parseDocument(html);
  const out: string[] = [];
  const walk = (nodes: ChildNode[], zeroFont = false) => {
    for (const n of nodes) {
      if (n.type === "text") {
        if (!zeroFont) out.push(n.data);
      } else if (isElement(n)) {
        if (SKIP_TAGS.has(n.name) || isHiddenElement(n) || isQuoteBlock(n)) continue;
        const block = BLOCK_TAGS.has(n.name);
        if (block) out.push("\n");
        if (n.name === "td" || n.name === "th") out.push(" ");
        walk(n.children, fontSizeState(n.attribs.style) === "zero" || (zeroFont && fontSizeState(n.attribs.style) !== "visible"));
        if (block) out.push("\n");
      } else if ("children" in n) {
        walk((n as unknown as { children: ChildNode[] }).children, zeroFont);
      }
      // comments, directives, CDATA are dropped
    }
  };
  walk(doc.children);
  return out.join("");
}

const QUOTE_HEADER_ONE_LINE = /^\s*(on|am|le|el)\s.{5,200}\b(wrote|schrieb|a écrit|escribió):\s*$/i;
const QUOTE_HEADER_START = /^\s*(on|am|le|el)\s.{0,200}$/i;
const ORIGINAL_MESSAGE = /^\s*[-_=*\s]*(original message|forwarded message|reply message)[-_=*\s]*$/i;
const SIG_MOBILE = /^\s*(sent from my (iphone|ipad|android|phone|mobile|galaxy|samsung)|sent from (outlook|mail|yahoo mail|gmail)|get outlook for (ios|android))/i;
const OUTLOOK_HEADER = /^\s*(from|von|de):\s.+/i;
const OUTLOOK_HEADER_FOLLOW = /^\s*(sent|date|to|subject|cc|gesendet|an|betreff|envoy[ée]|objet):\s/i;
const FOOTER_START =
  /^\s*(this (e-?mail|message)( and any attachments?)? (is|are|may be|contains?) (confidential|intended|privileged)|the information (contained )?in this (e-?mail|message)|confidentiality notice|disclaimer:|if you (are not|have received this)|you (are )?receiv(ed|ing) this (e-?mail|message) because|to unsubscribe|unsubscribe from|manage (your )?(email )?(preferences|subscriptions?)|click here to unsubscribe)/i;
const FOOTER_LINE = /^\s*(unsubscribe|view (this email )?in (your )?browser|privacy (policy|notice)|terms (of (service|use))?|update (your )?(email )?preferences)\b.{0,80}$/i;

/** Line-based cleanup shared by plain-text and HTML-derived text. */
export function cleanText(input: string): string {
  const text = input.replace(/\r\n?/g, "\n").replace(INVISIBLE_CHARS, "").replace(/ /g, " ");
  const lines = text.split("\n");
  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmedEnd = line.replace(/\s+$/, "");
    // Everything after these markers is quoted history, signature or footer.
    if (ORIGINAL_MESSAGE.test(line)) break;
    if (QUOTE_HEADER_ONE_LINE.test(line)) break;
    if (QUOTE_HEADER_START.test(line) && /wrote:\s*$/i.test(`${line} ${lines[i + 1] ?? ""}`.trim()) && !/wrote:\s*$/i.test(line)) break;
    if (/^_{10,}\s*$/.test(line.trim()) && OUTLOOK_HEADER.test(lines[i + 1] ?? "")) break;
    if (OUTLOOK_HEADER.test(line) && [1, 2, 3, 4].some((k) => OUTLOOK_HEADER_FOLLOW.test(lines[i + k] ?? ""))) break;
    if (trimmedEnd === "--") break; // RFC 3676 signature delimiter ("-- ")
    if (SIG_MOBILE.test(line)) break;
    if (FOOTER_START.test(line)) break;
    if (/^\s*>/.test(line)) continue;
    if (FOOTER_LINE.test(line)) continue;
    kept.push(line.replace(/[ \t]+/g, " ").trim());
  }
  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function cap(s: string): string {
  if (s.length <= MAX_BODY_CHARS) return s;
  return s.slice(0, MAX_BODY_CHARS) + TRUNCATION_MARKER;
}

export function sanitizeEmail({ html, text }: { html?: string | null; text?: string | null }): string {
  const plain = text?.trim();
  const source = plain ? plain : html ? htmlToText(html) : "";
  return cap(cleanText(source));
}
