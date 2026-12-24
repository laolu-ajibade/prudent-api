import type { FastifyReply } from "fastify";
import type { ReqHeaders, TypedRequest } from "../../utils/zodHelper";
import type { MarketQuery } from "./schema/market.schema";
import { getMarketPrices } from "./services/market.service";

export async function getMarketPricesController(
  request: TypedRequest<unknown, MarketQuery, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const data = await getMarketPrices(request.query.refresh);
  return reply.success(data);
}
