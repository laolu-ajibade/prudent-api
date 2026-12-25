import type { FastifyReply } from "fastify";
import type { ReqHeaders, TypedRequest } from "../../utils/zodHelper";
import type {
  AmendPublishedReportInput,
  AttachEvidenceInput,
  CreateReportInput,
  EvidenceIdParams,
  ReportEvidenceParams,
  ReportIdParams,
  UpdateDraftReportInput,
} from "./schema/reports.schema";
import {
  amendPublishedReport,
  attachEvidenceToReport,
  createDraftReport,
  deleteDraftEvidence,
  deleteDraftReport,
  getAuthorizedEvidenceDownload,
  updateDraftReport,
  verifyAndPublishReport,
} from "./services/reports.service";

export async function createDraftReportController(
  request: TypedRequest<CreateReportInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const created = await createDraftReport(request.body, request.user.id);
  return reply.success(created, 201);
}

export async function updateDraftReportController(
  request: TypedRequest<
    UpdateDraftReportInput,
    unknown,
    ReportIdParams,
    ReqHeaders
  >,
  reply: FastifyReply,
) {
  const updated = await updateDraftReport(
    request.params.id,
    request.body,
    request.user.id,
  );
  return reply.success(updated);
}

export async function publishReportController(
  request: TypedRequest<unknown, unknown, ReportIdParams, ReqHeaders>,
  reply: FastifyReply,
) {
  const result = await verifyAndPublishReport(
    request.params.id,
    request.user.id,
  );
  return reply.success(result);
}

export async function amendReportController(
  request: TypedRequest<
    AmendPublishedReportInput,
    unknown,
    ReportIdParams,
    ReqHeaders
  >,
  reply: FastifyReply,
) {
  const result = await amendPublishedReport(
    request.params.id,
    request.body,
    request.user.id,
  );
  return reply.success(result);
}

export async function attachEvidenceController(
  request: TypedRequest<
    AttachEvidenceInput,
    unknown,
    ReportIdParams,
    ReqHeaders
  >,
  reply: FastifyReply,
) {
  const file = await attachEvidenceToReport(
    request.params.id,
    request.body,
    request.user.id,
  );
  return reply.success(file, 201);
}

export async function downloadEvidenceController(
  request: TypedRequest<unknown, unknown, EvidenceIdParams, ReqHeaders>,
  reply: FastifyReply,
) {
  const result = await getAuthorizedEvidenceDownload(
    request.params.evidenceId,
    request.user,
  );
  return reply.success(result);
}

export async function deleteEvidenceController(
  request: TypedRequest<unknown, unknown, ReportEvidenceParams, ReqHeaders>,
  reply: FastifyReply,
) {
  const result = await deleteDraftEvidence(
    request.params.id,
    request.params.evidenceId,
    request.user.id,
  );
  return reply.success(result);
}

export async function deleteDraftReportController(
  request: TypedRequest<unknown, unknown, ReportIdParams, ReqHeaders>,
  reply: FastifyReply,
) {
  const result = await deleteDraftReport(request.params.id, request.user.id);
  return reply.success(result);
}
