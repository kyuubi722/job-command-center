export { classifyEmail, DEFAULT_CLASSIFIER_MODEL, AllProvidersFailedError, type ClassifyOutcome } from "./classifier";
export { classifyPending, type ClassifyResult } from "./apply";
export { validateClassification, InvalidClassificationError, type Classification } from "./schema";
export { isClassifierConfigured } from "./config";
