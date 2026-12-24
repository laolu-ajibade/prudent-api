import type { FastifyInstance } from "fastify";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";
import { ZodError } from "zod";
import { ERROR_CODES } from "../config/constants";
import { env } from "../config/env";
import { AppError } from "../lib/errors";
import { logger } from "../lib/logger";

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
        },
      });
    }

    if (hasZodFastifySchemaValidationErrors(error)) {
      return reply.status(400).send({
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: "Validation failed",
          details: error.validation.map((issue) => ({
            field: issue.instancePath.replace(/^\//, "") || "body",
            issue: issue.message ?? "Invalid input",
          })),
        },
      });
    }

    if (error instanceof ZodError) {
      return reply.status(400).send({
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: "Validation failed",
          details: error.errors.map((issue) => ({
            field: issue.path.join(".") || "body",
            issue: issue.message,
          })),
        },
      });
    }

    const maybeFastifyError = error as {
      statusCode?: number;
      message?: string;
    };
    if (maybeFastifyError.statusCode && maybeFastifyError.statusCode < 500) {
      return reply.status(maybeFastifyError.statusCode).send({
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: maybeFastifyError.message ?? "Bad request",
        },
      });
    }

    logger.error(
      {
        reqId: request.id,
        err: error instanceof Error ? error.message : "unknown",
      },
      "unhandled_error",
    );

    return reply.status(500).send({
      error: {
        code: ERROR_CODES.INTERNAL_ERROR,
        message:
          env.NODE_ENV === "production"
            ? "Internal server error"
            : String(error),
      },
    });
  });
}
