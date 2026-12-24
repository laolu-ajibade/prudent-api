import type { FastifyReply } from "fastify";
import type { ReqHeaders, TypedRequest } from "../../utils/zodHelper";
import type {
  AlertIdParams,
  CreateRecommendationInput,
  CreateRiskAlertInput,
  ExportAuditLogsQuery,
  ListAuditLogsQuery,
  UpdateAlertStatusInput,
} from "./schema/risks.schema";
import {
  createManualAlert,
  createRecommendation,
  exportAuditLogsWorkbook,
  listAlerts,
  listAuditLogs,
  listAuditLogsPage,
  updateAlertStatus,
} from "./services/risks.service";

export async function listAlertsController(
  request: TypedRequest<unknown, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const data = await listAlerts(request.user);
  return reply.success(data);
}

export async function createAlertController(
  request: TypedRequest<CreateRiskAlertInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const created = await createManualAlert(request.body, request.user.id);
  return reply.success(created, 201);
}

export async function updateAlertStatusController(
  request: TypedRequest<
    UpdateAlertStatusInput,
    unknown,
    AlertIdParams,
    ReqHeaders
  >,
  reply: FastifyReply,
) {
  const updated = await updateAlertStatus(
    request.params.id,
    request.body,
    request.user.id,
  );
  return reply.success(updated);
}

export async function createRecommendationController(
  request: TypedRequest<
    CreateRecommendationInput,
    unknown,
    unknown,
    ReqHeaders
  >,
  reply: FastifyReply,
) {
  const created = await createRecommendation(request.body, request.user.id);
  return reply.success(created, 201);
}

export async function listAuditLogsController(
  _req: TypedRequest<unknown, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const data = await listAuditLogs();
  return reply.success(data);
}

export async function listAuditLogsPageController(
  request: TypedRequest<unknown, ListAuditLogsQuery, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const data = await listAuditLogsPage(request.query);
  return reply.success(data);
}

export async function exportAuditLogsController(
  request: TypedRequest<unknown, ExportAuditLogsQuery, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const buffer = await exportAuditLogsWorkbook(request.query.search);
  return reply
    .header(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    .header(
      "Content-Disposition",
      'attachment; filename="prudent-audit-trail.xlsx"',
    )
    .send(buffer);
}
