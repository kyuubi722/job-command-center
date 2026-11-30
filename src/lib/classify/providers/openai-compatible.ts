import { buildUserContent, loadClassifierPrompt, type EmailInput } from "../prompt";
import { CLASSIFICATION_JSON_SCHEMA } from "../schema";
import { parseJsonOutput, ProviderError, timeoutMs, type ClassifierProvider, type Env } from "./types";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-20b";

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai";
const GROQ_BASE_URL = "https://api.groq.com/openai/v1";

/**
 * "json_schema": response_format { type: "json_schema", json_schema: { name, strict: true, schema } }.
 * "json_object": valid JSON only, so the schema is appended to the system prompt instead.
 */
export type ResponseMode = "json_schema" | "json_object";

export type OpenAICompatibleConfig = {
  name: string;
  baseUrl: string;
  apiKey: string | undefined;
  model: string;
  mode: ResponseMode;
  timeoutMs: number;
  fetch?: typeof fetch;
};

type ChatResponse = {
  choices?: { finish_reason?: string | null; message?: { content?: string | null; refusal?: string | null } }[];
};

/** Chat Completions over plain fetch, for any OpenAI-compatible endpoint. */
export function createOpenAICompatibleProvider(cfg: OpenAICompatibleConfig): ClassifierProvider {
  return {
    name: cfg.name,
    model: cfg.model,
    isConfigured: () => Boolean(cfg.apiKey?.trim()),
    async classify(email: EmailInput) {
      let system = loadClassifierPrompt();
      const responseFormat =
        cfg.mode === "json_schema"
          ? { type: "json_schema", json_schema: { name: "classification", strict: true, schema: CLASSIFICATION_JSON_SCHEMA } }
          : { type: "json_object" };
      if (cfg.mode === "json_object") {
        system += `\n\nThe JSON object must match this JSON schema exactly:\n${JSON.stringify(CLASSIFICATION_JSON_SCHEMA)}`;
      }
      const res = await (cfg.fetch ?? fetch)(`${cfg.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: 4096, // headroom for reasoning models, which spend tokens before the answer
          messages: [
            { role: "system", content: system },
            { role: "user", content: buildUserContent(email) },
          ],
          response_format: responseFormat,
        }),
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
      if (!res.ok) throw new ProviderError(`HTTP ${res.status}`);
      let data: ChatResponse;
      try {
        data = (await res.json()) as ChatResponse;
      } catch {
        throw new ProviderError("invalid JSON");
      }
      const choice = data.choices?.[0];
      if (!choice) throw new ProviderError("no choices");
      if (choice.message?.refusal || choice.finish_reason === "content_filter") throw new ProviderError("refusal");
      if (choice.finish_reason === "length") throw new ProviderError("max_tokens");
      const content = choice.message?.content;
      if (typeof content !== "string" || content.trim() === "") throw new ProviderError("empty output");
      return parseJsonOutput(content);
    },
  };
}

/** Groq enforces json_schema only on some models; everything else gets json_object (docs: console.groq.com/docs/structured-outputs). */
const GROQ_JSON_SCHEMA_MODELS = /^(openai\/gpt-oss-|qwen\/qwen3\.8|meta-models\/muse-spark)/;

export function createGeminiProvider(env: Env = process.env, fetchImpl?: typeof fetch): ClassifierProvider {
  return createOpenAICompatibleProvider({
    name: "gemini",
    baseUrl: GEMINI_BASE_URL,
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
    mode: "json_schema",
    timeoutMs: timeoutMs(env),
    fetch: fetchImpl,
  });
}

export function createGroqProvider(env: Env = process.env, fetchImpl?: typeof fetch): ClassifierProvider {
  const model = env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
  return createOpenAICompatibleProvider({
    name: "groq",
    baseUrl: GROQ_BASE_URL,
    apiKey: env.GROQ_API_KEY,
    model,
    mode: GROQ_JSON_SCHEMA_MODELS.test(model) ? "json_schema" : "json_object",
    timeoutMs: timeoutMs(env),
    fetch: fetchImpl,
  });
}
