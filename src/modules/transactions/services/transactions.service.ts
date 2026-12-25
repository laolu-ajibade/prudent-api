import { type Prisma, ReportStatus, UserRole } from "@prisma/client";
import ExcelJS from "exceljs";
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../../lib/errors";
import { logger } from "../../../lib/logger";
import { prisma } from "../../../lib/prisma";
import type { AuthenticatedUser } from "../../../types";
import {
  calculateEstimatedMarginPct,
  calculateOutstandingPrincipal,
  calculateProcurementDeviationPct,
} from "../../../utils/calculations";
import type {
  OperationRegisterItemDto,
  OperationsRegisterDto,
  TransactionDetailDto,
  TransactionPortfolioDto,
  TransactionSummaryDto,
} from "../dto/transactions.dto";
import type {
  CreateMilestoneInput,
  CreateRepaymentInput,
  CreateTransactionInput,
  ListOperationsQuery,
  ListTransactionsQuery,
  UpdateMilestoneInput,
} from "../schema/transactions.schema";

function buildRoleFilter(
  user: AuthenticatedUser,
): Prisma.TransactionWhereInput {
  if (user.role === UserRole.PRUDENT_ADMIN) return {};
  if (user.role === UserRole.INVESTOR) {
    if (!user.investorProfileId)
      throw new ForbiddenError("Investor profile missing");
    return { investorId: user.investorProfileId };
  }
  if (user.role === UserRole.INVESTEE) {
    if (!user.investeeProfileId)
      throw new ForbiddenError("Investee profile missing");
    return { investeeId: user.investeeProfileId };
  }
  throw new ForbiddenError("Unsupported role");
}

function assertTransactionAccess(
  user: AuthenticatedUser,
  txn: { investorId: string; investeeId: string },
): void {
  if (user.role === UserRole.PRUDENT_ADMIN) return;
  if (
    user.role === UserRole.INVESTOR &&
    txn.investorId === user.investorProfileId
  )
    return;
  if (
    user.role === UserRole.INVESTEE &&
    txn.investeeId === user.investeeProfileId
  )
    return;
  throw new ForbiddenError("You do not have access to this transaction");
}

function buildSearchWhere(
  roleWhere: Prisma.TransactionWhereInput,
  search?: string,
): Prisma.TransactionWhereInput {
  const q = search?.trim();
  if (!q) return roleWhere;
  return {
    AND: [
      roleWhere,
      {
        OR: [
          { reference: { contains: q, mode: "insensitive" } },
          { commodity: { contains: q, mode: "insensitive" } },
          { investee: { businessName: { contains: q, mode: "insensitive" } } },
          { investor: { name: { contains: q, mode: "insensitive" } } },
        ],
      },
    ],
  };
}

function serializeTransactionSummary(row: {
  id: string;
  reference: string;
  commodity: string;
  commercialActivity: string;
  status: TransactionSummaryDto["status"];
  investee: TransactionSummaryDto["investee"];
  investor: TransactionSummaryDto["investor"];
  capitalDeployedNgn: unknown;
  expectedProcurementMt: number;
  verifiedProcurementMt: number;
  procurementDeviationThresholdPct: number;
  procurementUnitPriceNgn: unknown;
  projectedSellingPriceNgn: unknown;
  timelineStart: Date;
  timelineEnd: Date;
  repayments: Array<{ amountNgn: unknown }>;
  riskAlerts: Array<{ id: string }>;
}): TransactionSummaryDto {
  const deployed = Number(row.capitalDeployedNgn);
  const repaid = row.repayments.reduce(
    (sum, r) => sum + Number(r.amountNgn),
    0,
  );
  const outstanding = calculateOutstandingPrincipal(deployed, repaid);
  const deviationPct = calculateProcurementDeviationPct(
    row.expectedProcurementMt,
    row.verifiedProcurementMt,
  );
  const unitPrice = row.procurementUnitPriceNgn
    ? Number(row.procurementUnitPriceNgn)
    : null;
  const sellingPrice = row.projectedSellingPriceNgn
    ? Number(row.projectedSellingPriceNgn)
    : null;

  return {
    id: row.id,
    reference: row.reference,
    commodity: row.commodity,
    commercialActivity: row.commercialActivity,
    status: row.status,
    investee: row.investee,
    investor: row.investor,
    capitalDeployedNgn: deployed,
    totalRepaidNgn: repaid,
    outstandingPrincipalNgn: outstanding,
    expectedProcurementMt: row.expectedProcurementMt,
    verifiedProcurementMt: row.verifiedProcurementMt,
    procurementDeviationThresholdPct: row.procurementDeviationThresholdPct,
    procurementDeviationPct: deviationPct,
    procurementUnitPriceNgn: unitPrice,
    projectedSellingPriceNgn: sellingPrice,
    estimatedMarginPct: calculateEstimatedMarginPct(unitPrice, sellingPrice),
    openAlertsCount: row.riskAlerts.length,
    timelineStart: row.timelineStart.toISOString(),
    timelineEnd: row.timelineEnd.toISOString(),
  };
}

