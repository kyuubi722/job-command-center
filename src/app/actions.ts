"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import {
  createApplication,
  deleteApplication,
  isStatus,
  updateApplicationNotes,
  updateApplicationStatus,
} from "@/lib/applications";
import { addSenderRule, removeSenderRule } from "@/lib/sender-rules-store";
import type { SenderRuleKind, SenderRules } from "@/lib/sender-rules";
import type { ApplicationStatus } from "@/generated/prisma/client";

export type ActionResult = { ok: true } | { ok: false; error: string };

async function requireUserId(): Promise<string> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) throw new Error("Unauthorized");
  return id;
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function validId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && id.length <= 64;
}

export async function moveApplication(id: string, status: ApplicationStatus): Promise<ActionResult> {
  const userId = await requireUserId();
  if (!validId(id)) return { ok: false, error: "Invalid application." };
  if (!isStatus(status)) return { ok: false, error: "Invalid status." };
  const found = await updateApplicationStatus(userId, id, status);
  if (!found) return { ok: false, error: "Application not found." };
  revalidatePath("/");
  revalidatePath(`/applications/${id}`);
  return { ok: true };
}

export async function addApplication(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const userId = await requireUserId();
  const company = cleanText(formData.get("company"), 120);
  const role = cleanText(formData.get("role"), 160);
  if (!company || !role) return { ok: false, error: "Company and role are required." };
  const rawDate = cleanText(formData.get("appliedAt"), 10);
  let appliedAt: Date | null = null;
  if (rawDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return { ok: false, error: "Invalid date." };
    appliedAt = new Date(`${rawDate}T00:00:00.000Z`);
    if (Number.isNaN(appliedAt.getTime())) return { ok: false, error: "Invalid date." };
  }
  await createApplication(userId, { company, role, appliedAt });
  revalidatePath("/");
  return { ok: true };
}

export async function saveNotes(id: string, _prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const userId = await requireUserId();
  if (!validId(id)) return { ok: false, error: "Invalid application." };
  const notes = cleanText(formData.get("notes"), 5000);
  const found = await updateApplicationNotes(userId, id, notes || null);
  if (!found) return { ok: false, error: "Application not found." };
  revalidatePath("/");
  revalidatePath(`/applications/${id}`);
  return { ok: true };
}

export async function removeApplication(id: string): Promise<void> {
  const userId = await requireUserId();
  if (!validId(id)) throw new Error("Invalid application.");
  await deleteApplication(userId, id);
  revalidatePath("/");
  redirect("/");
}

export type SenderRulesResult = { ok: true; rules: SenderRules } | { ok: false; error: string };

function parseKind(value: unknown): SenderRuleKind | null {
  return value === "WATCH" || value === "IGNORE" ? value : null;
}

export async function addSenderRuleAction(
  kind: SenderRuleKind,
  _prev: SenderRulesResult | null,
  formData: FormData,
): Promise<SenderRulesResult> {
  const userId = await requireUserId();
  if (!parseKind(kind)) return { ok: false, error: "Invalid list." };
  const res = await addSenderRule(userId, kind, formData.get("pattern"));
  if (res.ok) revalidatePath("/");
  return res;
}

export async function removeSenderRuleAction(kind: SenderRuleKind, pattern: string): Promise<SenderRulesResult> {
  const userId = await requireUserId();
  if (!parseKind(kind)) return { ok: false, error: "Invalid list." };
  const res = await removeSenderRule(userId, kind, pattern);
  if (res.ok) revalidatePath("/");
  return res;
}
