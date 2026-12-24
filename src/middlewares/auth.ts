import type { UserRole } from "@prisma/client";
import type { FastifyReply, FastifyRequest } from "fastify";
import { ForbiddenError, UnauthorizedError } from "../lib/errors";
import type { AuthenticatedUser } from "../types";

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: AuthenticatedUser;
    user: AuthenticatedUser;
  }
}

export async function authenticate(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  try {
    await request.jwtVerify();
  } catch {
    throw new UnauthorizedError("Invalid or expired token");
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return async (
    request: FastifyRequest,
    _reply: FastifyReply,
  ): Promise<void> => {
    if (!request.user) {
      throw new UnauthorizedError("Authentication required");
    }
    if (!allowedRoles.includes(request.user.role)) {
      throw new ForbiddenError(
        "You do not have permission to access this resource",
      );
    }
  };
}
