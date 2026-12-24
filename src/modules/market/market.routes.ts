import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { authenticate } from "../../middlewares/auth";
import { getMarketPricesController } from "./market.controller";
import { getMarketRouteSchema } from "./schema/market.schema";

export async function marketRoutes(app: FastifyInstance): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  typedApp.addHook("preHandler", authenticate);
  typedApp.get(
    "/",
    { schema: getMarketRouteSchema },
    getMarketPricesController,
  );
}
