import { UserRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { authenticate, requireRole } from "../../middlewares/auth";
import {
  createAlertController,
  createRecommendationController,
  exportAuditLogsController,
  listAlertsController,
  listAuditLogsController,
  listAuditLogsPageController,
  updateAlertStatusController,
} from "./risks.controller";
import {
  createRecommendationRouteSchema,
  createRiskAlertRouteSchema,
  exportAuditLogsRouteSchema,
  listAuditLogsPageRouteSchema,
  listRisksRouteSchema,
  updateAlertStatusRouteSchema,
} from "./schema/risks.schema";

export async function risksRoutes(app: FastifyInstance): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  typedApp.addHook("preHandler", authenticate);

  typedApp.get(
    "/alerts",
    { schema: listRisksRouteSchema },
    listAlertsController,
  );

  typedApp.register(async (adminApp) => {
    adminApp.addHook("preHandler", requireRole(UserRole.PRUDENT_ADMIN));

    adminApp.post(
      "/alerts",
      { schema: createRiskAlertRouteSchema },
      createAlertController,
    );
    adminApp.patch(
      "/alerts/:id",
      { schema: updateAlertStatusRouteSchema },
      updateAlertStatusController,
    );
    adminApp.post(
      "/recommendations",
      { schema: createRecommendationRouteSchema },
      createRecommendationController,
    );
    adminApp.get(
      "/audit-logs",
      { schema: listRisksRouteSchema },
      listAuditLogsController,
    );
    adminApp.get(
      "/audit-logs/page",
      { schema: listAuditLogsPageRouteSchema },
      listAuditLogsPageController,
    );
    adminApp.get(
      "/audit-logs/export",
      { schema: exportAuditLogsRouteSchema },
      exportAuditLogsController,
    );
  });
}
