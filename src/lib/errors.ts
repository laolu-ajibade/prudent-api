import { ERROR_CODES } from "../config/constants";
import type { ApiErrorDetail } from "../types";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: ApiErrorDetail[];

  constructor(
    message: string,
    statusCode: number,
    code: string,
    details?: ApiErrorDetail[],
  ) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class DomainError extends AppError {
  constructor(message: string, details?: ApiErrorDetail[]) {
    super(message, 400, ERROR_CODES.DOMAIN_ERROR, details);
  }
}

export class BusinessRuleError extends AppError {
  constructor(message: string, details?: ApiErrorDetail[]) {
    super(message, 400, ERROR_CODES.DOMAIN_ERROR, details);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: ApiErrorDetail[]) {
    super(message, 400, ERROR_CODES.VALIDATION_ERROR, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super(message, 401, ERROR_CODES.UNAUTHORIZED);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Insufficient permissions") {
    super(message, 403, ERROR_CODES.FORBIDDEN);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super(message, 404, ERROR_CODES.NOT_FOUND);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409, ERROR_CODES.CONFLICT);
  }
}

export class TechnicalError extends AppError {
  constructor(message = "Internal technical failure") {
    super(message, 500, ERROR_CODES.TECHNICAL_ERROR);
  }
}
