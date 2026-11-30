import Anthropic from "@anthropic-ai/sdk";
import { buildUserContent, loadClassifierPrompt, type EmailInput } from "../prompt";
import { CLASSIFICATION_JSON_SCHEMA } from "../schema";
import { parseJsonOutput, ProviderError, timeoutMs, type ClassifierProvider, type Env } from "./types";

export const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-5-5";

export type AnthropicLike = Pick<Anthropic, "messages">;

/**
 * Anthropic Messages API via the official SDK. Structured output: `output_config.format` with the
 * JSON schema (constrained decoding). Retries are off so a failing provider hands over to the next
 * one quickly instead of retrying inside the SDK.
 */
export function createAnthropicProvider(env: Env = process.env, client?: AnthropicLike): ClassifierProvider {
  let shared: AnthropicLike | undefined = client;
  return {
    name: "anthropic",
    model: env.CLASSIFIER_MODEL?.trim() || env.ANTHROPIC_MODEL?.trim() || DEFAULT_ANTHROPIC_MODEL,
    // The SDK reads either variable.
    isConfigured: () => Boolean(env.ANTHROPIC_API_KEY?.trim() || env.ANTHROPIC_AUTH_TOKEN?.trim()),
    async classify(email: EmailInput) {
      shared ??= new Anthropic();
      const response = await shared.messages.create(
        {
          model: this.model,
          max_tokens: 2048,
          system: loadClassifierPrompt(),
          output_config: {
            effort: "low",
            format: { type: "json_schema", schema: CLASSIFICATION_JSON_SCHEMA as unknown as Record<string, unknown> },
          },
          messages: [{ role: "user", content: buildUserContent(email) }],
        },
        { timeout: timeoutMs(env), maxRetries: 0 },
      );
      if (response.stop_reason === "refusal") throw new ProviderError("refusal");
      if (response.stop_reason === "max_tokens") throw new ProviderError("max_tokens");
      const text = response.content.find((b) => b.type === "text");
      if (!text || text.type !== "text") throw new ProviderError("no text block");
      return parseJsonOutput(text.text);
    },
  };
}
