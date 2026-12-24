import { UserRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { authenticate, requireRole } from "../../middlewares/auth";
import {
  amendReportController,
  attachEvidenceController,
  createDraftReportController,
  downloadEvidenceController,
  publishReportController,
  updateDraftReportController,
} from "./reports.controller";
import {
  amendReportRouteSchema,
  attachEvidenceRouteSchema,
  createReportRouteSchema,
  downloadEvidenceRouteSchema,
  publishReportRouteSchema,
  updateDraftReportRouteSchema,
} from "./schema/reports.schema";

export async function reportsRoutes(app: FastifyInstance): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  typedApp.addHook("preHandler", authenticate);

  typedApp.get(
    "/evidence/:evidenceId/download",
    { schema: downloadEvidenceRouteSchema },
    downloadEvidenceController,
  );

  typedApp.register(async (adminApp) => {
    adminApp.addHook("preHandler", requireRole(UserRole.PRUDENT_ADMIN));

    adminApp.post(
      "/",
      { schema: createReportRouteSchema },
      createDraftReportController,
    );
    adminApp.patch(
      "/:id",
      { schema: updateDraftReportRouteSchema },
      updateDraftReportController,
    );
    adminApp.post(
      "/:id/publish",
      { schema: publishReportRouteSchema },
      publishReportController,
    );
    adminApp.post(
      "/:id/amend",
      { schema: amendReportRouteSchema },
      amendReportController,
    );
    adminApp.post(
      "/:id/evidence",
      { schema: attachEvidenceRouteSchema },
      attachEvidenceController,
    );
  });
}
