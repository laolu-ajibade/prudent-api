import { z } from "zod";
import { ReqHeaderSchema } from "../../../utils/zodHelper";

export const marketQuerySchema = z.object({
  refresh: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export type MarketQuery = z.infer<typeof marketQuerySchema>;

export const getMarketRouteSchema = {
  headers: ReqHeaderSchema,
  querystring: marketQuerySchema,
};
