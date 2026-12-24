import {
  AlertSeverity,
  AlertStatus,
  RecommendationAudience,
} from "@prisma/client";
import { z } from "zod";
import { ReqHeaderSchema } from "../../../utils/zodHelper";

export const alertIdParamsSchema = z.object({
  id: z.string().min(1),
});

export const createRiskAlertSchema = z.object({
  transactionId: z.string().min(1),
  type: z.string().min(2).max(60).default("MANUAL"),
  severity: z.nativeEnum(AlertSeverity),
  title: z.string().min(3).max(160),
  message: z.string().min(5).max(1000),
});

export const updateAlertStatusSchema = z.object({
  status: z.nativeEnum(AlertStatus),
});

export const createRecommendationSchema = z.object({
  transactionId: z.string().min(1),
  targetAudience: z
    .nativeEnum(RecommendationAudience)
    .default(RecommendationAudience.BOTH),
  title: z.string().min(3).max(160),
  mitigationAction: z.string().min(5).max(2000),
});

export const listAuditLogsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(50),
  search: z.string().trim().max(120).optional(),
});

export const exportAuditLogsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
});

export type AlertIdParams = z.infer<typeof alertIdParamsSchema>;
export type CreateRiskAlertInput = z.infer<typeof createRiskAlertSchema>;
export type UpdateAlertStatusInput = z.infer<typeof updateAlertStatusSchema>;
export type CreateRecommendationInput = z.infer<
  typeof createRecommendationSchema
>;
export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;
export type ExportAuditLogsQuery = z.infer<typeof exportAuditLogsQuerySchema>;

export const listRisksRouteSchema = {
  headers: ReqHeaderSchema,
};

export const createRiskAlertRouteSchema = {
  headers: ReqHeaderSchema,
  body: createRiskAlertSchema,
};

export const updateAlertStatusRouteSchema = {
  headers: ReqHeaderSchema,
  params: alertIdParamsSchema,
  body: updateAlertStatusSchema,
};

export const createRecommendationRouteSchema = {
  headers: ReqHeaderSchema,
  body: createRecommendationSchema,
};

export const listAuditLogsPageRouteSchema = {
  headers: ReqHeaderSchema,
  querystring: listAuditLogsQuerySchema,
};

export const exportAuditLogsRouteSchema = {
  headers: ReqHeaderSchema,
  querystring: exportAuditLogsQuerySchema,
};
