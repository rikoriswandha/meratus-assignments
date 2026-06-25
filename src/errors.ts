export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export interface ErrorResponse {
  error: {
    code: string
    message: string
    details?: unknown
  }
}

export function toErrorResponse(err: AppError): ErrorResponse {
  const body: ErrorResponse = {
    error: {
      code: err.code,
      message: err.message,
    },
  }
  if (err.details !== undefined) {
    body.error.details = err.details
  }
  return body
}
