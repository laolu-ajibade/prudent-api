import { EvidenceCategory } from "@prisma/client";
import { z } from "zod";
import { ReqHeaderSchema } from "../../../utils/zodHelper";

export const reportIdParamsSchema = z.object({
  id: z.string().min(1),
});

export const evidenceIdParamsSchema = z.object({
  evidenceId: z.string().min(1),
});

export const reportEvidenceParamsSchema = z.object({
  id: z.string().min(1),
  evidenceId: z.string().min(1),
});

const ALLOWED_EVIDENCE_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
]);

export const attachEvidenceSchema = z.object({
  fileName: z.string().min(1).max(255),
  mimeType: z
    .string()
    .min(1)
    .max(150)
    .refine(
      (val) => val.startsWith("image/") || ALLOWED_EVIDENCE_MIME_TYPES.has(val),
      "Only images, PDF, or Excel files are allowed",
    ),
  sizeBytes: z.number().int().positive(),
  r2Key: z.string().min(1),
  publicUrl: z
    .string()
    .url()
    .refine(
      (val) => !val.startsWith("blob:"),
      "Local blob URLs are not permitted",
    ),
  category: z.nativeEnum(EvidenceCategory).default(EvidenceCategory.DOCUMENT),
});

export const createReportSchema = z.object({
  transactionId: z.string().min(1),
  title: z.string().min(3).max(160),
  observations: z.string().min(5).max(3000),
  verifiedVolumeMt: z.number().min(0),
  evidenceFiles: z.array(attachEvidenceSchema).max(4).optional(),
});

export const updateDraftReportSchema = z.object({
  title: z.string().min(3).max(160).optional(),
  observations: z.string().min(5).max(3000).optional(),
  verifiedVolumeMt: z.number().min(0).optional(),
  evidenceFiles: z.array(attachEvidenceSchema).max(4).optional(),
});

export const amendPublishedReportSchema = z.object({
  summaryOfChanges: z.string().min(5).max(500),
  title: z.string().min(3).max(160).optional(),
  observations: z.string().min(5).max(3000).optional(),
  verifiedVolumeMt: z.number().min(0).optional(),
});

export type ReportIdParams = z.infer<typeof reportIdParamsSchema>;
export type EvidenceIdParams = z.infer<typeof evidenceIdParamsSchema>;
export type ReportEvidenceParams = z.infer<typeof reportEvidenceParamsSchema>;
export type CreateReportInput = z.infer<typeof createReportSchema>;
export type UpdateDraftReportInput = z.infer<typeof updateDraftReportSchema>;
export type AmendPublishedReportInput = z.infer<
  typeof amendPublishedReportSchema
>;
export type AttachEvidenceInput = z.infer<typeof attachEvidenceSchema>;

export const createReportRouteSchema = {
  headers: ReqHeaderSchema,
  body: createReportSchema,
};

export const updateDraftReportRouteSchema = {
  headers: ReqHeaderSchema,
  params: reportIdParamsSchema,
  body: updateDraftReportSchema,
};

export const publishReportRouteSchema = {
  headers: ReqHeaderSchema,
  params: reportIdParamsSchema,
};

export const amendReportRouteSchema = {
  headers: ReqHeaderSchema,
  params: reportIdParamsSchema,
  body: amendPublishedReportSchema,
};

export const attachEvidenceRouteSchema = {
  headers: ReqHeaderSchema,
  params: reportIdParamsSchema,
  body: attachEvidenceSchema,
};

export const downloadEvidenceRouteSchema = {
  headers: ReqHeaderSchema,
  params: evidenceIdParamsSchema,
};

export const deleteEvidenceRouteSchema = {
  headers: ReqHeaderSchema,
  params: reportEvidenceParamsSchema,
};

export const deleteDraftReportRouteSchema = {
  headers: ReqHeaderSchema,
  params: reportIdParamsSchema,
};
