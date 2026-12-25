import { z } from "zod";
import { ReqHeaderSchema } from "../../../utils/zodHelper";

export const createInvesteeSchema = z.object({
  businessName: z.string().min(2).max(120),
  sector: z.string().min(2).max(80),
  contactName: z.string().min(2).max(100),
  contactEmail: z.string().email(),
  password: z.string().min(8).optional(),
});

export const createInvestorSchema = z.object({
  name: z.string().min(2).max(120),
  contactEmail: z.string().email(),
  code: z.string().min(2).max(20).optional(),
  password: z.string().min(8).optional(),
});

export type CreateInvesteeInput = z.infer<typeof createInvesteeSchema>;
export type CreateInvestorInput = z.infer<typeof createInvestorSchema>;

export const listProfilesRouteSchema = {
  headers: ReqHeaderSchema,
};

export const createInvesteeRouteSchema = {
  headers: ReqHeaderSchema,
  body: createInvesteeSchema,
};

export const createInvestorRouteSchema = {
  headers: ReqHeaderSchema,
  body: createInvestorSchema,
};
