// Typed error codes shared by the MCP tools, the agent and the HTTP API.

export type ToolErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'ALLERGEN_BLOCKED'
  | 'DIET_BLOCKED'
  | 'RESTAURANT_CLOSED'
  | 'CART_EMPTY'
  | 'CART_CONFLICT'
  | 'CONFIRMATION_REQUIRED'
  | 'CONFIRMATION_INVALID'
  | 'CONFIRMATION_EXPIRED'
  | 'CONFIRMATION_USED'
  | 'CONFIRMATION_MISMATCH'
  | 'OVER_LIMIT_CONFIRMATION_REQUIRED'
  | 'CANNOT_CANCEL'
  | 'CODE_INVALID'
  | 'CODE_EXPIRED'
  | 'CODE_USED'
  | 'TOO_MANY_ATTEMPTS'
  | 'TOO_MANY_CODES'
  | 'EMAIL_NOT_VERIFIED'
  | 'EMAIL_SEND_FAILED'
  | 'PAYLOAD_TOO_LARGE'
  | 'INTERNAL_ERROR';

export class ToolError extends Error {
  code: ToolErrorCode;
  details?: Record<string, unknown>;

  constructor(code: ToolErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ToolError';
    this.code = code;
    this.details = details;
  }

  toJSON() {
    return { code: this.code, message: this.message, ...(this.details ? { details: this.details } : {}) };
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof ToolError) return err.message;
  if (err instanceof Error) return err.message;
  return String(err);
}
