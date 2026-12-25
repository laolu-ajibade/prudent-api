import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";
import { ZodError } from "zod";
import { ERROR_CODES } from "../config/constants";
import { AppError } from "../lib/errors";
import { logger } from "../lib/logger";

const DB_UNAVAILABLE_CODES = new Set([
  "P1001",
  "P1002",
  "P1008",
  "P1017",
  "P2024",
]);

const TRANSIENT_ERROR_PATTERNS = [
  /connection terminated/i,
  /connection timeout/i,
  /can't reach database server/i,
  /econnrefused/i,
  /econnreset/i,
  /etimedout/i,
  /enotfound/i,
  /socket hang up/i,
];

function isTransientConnectionError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return TRANSIENT_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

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
          message: "Please check your entries and try again.",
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
          message: "Please check your entries and try again.",
          details: error.errors.map((issue) => ({
            field: issue.path.join(".") || "body",
            issue: issue.message,
          })),
        },
      });
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      logger.error(
        { reqId: request.id, code: error.code, err: error.message },
        "prisma_known_error",
      );

      if (error.code === "P2002") {
        return reply.status(409).send({
          error: {
            code: ERROR_CODES.CONFLICT,
            message: "A record with these details already exists.",
          },
        });
      }
      if (error.code === "P2025") {
        return reply.status(404).send({
          error: {
            code: ERROR_CODES.NOT_FOUND,
            message: "The requested record could not be found.",
          },
        });
      }
      if (error.code === "P2003" || error.code === "P2014") {
        return reply.status(400).send({
          error: {
            code: ERROR_CODES.DOMAIN_ERROR,
            message:
              "This action cannot be completed because it is linked to existing records.",
          },
        });
      }
      if (DB_UNAVAILABLE_CODES.has(error.code)) {
        return reply.status(503).send({
          error: {
            code: ERROR_CODES.INTERNAL_ERROR,
            message:
              "We're having trouble connecting to our servers right now. Please try again in a moment.",
          },
        });
      }

      return reply.status(500).send({
        error: {
          code: ERROR_CODES.INTERNAL_ERROR,
          message:
            "Something went wrong while processing your request. Please try again.",
        },
      });
    }

    if (
      error instanceof Prisma.PrismaClientInitializationError ||
      error instanceof Prisma.PrismaClientRustPanicError ||
      error instanceof Prisma.PrismaClientUnknownRequestError
    ) {
      logger.error(
        { reqId: request.id, err: error.message },
        "prisma_unavailable_error",
      );
      return reply.status(503).send({
        error: {
          code: ERROR_CODES.INTERNAL_ERROR,
          message:
            "Our service is temporarily unavailable. Please try again in a moment.",
        },
      });
    }

    if (error instanceof Prisma.PrismaClientValidationError) {
      logger.error(
        { reqId: request.id, err: error.message },
        "prisma_validation_error",
      );
      return reply.status(400).send({
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message:
            "The submitted data is invalid. Please check your entries and try again.",
        },
      });
    }

    if (isTransientConnectionError(error)) {
      logger.error(
        {
          reqId: request.id,
          err: error instanceof Error ? error.message : "connection_error",
        },
        "transient_connection_error",
      );
      return reply.status(503).send({
        error: {
          code: ERROR_CODES.INTERNAL_ERROR,
          message:
            "We're having trouble connecting to our servers right now. Please try again in a moment.",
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
          "Something went wrong on our end. Please try again in a moment.",
      },
    });
  });
}
