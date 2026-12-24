import { type Prisma, UserRole } from "@prisma/client";
import ExcelJS from "exceljs";
import { ForbiddenError, NotFoundError } from "../../../lib/errors";
import { prisma } from "../../../lib/prisma";
import type { AuthenticatedUser } from "../../../types";
import type {
  AuditLogDto,
  AuditLogPageDto,
  RiskAlertDto,
} from "../dto/risks.dto";
import type {
  CreateRecommendationInput,
  CreateRiskAlertInput,
  ListAuditLogsQuery,
  UpdateAlertStatusInput,
} from "../schema/risks.schema";

export async function listAlerts(
  user: AuthenticatedUser,
): Promise<RiskAlertDto[]> {
  let transactionFilter: Prisma.TransactionWhereInput = {};
  if (user.role === UserRole.INVESTOR) {
    if (!user.investorProfileId)
      throw new ForbiddenError("Investor profile missing");
    transactionFilter = { investorId: user.investorProfileId };
  } else if (user.role === UserRole.INVESTEE) {
    if (!user.investeeProfileId)
      throw new ForbiddenError("Investee profile missing");
    transactionFilter = { investeeId: user.investeeProfileId };
  }

  const rows = await prisma.riskAlert.findMany({
    where: { transaction: transactionFilter },
    include: {
      transaction: {
        select: {
          reference: true,
          commodity: true,
          investee: { select: { businessName: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return rows.map((row) => ({
    id: row.id,
    transactionId: row.transactionId,
    transactionReference: row.transaction.reference,
    commodity: row.transaction.commodity,
    investeeName: row.transaction.investee.businessName,
    type: row.type,
    severity: row.severity,
    title: row.title,
    message: row.message,
    status: row.status,
    triggeredBy: row.triggeredBy,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function createManualAlert(
  input: CreateRiskAlertInput,
  actorId: string,
) {
  const txn = await prisma.transaction.findUnique({
    where: { id: input.transactionId },
  });
  if (!txn) throw new NotFoundError("Transaction not found");

  return prisma.$transaction(async (tx) => {
    const alert = await tx.riskAlert.create({
      data: {
        transactionId: input.transactionId,
        type: input.type,
        severity: input.severity,
        title: input.title,
        message: input.message,
        triggeredBy: "PRUDENT_ANALYST",
      },
    });

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "ALERT_CREATED",
        entityType: "RiskAlert",
        entityId: alert.id,
        metadata: {
          transactionId: input.transactionId,
          severity: input.severity,
        },
      },
    });

    return alert;
  });
}

export async function updateAlertStatus(
  alertId: string,
  input: UpdateAlertStatusInput,
  actorId: string,
) {
  const existing = await prisma.riskAlert.findUnique({
    where: { id: alertId },
  });
  if (!existing) throw new NotFoundError("Risk alert not found");

  return prisma.$transaction(async (tx) => {
    const updated = await tx.riskAlert.update({
      where: { id: alertId },
      data: { status: input.status },
    });

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "ALERT_STATUS_UPDATED",
        entityType: "RiskAlert",
        entityId: alertId,
        metadata: { status: input.status },
      },
    });

    return updated;
  });
}

export async function createRecommendation(
  input: CreateRecommendationInput,
  actorId: string,
) {
  const txn = await prisma.transaction.findUnique({
    where: { id: input.transactionId },
  });
  if (!txn) throw new NotFoundError("Transaction not found");

  return prisma.$transaction(async (tx) => {
    const rec = await tx.recommendation.create({
      data: {
        transactionId: input.transactionId,
        authorId: actorId,
        targetAudience: input.targetAudience,
        title: input.title,
        mitigationAction: input.mitigationAction,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "RECOMMENDATION_CREATED",
        entityType: "Recommendation",
        entityId: rec.id,
        metadata: {
          transactionId: input.transactionId,
          audience: input.targetAudience,
        },
      },
    });

    return rec;
  });
}

function buildAuditLogWhere(search?: string): Prisma.AuditLogWhereInput {
  const q = search?.trim();
  if (!q) return {};
  return {
    OR: [
      { action: { contains: q, mode: "insensitive" } },
      { entityType: { contains: q, mode: "insensitive" } },
      { entityId: { contains: q, mode: "insensitive" } },
      { actor: { name: { contains: q, mode: "insensitive" } } },
    ],
  };
}

function serializeAuditLog(row: {
  id: string;
  actor: { name: string };
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  metadata: unknown;
  createdAt: Date;
}): AuditLogDto {
  return {
    id: row.id,
    actorName: row.actor.name,
    actorRole: row.actorRole,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    metadata: row.metadata,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listAuditLogs(): Promise<AuditLogDto[]> {
  const rows = await prisma.auditLog.findMany({
    take: 50,
    include: { actor: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });

  return rows.map(serializeAuditLog);
}

export async function listAuditLogsPage(
  query: ListAuditLogsQuery,
): Promise<AuditLogPageDto> {
  const where = buildAuditLogWhere(query.search);
  const skip = (query.page - 1) * query.limit;

  const [rows, totalCount] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      skip,
      take: query.limit,
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return {
    logs: rows.map(serializeAuditLog),
    totalCount,
  };
}

export async function exportAuditLogsWorkbook(
  search?: string,
): Promise<Buffer> {
  const where = buildAuditLogWhere(search);
  const rows = await prisma.auditLog.findMany({
    where,
    include: { actor: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Audit Trail");
  sheet.columns = [
    { header: "Timestamp", key: "createdAt", width: 24 },
    { header: "Actor", key: "actorName", width: 24 },
    { header: "Role", key: "actorRole", width: 18 },
    { header: "Action", key: "action", width: 26 },
    { header: "Entity", key: "entityType", width: 20 },
    { header: "Entity ID", key: "entityId", width: 28 },
  ];

  for (const row of rows) {
    sheet.addRow({
      createdAt: row.createdAt.toISOString(),
      actorName: row.actor.name,
      actorRole: row.actorRole,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
    });
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
