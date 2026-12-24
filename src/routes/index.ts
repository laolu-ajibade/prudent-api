import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { authRoutes } from "../modules/auth/auth.routes";
import { marketRoutes } from "../modules/market/market.routes";
import { mediaRoutes } from "../modules/media/media.routes";
import { profilesRoutes } from "../modules/profiles/profiles.routes";
import { reportsRoutes } from "../modules/reports/reports.routes";
import { risksRoutes } from "../modules/risks/risks.routes";
import { transactionsRoutes } from "../modules/transactions/transactions.routes";

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/health", async (_request, reply) => {
    await prisma.$queryRaw`SELECT 1`;
    return reply.success({ status: "ok", database: "connected" });
  });

  await app.register(authRoutes, { prefix: "/api/v1/auth" });
  await app.register(profilesRoutes, { prefix: "/api/v1/profiles" });
  await app.register(transactionsRoutes, { prefix: "/api/v1/transactions" });
  await app.register(reportsRoutes, { prefix: "/api/v1/reports" });
  await app.register(risksRoutes, { prefix: "/api/v1/risks" });
  await app.register(marketRoutes, { prefix: "/api/v1/market-prices" });
  await app.register(mediaRoutes, { prefix: "/api/v1/media" });
}
