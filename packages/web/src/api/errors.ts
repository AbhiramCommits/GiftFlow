export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export interface FieldErrors {
  [field: string]: string;
}

/** Flattens a zod `details` payload from the API into per-field messages. */
export function toFieldErrors(error: unknown): FieldErrors {
  if (!isApiError(error) || !error.details) return {};
  const details = error.details as { fieldErrors?: Record<string, string[]>; formErrors?: string[] };
  const result: FieldErrors = {};
  if (details.fieldErrors) {
    for (const [field, messages] of Object.entries(details.fieldErrors)) {
      if (messages && messages.length > 0 && messages[0]) {
        result[field] = messages[0];
      }
    }
  }
  return result;
}
