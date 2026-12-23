export type AppErrorKind =
  | 'network'
  | 'timeout'
  | 'unauthorized'
  | 'http'
  | 'validation'
  | 'incompatible'
  | 'storage'
  | 'unknown';

export interface AppError {
  kind: AppErrorKind;
  message: string;
  status?: number;
  code?: string;
  field?: string;
  details?: string;
  /** Whether this is likely to be resolved by retrying (network/timeout/503). */
  retryable: boolean;
}

export class ApiError extends Error {
  kind: AppErrorKind;
  status?: number;
  code?: string;
  field?: string;
  details?: string;
  retryable: boolean;

  constructor(
    kind: AppErrorKind,
    message: string,
    init: Partial<Omit<AppError, 'kind' | 'message'>> = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = init.status;
    this.code = init.code;
    this.field = init.field;
    this.details = init.details;
    this.retryable = init.retryable ?? ['network', 'timeout', 'http'].includes(kind);
  }
}

export class UnauthorizedError extends ApiError {
  constructor(message = 'Server password rejected.', details?: string) {
    super('unauthorized', message, { status: 401, retryable: false, details });
    this.name = 'UnauthorizedError';
  }
}

export class NetworkError extends ApiError {
  constructor(message = 'Could not reach the server. Check the address and that OpenCode is running.', details?: string) {
    super('network', message, { retryable: true, details });
    this.name = 'NetworkError';
  }
}

export class TimeoutError extends ApiError {
  constructor(message = 'The server took too long to respond.', details?: string) {
    super('timeout', message, { retryable: true, details });
    this.name = 'TimeoutError';
  }
}

export class HttpError extends ApiError {
  constructor(
    status: number,
    message: string,
    init: { code?: string; field?: string; details?: string; kind?: AppErrorKind } = {},
  ) {
    super(init.kind ?? 'http', message, {
      status,
      code: init.code,
      field: init.field,
      details: init.details,
      retryable: status === 408 || status === 425 || status === 429 || status >= 500,
    });
    this.name = 'HttpError';
  }
}

export class ValidationError extends ApiError {
  constructor(message = 'Enter a valid http:// or https:// address.', field?: string) {
    super('validation', message, { field, retryable: false });
    this.name = 'ValidationError';
  }
}

export class StorageError extends ApiError {
  constructor(message = "Couldn't save this on this computer.", details?: string) {
    super('storage', message, { retryable: false, details });
    this.name = 'StorageError';
  }
}

export class IncompatibleServerError extends ApiError {
  constructor(message = "This doesn't look like an OpenCode 2 server.", details?: string) {
    super('incompatible', message, { retryable: false, details });
    this.name = 'IncompatibleServerError';
  }
}

export function toAppError(error: unknown): AppError {
  if (error instanceof ApiError) {
    return {
      kind: error.kind,
      message: error.message,
      status: error.status,
      code: error.code,
      field: error.field,
      details: error.details,
      retryable: error.retryable,
    };
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return { kind: 'timeout', message: 'The request was cancelled.', retryable: true };
  }
  if (error instanceof Error) {
    return {
      kind: 'unknown',
      message: error.message || 'Something went wrong.',
      details: error.stack,
      retryable: false,
    };
  }
  return {
    kind: 'unknown',
    message: typeof error === 'string' ? error : 'Something went wrong.',
    retryable: false,
  };
}

export function isUnauthorized(error: unknown): boolean {
  return (error instanceof ApiError && error.kind === 'unauthorized') || (error instanceof HttpError && error.status === 401);
}

export function isAlreadyHandledError(error: unknown): boolean {
  if (error instanceof HttpError) return error.status === 404 || error.status === 409;
  if (error instanceof ApiError) return error.status === 404 || error.status === 409;
  return false;
}

export function describeError(error: unknown): string {
  return toAppError(error).message;
}

export function errorDetails(error: unknown): string {
  const app = toAppError(error);
  const lines = [app.message];
  if (app.status) lines.push(`HTTP ${app.status}`);
  if (app.code) lines.push(`Code: ${app.code}`);
  if (app.details) lines.push(app.details);
  return lines.join('\n');
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}