export async function listTransactions(
  user: AuthenticatedUser,
  query: ListTransactionsQuery = {},
): Promise<TransactionPortfolioDto> {
  const roleWhere = buildRoleFilter(user);
  const filteredWhere = buildSearchWhere(roleWhere, query.search);
  const page = query.page ?? 1;

  if (query.limit) {
    const skip = (page - 1) * query.limit;
    const [rows, totalCount, txnAgg, repayAgg, openAlertsCount] =
      await Promise.all([
        prisma.transaction.findMany({
          where: filteredWhere,
          include: {
            investee: {
              select: { id: true, businessName: true, sector: true },
            },
            investor: { select: { id: true, name: true, code: true } },
            repayments: { select: { amountNgn: true } },
            riskAlerts: { where: { status: "OPEN" }, select: { id: true } },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: query.limit,
        }),
        prisma.transaction.count({ where: filteredWhere }),
        prisma.transaction.aggregate({
          where: roleWhere,
          _sum: { capitalDeployedNgn: true },
          _count: true,
        }),
        prisma.repayment.aggregate({
          where: { transaction: roleWhere },
          _sum: { amountNgn: true },
        }),
        prisma.riskAlert.count({
          where: { status: "OPEN", transaction: roleWhere },
        }),
      ]);

    const totalDeployedNgn = Number(txnAgg._sum.capitalDeployedNgn ?? 0);
    const totalRepaidNgn = Number(repayAgg._sum.amountNgn ?? 0);
    const transactions = rows.map(serializeTransactionSummary);

    return {
      transactions,
      totalCount,
      page,
      limit: query.limit,
      hasMore: skip + transactions.length < totalCount,
      metrics: {
        totalDeployedNgn,
        totalRepaidNgn,
        totalOutstandingExposureNgn: calculateOutstandingPrincipal(
          totalDeployedNgn,
          totalRepaidNgn,
        ),
        activeTransactionsCount: txnAgg._count,
        openAlertsCount,
      },
    };
  }

  const rows = await prisma.transaction.findMany({
    where: filteredWhere,
    include: {
      investee: { select: { id: true, businessName: true, sector: true } },
      investor: { select: { id: true, name: true, code: true } },
      repayments: { select: { amountNgn: true } },
      riskAlerts: { where: { status: "OPEN" }, select: { id: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const transactions = rows.map(serializeTransactionSummary);
  const totalDeployedNgn = transactions.reduce(
    (sum, t) => sum + t.capitalDeployedNgn,
    0,
  );
  const totalRepaidNgn = transactions.reduce(
    (sum, t) => sum + t.totalRepaidNgn,
    0,
  );
  const totalOutstandingExposureNgn = transactions.reduce(
    (sum, t) => sum + t.outstandingPrincipalNgn,
    0,
  );
  const openAlertsCount = transactions.reduce(
    (sum, t) => sum + t.openAlertsCount,
    0,
  );

  return {
    transactions,
    totalCount: transactions.length,
    page,
    limit: transactions.length || 50,
    hasMore: false,
    metrics: {
      totalDeployedNgn,
      totalRepaidNgn,
      totalOutstandingExposureNgn,
      activeTransactionsCount: transactions.length,
      openAlertsCount,
    },
  };
}

export async function exportTransactionsWorkbook(
  user: AuthenticatedUser,
  search?: string,
): Promise<Buffer> {
  const portfolio = await listTransactions(user, { search });
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Transaction Register");

  sheet.columns = [
    { header: "Reference", key: "reference", width: 16 },
    { header: "Investee", key: "investee", width: 26 },
    { header: "Investor", key: "investor", width: 28 },
    { header: "Commodity", key: "commodity", width: 14 },
    { header: "Deployed (NGN)", key: "deployed", width: 18 },
    { header: "Repaid (NGN)", key: "repaid", width: 18 },
    { header: "Outstanding (NGN)", key: "outstanding", width: 18 },
    { header: "Expected (MT)", key: "expectedMt", width: 15 },
    { header: "Verified (MT)", key: "verifiedMt", width: 15 },
    { header: "Deviation (%)", key: "deviationPct", width: 15 },
    { header: "Status", key: "status", width: 14 },
    { header: "Timeline Start", key: "timelineStart", width: 16 },
    { header: "Timeline End", key: "timelineEnd", width: 16 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };

  for (const txn of portfolio.transactions) {
    sheet.addRow({
      reference: txn.reference,
      investee: txn.investee.businessName,
      investor: `${txn.investor.name} (${txn.investor.code})`,
      commodity: txn.commodity,
      deployed: txn.capitalDeployedNgn,
      repaid: txn.totalRepaidNgn,
      outstanding: txn.outstandingPrincipalNgn,
      expectedMt: txn.expectedProcurementMt,
      verifiedMt: txn.verifiedProcurementMt,
      deviationPct: txn.procurementDeviationPct,
      status: txn.status,
      timelineStart: txn.timelineStart.slice(0, 10),
      timelineEnd: txn.timelineEnd.slice(0, 10),
    });
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function getTransactionDetail(
  transactionId: string,
  user: AuthenticatedUser,
): Promise<TransactionDetailDto> {
  const isPrudent = user.role === UserRole.PRUDENT_ADMIN;

  const row = await prisma.transaction.findUnique({
    where: { id: transactionId },
    include: {
      investee: { select: { id: true, businessName: true, sector: true } },
      investor: { select: { id: true, name: true, code: true } },
      milestones: { orderBy: { targetDate: "asc" } },
      repayments: { orderBy: { paidAt: "desc" } },
      reports: {
        where: isPrudent ? {} : { status: ReportStatus.VERIFIED_PUBLISHED },
        include: {
          author: { select: { name: true } },
          verifier: { select: { name: true } },
          evidenceFiles: { orderBy: { createdAt: "desc" } },
          amendments: {
            include: { editor: { select: { name: true } } },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: { createdAt: "desc" },
      },
      riskAlerts: { orderBy: { createdAt: "desc" } },
      recommendations: {
        where:
          user.role === UserRole.INVESTOR
            ? { targetAudience: { in: ["INVESTOR", "BOTH"] } }
            : user.role === UserRole.INVESTEE
              ? { targetAudience: { in: ["INVESTEE", "BOTH"] } }
              : {},
        include: { author: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!row) {
    throw new NotFoundError("Transaction not found");
  }

  assertTransactionAccess(user, row);

  const deployed = Number(row.capitalDeployedNgn);
  const repaid = row.repayments.reduce(
    (sum, r) => sum + Number(r.amountNgn),
    0,
  );
  const outstanding = calculateOutstandingPrincipal(deployed, repaid);
  const unitPrice = row.procurementUnitPriceNgn
    ? Number(row.procurementUnitPriceNgn)
    : null;
  const sellingPrice = row.projectedSellingPriceNgn
    ? Number(row.projectedSellingPriceNgn)
    : null;

  return {
    id: row.id,
    reference: row.reference,
    commodity: row.commodity,
    commercialActivity: row.commercialActivity,
    status: row.status,
    investee: row.investee,
    investor: row.investor,
    capitalDeployedNgn: deployed,
    totalRepaidNgn: repaid,
    outstandingPrincipalNgn: outstanding,
    expectedProcurementMt: row.expectedProcurementMt,
    verifiedProcurementMt: row.verifiedProcurementMt,
    procurementDeviationThresholdPct: row.procurementDeviationThresholdPct,
    procurementDeviationPct: calculateProcurementDeviationPct(
      row.expectedProcurementMt,
      row.verifiedProcurementMt,
    ),
    procurementUnitPriceNgn: unitPrice,
    projectedSellingPriceNgn: sellingPrice,
    estimatedMarginPct: calculateEstimatedMarginPct(unitPrice, sellingPrice),
    openAlertsCount: row.riskAlerts.filter((a) => a.status === "OPEN").length,
    timelineStart: row.timelineStart.toISOString(),
    timelineEnd: row.timelineEnd.toISOString(),
    milestones: row.milestones.map((m) => ({
      id: m.id,
      title: m.title,
      description: m.description,
      targetDate: m.targetDate.toISOString(),
      status: m.status,
      completedAt: m.completedAt?.toISOString() ?? null,
    })),
    repayments: row.repayments.map((r) => ({
      id: r.id,
      amountNgn: Number(r.amountNgn),
      paidAt: r.paidAt.toISOString(),
      reference: r.reference,
      notes: r.notes,
    })),
    reports: row.reports.map((rep) => ({
      id: rep.id,
      title: rep.title,
      observations: rep.observations,
      verifiedVolumeMt: rep.verifiedVolumeMt,
      status: rep.status,
      version: rep.version,
      publishedAt: rep.publishedAt?.toISOString() ?? null,
      createdAt: rep.createdAt.toISOString(),
      authorName: rep.author.name,
      verifierName: rep.verifier?.name ?? null,
      evidenceFiles: rep.evidenceFiles.map((ef) => ({
        id: ef.id,
        fileName: ef.fileName,
        mimeType: ef.mimeType,
        sizeBytes: ef.sizeBytes,
        category: ef.category,
        createdAt: ef.createdAt.toISOString(),
      })),
      amendments: rep.amendments.map((am) => ({
        id: am.id,
        summaryOfChanges: am.summaryOfChanges,
        createdAt: am.createdAt.toISOString(),
        editorName: am.editor.name,
      })),
    })),
    riskAlerts: row.riskAlerts.map((a) => ({
      id: a.id,
      type: a.type,
      severity: a.severity,
      title: a.title,
      message: a.message,
      status: a.status,
      createdAt: a.createdAt.toISOString(),
    })),
    recommendations: row.recommendations.map((rec) => ({
      id: rec.id,
      targetAudience: rec.targetAudience,
      title: rec.title,
      mitigationAction: rec.mitigationAction,
      createdAt: rec.createdAt.toISOString(),
      authorName: rec.author.name,
    })),
  };
}

export async function createTransaction(
  input: CreateTransactionInput,
  actorId: string,
): Promise<{ id: string; reference: string }> {
  const [investee, investor] = await Promise.all([
    prisma.investeeProfile.findUnique({ where: { id: input.investeeId } }),
    prisma.investorProfile.findUnique({ where: { id: input.investorId } }),
  ]);

  if (!investee) throw new NotFoundError("Investee profile not found");
  if (!investor) throw new NotFoundError("Investor profile not found");

  const count = await prisma.transaction.count();
  const reference = `TXN-2026-${String(count + 1).padStart(3, "0")}`;

  const created = await prisma.$transaction(async (tx) => {
    const txn = await tx.transaction.create({
      data: {
        reference,
        investeeId: input.investeeId,
        investorId: input.investorId,
        commodity: input.commodity,
        commercialActivity: input.commercialActivity,
        capitalDeployedNgn: input.capitalDeployedNgn,
        expectedProcurementMt: input.expectedProcurementMt,
        procurementDeviationThresholdPct:
          input.procurementDeviationThresholdPct,
        procurementUnitPriceNgn: input.procurementUnitPriceNgn,
        projectedSellingPriceNgn: input.projectedSellingPriceNgn,
        timelineStart: new Date(input.timelineStart),
        timelineEnd: new Date(input.timelineEnd),
        milestones: input.milestones
          ? {
              create: input.milestones.map((m) => ({
                title: m.title,
                description: m.description,
                targetDate: new Date(m.targetDate),
              })),
            }
          : undefined,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "TRANSACTION_CREATED",
        entityType: "Transaction",
        entityId: txn.id,
        metadata: { reference, commodity: input.commodity },
      },
    });

    return txn;
  });

  logger.info(
    { id: created.id, reference: created.reference },
    "transaction_created",
  );
  return { id: created.id, reference: created.reference };
}

export async function addMilestone(
  transactionId: string,
  input: CreateMilestoneInput,
  actorId: string,
) {
  const txn = await prisma.transaction.findUnique({
    where: { id: transactionId },
  });
  if (!txn) throw new NotFoundError("Transaction not found");

  return prisma.$transaction(async (tx) => {
    const milestone = await tx.milestone.create({
      data: {
        transactionId,
        title: input.title,
        description: input.description,
        targetDate: new Date(input.targetDate),
      },
    });

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "MILESTONE_ADDED",
        entityType: "Milestone",
        entityId: milestone.id,
        metadata: { transactionId, title: input.title },
      },
    });

    return milestone;
  });
}

export async function updateMilestoneStatus(
  transactionId: string,
  milestoneId: string,
  input: UpdateMilestoneInput,
  actorId: string,
) {
  const milestone = await prisma.milestone.findFirst({
    where: { id: milestoneId, transactionId },
  });
  if (!milestone) throw new NotFoundError("Milestone not found");

  return prisma.$transaction(async (tx) => {
    const updated = await tx.milestone.update({
      where: { id: milestoneId },
      data: {
        status: input.status,
        completedAt: input.status === "COMPLETED" ? new Date() : null,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "MILESTONE_UPDATED",
        entityType: "Milestone",
        entityId: milestoneId,
        metadata: { status: input.status },
      },
    });

    return updated;
  });
}

export async function recordRepayment(
  transactionId: string,
  input: CreateRepaymentInput,
  actorId: string,
) {
  const txn = await prisma.transaction.findUnique({
    where: { id: transactionId },
    include: { repayments: { select: { amountNgn: true } } },
  });
  if (!txn) throw new NotFoundError("Transaction not found");

  const duplicateRef = await prisma.repayment.findUnique({
    where: { reference: input.reference },
  });
  if (duplicateRef) {
    throw new ConflictError("Repayment reference already exists");
  }

  const totalRepaid = txn.repayments.reduce(
    (sum, r) => sum + Number(r.amountNgn),
    0,
  );
  const outstanding = calculateOutstandingPrincipal(
    Number(txn.capitalDeployedNgn),
    totalRepaid,
  );
  if (input.amountNgn > outstanding) {
    throw new BusinessRuleError(
      `Repayment amount exceeds outstanding principal (₦${outstanding.toLocaleString()})`,
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const repayment = await tx.repayment.create({
      data: {
        transactionId,
        amountNgn: input.amountNgn,
        paidAt: new Date(input.paidAt),
        reference: input.reference,
        notes: input.notes,
        recordedById: actorId,
      },
    });

    const newOutstanding = calculateOutstandingPrincipal(
      outstanding,
      input.amountNgn,
    );
    if (newOutstanding === 0) {
      await tx.transaction.update({
        where: { id: transactionId },
        data: { status: "COMPLETED" },
      });
    }

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "REPAYMENT_RECORDED",
        entityType: "Repayment",
        entityId: repayment.id,
        metadata: {
          transactionId,
          amountNgn: input.amountNgn,
          reference: input.reference,
        },
      },
    });

    return { repayment, outstandingPrincipalNgn: newOutstanding };
  });

  logger.info(
    { id: result.repayment.id, transactionId, amountNgn: input.amountNgn },
    "repayment_recorded",
  );
  return result;
}

export async function listOperations(
  user: AuthenticatedUser,
  query: ListOperationsQuery = {},
): Promise<OperationsRegisterDto> {
  const roleWhere = buildRoleFilter(user);
  const transactionWhere: Prisma.TransactionWhereInput = query.transactionId
    ? { AND: [roleWhere, { id: query.transactionId }] }
    : roleWhere;
  const isPrudent = user.role === UserRole.PRUDENT_ADMIN;

  const [reports, repayments, milestones, riskAlerts, recommendations] =
    await Promise.all([
      !query.type || query.type === "REPORT"
        ? prisma.monitoringReport.findMany({
            where: {
              transaction: transactionWhere,
              ...(isPrudent ? {} : { status: ReportStatus.VERIFIED_PUBLISHED }),
            },
            include: {
              transaction: {
                select: {
                  id: true,
                  reference: true,
                  commodity: true,
                  investee: { select: { businessName: true } },
                },
              },
              author: { select: { name: true } },
              evidenceFiles: { orderBy: { createdAt: "desc" } },
              amendments: {
                include: { editor: { select: { name: true } } },
                orderBy: { createdAt: "desc" },
              },
            },
          })
        : Promise.resolve([]),
      !query.type || query.type === "REPAYMENT"
        ? prisma.repayment.findMany({
            where: { transaction: transactionWhere },
            include: {
              transaction: {
                select: {
                  id: true,
                  reference: true,
                  commodity: true,
                  investee: { select: { businessName: true } },
                },
              },
            },
          })
        : Promise.resolve([]),
      !query.type || query.type === "MILESTONE"
        ? prisma.milestone.findMany({
            where: { transaction: transactionWhere },
            include: {
              transaction: {
                select: {
                  id: true,
                  reference: true,
                  commodity: true,
                  investee: { select: { businessName: true } },
                },
              },
            },
          })
        : Promise.resolve([]),
      !query.type || query.type === "RISK_ALERT"
        ? prisma.riskAlert.findMany({
            where: { transaction: transactionWhere },
            include: {
              transaction: {
                select: {
                  id: true,
                  reference: true,
                  commodity: true,
                  investee: { select: { businessName: true } },
                },
              },
            },
          })
        : Promise.resolve([]),
      !query.type || query.type === "RECOMMENDATION"
        ? prisma.recommendation.findMany({
            where: { transaction: transactionWhere },
            include: {
              transaction: {
                select: {
                  id: true,
                  reference: true,
                  commodity: true,
                  investee: { select: { businessName: true } },
                },
              },
              author: { select: { name: true } },
            },
          })
        : Promise.resolve([]),
    ]);

  const items: OperationRegisterItemDto[] = [
    ...reports.map((r) => ({
      id: r.id,
      type: "REPORT" as const,
      transactionId: r.transaction.id,
      transactionReference: r.transaction.reference,
      commodity: r.transaction.commodity,
      investeeName: r.transaction.investee.businessName,
      title: `${r.title} (v${r.version})`,
      summary: r.observations,
      status: r.status,
      occurredAt: (r.publishedAt ?? r.updatedAt).toISOString(),
      verifiedVolumeMt: r.verifiedVolumeMt,
      version: r.version,
      authorName: r.author.name,
      evidenceFiles: r.evidenceFiles.map((f) => ({
        id: f.id,
        fileName: f.fileName,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes,
        category: f.category,
        createdAt: f.createdAt.toISOString(),
      })),
      amendments: r.amendments.map((am) => ({
        id: am.id,
        summaryOfChanges: am.summaryOfChanges,
        createdAt: am.createdAt.toISOString(),
        editorName: am.editor.name,
      })),
    })),
    ...repayments.map((rep) => ({
      id: rep.id,
      type: "REPAYMENT" as const,
      transactionId: rep.transaction.id,
      transactionReference: rep.transaction.reference,
      commodity: rep.transaction.commodity,
      investeeName: rep.transaction.investee.businessName,
      title: rep.reference,
      summary: rep.notes ?? "Principal repayment recorded",
      status: "RECORDED",
      occurredAt: rep.paidAt.toISOString(),
      amountNgn: Number(rep.amountNgn),
    })),
    ...milestones.map((m) => ({
      id: m.id,
      type: "MILESTONE" as const,
      transactionId: m.transaction.id,
      transactionReference: m.transaction.reference,
      commodity: m.transaction.commodity,
      investeeName: m.transaction.investee.businessName,
      title: m.title,
      summary: m.description ?? "Contract milestone",
      status: m.status,
      occurredAt: m.updatedAt.toISOString(),
      targetDate: m.targetDate.toISOString(),
      completedAt: m.completedAt ? m.completedAt.toISOString() : null,
    })),
    ...riskAlerts.map((a) => ({
      id: a.id,
      type: "RISK_ALERT" as const,
      transactionId: a.transaction.id,
      transactionReference: a.transaction.reference,
      commodity: a.transaction.commodity,
      investeeName: a.transaction.investee.businessName,
      title: a.title,
      summary: a.message,
      status: a.status,
      severity: a.severity,
      occurredAt: a.updatedAt.toISOString(),
    })),
    ...recommendations.map((rec) => ({
      id: rec.id,
      type: "RECOMMENDATION" as const,
      transactionId: rec.transaction.id,
      transactionReference: rec.transaction.reference,
      commodity: rec.transaction.commodity,
      investeeName: rec.transaction.investee.businessName,
      title: rec.title,
      summary: rec.mitigationAction,
      status: rec.targetAudience,
      targetAudience: rec.targetAudience,
      authorName: rec.author.name,
      occurredAt: rec.createdAt.toISOString(),
    })),
  ];

  const q = query.search?.trim().toLowerCase();
  const filtered = q
    ? items.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q) ||
          item.transactionReference.toLowerCase().includes(q) ||
          item.investeeName.toLowerCase().includes(q) ||
          item.commodity.toLowerCase().includes(q),
      )
    : items;

  const sortDir = query.sort === "asc" ? 1 : -1;
  filtered.sort(
    (a, b) =>
      sortDir *
      (new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()),
  );

  const page = query.page ?? 1;
  const limit = query.limit ?? 15;
  const start = (page - 1) * limit;
  const paged = filtered.slice(start, start + limit);

  return {
    items: paged,
    totalCount: filtered.length,
    page,
    limit,
    hasMore: start + paged.length < filtered.length,
  };
}
