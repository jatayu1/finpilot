// A custom error that carries an HTTP status + a code string from the API spec.
// Services throw these; the errorHandler middleware turns them into a clean HTTP response.
export class AppError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

// Convenience subclasses — so I can write `throw new NotFoundError('Wallet not found')`.
export class ValidationError extends AppError {
  constructor(message = 'Validation failed') {
    super(400, 'VALIDATION_ERROR', message);
  }
}
export class UnauthenticatedError extends AppError {
  constructor(message = 'Not authenticated') {
    super(401, 'UNAUTHENTICATED', message);
  }
}
export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(403, 'FORBIDDEN', message);
  }
}
export class NotFoundError extends AppError {
  constructor(message = 'Not found') {
    super(404, 'NOT_FOUND', message);
  }
}
export class ConflictError extends AppError {
  constructor(message = 'Conflict') {
    super(409, 'CONFLICT', message);
  }
}
export class InternalError extends AppError {
  constructor(message = 'Internal server error') {
    super(500, 'INTERNAL', message);
  }
}
