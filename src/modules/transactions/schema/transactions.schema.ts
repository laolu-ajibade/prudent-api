import { MilestoneStatus } from "@prisma/client";
import { z } from "zod";
import { ReqHeaderSchema } from "../../../utils/zodHelper";

export const transactionIdParamsSchema = z.object({
  id: z.string().min(1),
});

export const milestoneParamsSchema = z.object({
  id: z.string().min(1),
  milestoneId: z.string().min(1),
});

export const listTransactionsQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  search: z.string().trim().max(120).optional(),
});

export const listOperationsQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  transactionId: z.string().min(1).optional(),
  type: z
    .enum([
      "REPORT",
      "REPAYMENT",
      "MILESTONE",
      "RISK_ALERT",
      "RECOMMENDATION",
    ])
    .optional(),
  search: z.string().trim().max(120).optional(),
  sort: z.enum(["desc", "asc"]).optional(),
});

export const exportTransactionsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
});

export const createTransactionSchema = z.object({
  investeeId: z.string().min(1),
  investorId: z.string().min(1),
  commodity: z.string().min(2).max(60),
  commercialActivity: z.string().min(5).max(500),
  capitalDeployedNgn: z.number().positive(),
  expectedProcurementMt: z.number().positive(),
  procurementDeviationThresholdPct: z.number().min(1).max(100).default(10),
  procurementUnitPriceNgn: z.number().positive().optional(),
  projectedSellingPriceNgn: z.number().positive().optional(),
  timelineStart: z.string().datetime(),
  timelineEnd: z.string().datetime(),
  milestones: z
    .array(
      z.object({
        title: z.string().min(2).max(120),
        description: z.string().max(400).optional(),
        targetDate: z.string().datetime(),
      }),
    )
    .optional(),
});

export const createMilestoneSchema = z.object({
  title: z.string().min(2).max(120),
  description: z.string().max(400).optional(),
  targetDate: z.string().datetime(),
});

export const updateMilestoneSchema = z.object({
  status: z.nativeEnum(MilestoneStatus),
});

export const createRepaymentSchema = z.object({
  amountNgn: z.number().positive(),
  paidAt: z.string().datetime(),
  reference: z.string().min(3).max(80),
  notes: z.string().max(400).optional(),
});

export type TransactionIdParams = z.infer<typeof transactionIdParamsSchema>;
export type MilestoneParams = z.infer<typeof milestoneParamsSchema>;
export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;
export type ListOperationsQuery = z.infer<typeof listOperationsQuerySchema>;
export type ExportTransactionsQuery = z.infer<
  typeof exportTransactionsQuerySchema
>;
export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
export type CreateMilestoneInput = z.infer<typeof createMilestoneSchema>;
export type UpdateMilestoneInput = z.infer<typeof updateMilestoneSchema>;
export type CreateRepaymentInput = z.infer<typeof createRepaymentSchema>;

export const listTransactionsRouteSchema = {
  headers: ReqHeaderSchema,
  querystring: listTransactionsQuerySchema,
};

export const listOperationsRouteSchema = {
  headers: ReqHeaderSchema,
  querystring: listOperationsQuerySchema,
};

export const exportTransactionsRouteSchema = {
  headers: ReqHeaderSchema,
  querystring: exportTransactionsQuerySchema,
};

export const getTransactionRouteSchema = {
  headers: ReqHeaderSchema,
  params: transactionIdParamsSchema,
};

export const createTransactionRouteSchema = {
  headers: ReqHeaderSchema,
  body: createTransactionSchema,
};

export const addMilestoneRouteSchema = {
  headers: ReqHeaderSchema,
  params: transactionIdParamsSchema,
  body: createMilestoneSchema,
};

export const updateMilestoneRouteSchema = {
  headers: ReqHeaderSchema,
  params: milestoneParamsSchema,
  body: updateMilestoneSchema,
};

export const recordRepaymentRouteSchema = {
  headers: ReqHeaderSchema,
  params: transactionIdParamsSchema,
  body: createRepaymentSchema,
};
