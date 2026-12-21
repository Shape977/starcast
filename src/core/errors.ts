export type StarcastErrorCode =
  | 'PROFILE_REQUIRED'
  | 'AMBIGUOUS_BIRTHDAY'
  | 'INVALID_SIGN'
  | 'SOURCE_UNREACHABLE'
  | 'PARSE_FAILED'
  | 'NOT_PUBLISHED_YET';

export class StarcastError extends Error {
  public readonly code: StarcastErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: StarcastErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'StarcastError';
    this.code = code;
    this.details = details;
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}

export function isStarcastError(err: unknown): err is StarcastError {
  return err instanceof StarcastError;
}
