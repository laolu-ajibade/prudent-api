import { z } from "zod";
import { ReqHeaderSchema } from "../../../utils/zodHelper";

export const createInvesteeSchema = z.object({
  businessName: z.string().min(2).max(120),
  sector: z.string().min(2).max(80),
  contactName: z.string().min(2).max(100),
  contactEmail: z.string().email(),
  password: z.string().min(8).optional(),
});

export type CreateInvesteeInput = z.infer<typeof createInvesteeSchema>;

export const listProfilesRouteSchema = {
  headers: ReqHeaderSchema,
};

export const createInvesteeRouteSchema = {
  headers: ReqHeaderSchema,
  body: createInvesteeSchema,
};
