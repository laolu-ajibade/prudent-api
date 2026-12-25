import { UserRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { authenticate, requireRole } from "../../middlewares/auth";
import {
  createInvesteeController,
  createInvestorController,
  listInvesteesController,
  listInvestorsController,
} from "./profiles.controller";
import {
  createInvesteeRouteSchema,
  createInvestorRouteSchema,
  listProfilesRouteSchema,
} from "./schema/profiles.schema";

export async function profilesRoutes(app: FastifyInstance): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  typedApp.addHook("preHandler", authenticate);
  typedApp.addHook("preHandler", requireRole(UserRole.PRUDENT_ADMIN));

  typedApp.get(
    "/investees",
    { schema: listProfilesRouteSchema },
    listInvesteesController,
  );
  typedApp.post(
    "/investees",
    { schema: createInvesteeRouteSchema },
    createInvesteeController,
  );
  typedApp.get(
    "/investors",
    { schema: listProfilesRouteSchema },
    listInvestorsController,
  );
  typedApp.post(
    "/investors",
    { schema: createInvestorRouteSchema },
    createInvestorController,
  );
}
