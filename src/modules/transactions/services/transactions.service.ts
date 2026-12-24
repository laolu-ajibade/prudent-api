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
  TransactionDetailDto,
  TransactionPortfolioDto,
  TransactionSummaryDto,
} from "../dto/transactions.dto";
import type {
  CreateMilestoneInput,
  CreateRepaymentInput,
  CreateTransactionInput,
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

function filterBySearch(
  items: TransactionSummaryDto[],
  search?: string,
): TransactionSummaryDto[] {
  const q = search?.trim().toLowerCase();
  if (!q) return items;
  return items.filter(
    (t) =>
      t.reference.toLowerCase().includes(q) ||
      t.commodity.toLowerCase().includes(q) ||
      t.investee.businessName.toLowerCase().includes(q) ||
      t.investor.name.toLowerCase().includes(q),
  );
}

export async function listTransactions(
  user: AuthenticatedUser,
  query: ListTransactionsQuery = {},
): Promise<TransactionPortfolioDto> {
  const where = buildRoleFilter(user);

  const rows = await prisma.transaction.findMany({
    where,
    include: {
      investee: { select: { id: true, businessName: true, sector: true } },
      investor: { select: { id: true, name: true, code: true } },
      repayments: { select: { amountNgn: true } },
      riskAlerts: { where: { status: "OPEN" }, select: { id: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const allTransactions: TransactionSummaryDto[] = rows.map((row) => {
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
  });

  const totalDeployedNgn = allTransactions.reduce(
    (sum, t) => sum + t.capitalDeployedNgn,
    0,
  );
  const totalRepaidNgn = allTransactions.reduce(
    (sum, t) => sum + t.totalRepaidNgn,
    0,
  );
  const totalOutstandingExposureNgn = allTransactions.reduce(
    (sum, t) => sum + t.outstandingPrincipalNgn,
    0,
  );
  const openAlertsCount = allTransactions.reduce(
    (sum, t) => sum + t.openAlertsCount,
    0,
  );

  const filtered = filterBySearch(allTransactions, query.search);
  const totalCount = filtered.length;
  const page = query.page ?? 1;
  const limit = query.limit ?? (totalCount || 50);
  const start = (page - 1) * limit;
  const paginated = query.limit
    ? filtered.slice(start, start + limit)
    : filtered;

  return {
    transactions: paginated,
    totalCount,
    page,
    limit,
    hasMore: query.limit ? start + paginated.length < totalCount : false,
    metrics: {
      totalDeployedNgn,
      totalRepaidNgn,
      totalOutstandingExposureNgn,
      activeTransactionsCount: allTransactions.length,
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
