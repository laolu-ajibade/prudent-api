import { UserRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { authenticate, requireRole } from "../../middlewares/auth";
import {
  addMilestoneRouteSchema,
  createTransactionRouteSchema,
  exportTransactionsRouteSchema,
  getTransactionRouteSchema,
  listOperationsRouteSchema,
  listTransactionsRouteSchema,
  recordRepaymentRouteSchema,
  updateMilestoneRouteSchema,
} from "./schema/transactions.schema";
import {
  addMilestoneController,
  createTransactionController,
  exportTransactionsController,
  getTransactionDetailController,
  listOperationsController,
  listTransactionsController,
  recordRepaymentController,
  updateMilestoneController,
} from "./transactions.controller";

export async function transactionsRoutes(app: FastifyInstance): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  typedApp.addHook("preHandler", authenticate);

  typedApp.get(
    "/",
    { schema: listTransactionsRouteSchema },
    listTransactionsController,
  );
  typedApp.get(
    "/export",
    { schema: exportTransactionsRouteSchema },
    exportTransactionsController,
  );
  typedApp.get(
    "/operations",
    { schema: listOperationsRouteSchema },
    listOperationsController,
  );
  typedApp.get(
    "/:id",
    { schema: getTransactionRouteSchema },
    getTransactionDetailController,
  );

  typedApp.register(async (adminApp) => {
    adminApp.addHook("preHandler", requireRole(UserRole.PRUDENT_ADMIN));

    adminApp.post(
      "/",
      { schema: createTransactionRouteSchema },
      createTransactionController,
    );
    adminApp.post(
      "/:id/milestones",
      { schema: addMilestoneRouteSchema },
      addMilestoneController,
    );
    adminApp.patch(
      "/:id/milestones/:milestoneId",
      { schema: updateMilestoneRouteSchema },
      updateMilestoneController,
    );
    adminApp.post(
      "/:id/repayments",
      { schema: recordRepaymentRouteSchema },
      recordRepaymentController,
    );
  });
}
