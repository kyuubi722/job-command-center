import Anthropic from "@anthropic-ai/sdk";
import { buildUserContent, SYSTEM_PROMPT, type EmailInput } from "./prompt";
import { CLASSIFICATION_JSON_SCHEMA, InvalidClassificationError, validateClassification, type Classification } from "./schema";

export const DEFAULT_CLASSIFIER_MODEL = "claude-haiku-5-5";

export type ClassifierClient = Pick<Anthropic, "messages">;

let shared: Anthropic | undefined;
function defaultClient(): Anthropic {
  return (shared ??= new Anthropic());
}

/** One Messages API call per email; structured output, then validated before anyone uses it. */
export async function classifyEmail(
  email: EmailInput,
  client: ClassifierClient = defaultClient(),
): Promise<Classification> {
  const response = await client.messages.create({
    model: process.env.CLASSIFIER_MODEL || DEFAULT_CLASSIFIER_MODEL,
    max_tokens: 2048,
    system: SYSTEM_PROMPT,
    output_config: {
      effort: "low",
      format: { type: "json_schema", schema: CLASSIFICATION_JSON_SCHEMA as unknown as Record<string, unknown> },
    },
    messages: [{ role: "user", content: buildUserContent(email) }],
  });

  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
    throw new InvalidClassificationError(`no usable output (stop_reason: ${response.stop_reason})`);
  }
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new InvalidClassificationError("response has no text block");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.text);
  } catch {
    throw new InvalidClassificationError("response is not valid JSON");
  }
  return validateClassification(parsed);
}
