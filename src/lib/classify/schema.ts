import { ApplicationStatus } from "@/generated/prisma/enums";

// Imported from the enums file, not applications.ts, so the eval script never opens a DB connection.
const STATUS_ORDER = Object.values(ApplicationStatus);
export type { ApplicationStatus };

export type Classification = {
  isJobRelated: boolean;
  status: ApplicationStatus | null;
  company: string | null;
  role: string | null;
};

const nullable = (type: "string") => ({ anyOf: [{ type }, { type: "null" }] });

/** JSON Schema sent as `output_config.format`; the model's reply is still validated below. */
export const CLASSIFICATION_JSON_SCHEMA = {
  type: "object",
  properties: {
    isJobRelated: { type: "boolean" },
    status: { anyOf: [{ type: "string", enum: [...STATUS_ORDER] }, { type: "null" }] },
    company: nullable("string"),
    role: nullable("string"),
  },
  required: ["isJobRelated", "status", "company", "role"],
  additionalProperties: false,
} as const;

export class InvalidClassificationError extends Error {}

function nameOrNull(value: unknown, field: string): string | null {
  if (value === null) return null;
  if (typeof value !== "string") throw new InvalidClassificationError(`${field} must be a string or null`);
  const trimmed = value.trim();
  if (trimmed.length > 200) throw new InvalidClassificationError(`${field} is too long`);
  return trimmed === "" ? null : trimmed;
}

/** Guard for untrusted model output: exact shape, known status, consistent flags. */
export function validateClassification(value: unknown): Classification {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new InvalidClassificationError("output is not an object");
  }
  const o = value as Record<string, unknown>;
  if (typeof o.isJobRelated !== "boolean") throw new InvalidClassificationError("isJobRelated must be boolean");
  let status: ApplicationStatus | null = null;
  if (o.status !== null) {
    if (typeof o.status !== "string" || !(STATUS_ORDER as string[]).includes(o.status)) {
      throw new InvalidClassificationError(`unknown status: ${String(o.status)}`);
    }
    status = o.status as ApplicationStatus;
  }
  if (o.isJobRelated && status === null) throw new InvalidClassificationError("job-related email needs a status");
  if (!o.isJobRelated && status !== null) throw new InvalidClassificationError("unrelated email must have null status");
  return {
    isJobRelated: o.isJobRelated,
    status,
    company: nameOrNull(o.company, "company"),
    role: nameOrNull(o.role, "role"),
  };
}
