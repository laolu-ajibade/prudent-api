import {
  AlertSeverity,
  ReportStatus,
  TransactionStatus,
  UserRole,
} from "@prisma/client";
import { ALERT_TYPES } from "../../../config/constants";
import {
  BusinessRuleError,
  ForbiddenError,
  NotFoundError,
} from "../../../lib/errors";
import { logger } from "../../../lib/logger";
import { prisma } from "../../../lib/prisma";
import { storageService } from "../../../lib/storageService";
import type { AuthenticatedUser } from "../../../types";
import { calculateProcurementDeviationPct } from "../../../utils/calculations";
import type {
  EvidenceDownloadDto,
  ReportMutationResultDto,
} from "../dto/reports.dto";
import type {
  AmendPublishedReportInput,
  AttachEvidenceInput,
  CreateReportInput,
  UpdateDraftReportInput,
} from "../schema/reports.schema";

export async function createDraftReport(
  input: CreateReportInput,
  actorId: string,
): Promise<ReportMutationResultDto> {
  const txn = await prisma.transaction.findUnique({
    where: { id: input.transactionId },
  });
  if (!txn) throw new NotFoundError("Transaction not found");

  const report = await prisma.$transaction(async (tx) => {
    const created = await tx.monitoringReport.create({
      data: {
        transactionId: input.transactionId,
        authorId: actorId,
        title: input.title,
        observations: input.observations,
        verifiedVolumeMt: input.verifiedVolumeMt,
        status: ReportStatus.DRAFT,
      },
    });

    if (input.evidenceFiles && input.evidenceFiles.length > 0) {
      await tx.evidenceFile.createMany({
        data: input.evidenceFiles.map((file) => ({
          transactionId: input.transactionId,
          reportId: created.id,
          uploadedById: actorId,
          fileName: file.fileName,
          mimeType: file.mimeType,
          sizeBytes: file.sizeBytes,
          r2Key: file.r2Key,
          publicUrl: file.publicUrl,
          category: file.category,
        })),
      });
    }

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "REPORT_DRAFTED",
        entityType: "MonitoringReport",
        entityId: created.id,
        metadata: { transactionId: input.transactionId },
      },
    });

    return created;
  });

  return {
    id: report.id,
    status: report.status,
    version: report.version,
    publishedAt: null,
  };
}

export async function updateDraftReport(
  reportId: string,
  input: UpdateDraftReportInput,
  actorId: string,
): Promise<ReportMutationResultDto> {
  const existing = await prisma.monitoringReport.findUnique({
    where: { id: reportId },
    include: { _count: { select: { evidenceFiles: true } } },
  });
  if (!existing) throw new NotFoundError("Monitoring report not found");
  if (existing.status !== ReportStatus.DRAFT) {
    throw new BusinessRuleError(
      "Only draft reports can be edited directly; use amend instead",
    );
  }
  if (
    input.evidenceFiles &&
    existing._count.evidenceFiles + input.evidenceFiles.length > 4
  ) {
    throw new BusinessRuleError(
      "Maximum 4 evidence files allowed per monitoring report",
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const rep = await tx.monitoringReport.update({
      where: { id: reportId },
      data: {
        title: input.title,
        observations: input.observations,
        verifiedVolumeMt: input.verifiedVolumeMt,
      },
    });

    if (input.evidenceFiles && input.evidenceFiles.length > 0) {
      await tx.evidenceFile.createMany({
        data: input.evidenceFiles.map((file) => ({
          transactionId: existing.transactionId,
          reportId,
          uploadedById: actorId,
          fileName: file.fileName,
          mimeType: file.mimeType,
          sizeBytes: file.sizeBytes,
          r2Key: file.r2Key,
          publicUrl: file.publicUrl,
          category: file.category,
        })),
      });
    }

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "REPORT_DRAFT_UPDATED",
        entityType: "MonitoringReport",
        entityId: reportId,
      },
    });

    return rep;
  });

  return {
    id: updated.id,
    status: updated.status,
    version: updated.version,
    publishedAt: null,
  };
}

export async function verifyAndPublishReport(
  reportId: string,
  actorId: string,
): Promise<ReportMutationResultDto> {
  const existing = await prisma.monitoringReport.findUnique({
    where: { id: reportId },
    include: { transaction: true },
  });
  if (!existing) throw new NotFoundError("Monitoring report not found");
  if (existing.status === ReportStatus.VERIFIED_PUBLISHED) {
    throw new BusinessRuleError("Report is already verified and published");
  }

  const deviationPct = calculateProcurementDeviationPct(
    existing.transaction.expectedProcurementMt,
    existing.verifiedVolumeMt,
  );
  const exceedsThreshold =
    deviationPct > existing.transaction.procurementDeviationThresholdPct;

  const result = await prisma.$transaction(async (tx) => {
    const now = new Date();
    const published = await tx.monitoringReport.update({
      where: { id: reportId },
      data: {
        status: ReportStatus.VERIFIED_PUBLISHED,
        verifierId: actorId,
        publishedAt: now,
      },
    });

    await tx.transaction.update({
      where: { id: existing.transactionId },
      data: {
        verifiedProcurementMt: existing.verifiedVolumeMt,
        status: exceedsThreshold
          ? TransactionStatus.AT_RISK
          : existing.transaction.status,
      },
    });

    let generatedAlertId: string | null = null;
    if (exceedsThreshold) {
      const alert = await tx.riskAlert.create({
        data: {
          transactionId: existing.transactionId,
          type: ALERT_TYPES.PROCUREMENT_SHORTFALL,
          severity:
            deviationPct >= 20 ? AlertSeverity.HIGH : AlertSeverity.MEDIUM,
          title: `${deviationPct.toFixed(1)}% Procurement Shortfall Detected (${existing.transaction.commodity})`,
          message: `Verified procurement (${existing.verifiedVolumeMt} MT) is ${deviationPct.toFixed(2)}% below expected volume (${existing.transaction.expectedProcurementMt} MT), exceeding the ${existing.transaction.procurementDeviationThresholdPct}% threshold.`,
          triggeredBy: "SYSTEM_DEVIATION_CHECK",
        },
      });
      generatedAlertId = alert.id;
    }

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "REPORT_PUBLISHED",
        entityType: "MonitoringReport",
        entityId: reportId,
        metadata: {
          transactionId: existing.transactionId,
          verifiedVolumeMt: existing.verifiedVolumeMt,
          deviationPct,
          generatedAlertId,
        },
      },
    });

    return { published, generatedAlertId };
  });

  logger.info(
    {
      id: reportId,
      status: result.published.status,
      alertId: result.generatedAlertId,
    },
    "report_published",
  );

  return {
    id: result.published.id,
    status: result.published.status,
    version: result.published.version,
    publishedAt: result.published.publishedAt?.toISOString() ?? null,
    generatedAlertId: result.generatedAlertId,
  };
}

export async function amendPublishedReport(
  reportId: string,
  input: AmendPublishedReportInput,
  actorId: string,
): Promise<ReportMutationResultDto> {
  const existing = await prisma.monitoringReport.findUnique({
    where: { id: reportId },
    include: { transaction: true },
  });
  if (!existing) throw new NotFoundError("Monitoring report not found");
  if (existing.status !== ReportStatus.VERIFIED_PUBLISHED) {
    throw new BusinessRuleError("Only published reports can be amended");
  }

  const nextVolume = input.verifiedVolumeMt ?? existing.verifiedVolumeMt;
  const deviationPct = calculateProcurementDeviationPct(
    existing.transaction.expectedProcurementMt,
    nextVolume,
  );
  const exceedsThreshold =
    deviationPct > existing.transaction.procurementDeviationThresholdPct;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.reportAmendment.create({
      data: {
        reportId,
        editorId: actorId,
        summaryOfChanges: input.summaryOfChanges,
        previousSnapshot: {
          title: existing.title,
          observations: existing.observations,
          verifiedVolumeMt: existing.verifiedVolumeMt,
          version: existing.version,
        },
      },
    });

    const rep = await tx.monitoringReport.update({
      where: { id: reportId },
      data: {
        title: input.title ?? existing.title,
        observations: input.observations ?? existing.observations,
        verifiedVolumeMt: nextVolume,
        version: existing.version + 1,
      },
    });

    await tx.transaction.update({
      where: { id: existing.transactionId },
      data: {
        verifiedProcurementMt: nextVolume,
        status: exceedsThreshold
          ? TransactionStatus.AT_RISK
          : existing.transaction.status,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "REPORT_AMENDED",
        entityType: "MonitoringReport",
        entityId: reportId,
        metadata: { version: rep.version, summary: input.summaryOfChanges },
      },
    });

    return rep;
  });

  return {
    id: updated.id,
    status: updated.status,
    version: updated.version,
    publishedAt: updated.publishedAt?.toISOString() ?? null,
  };
}

export async function attachEvidenceToReport(
  reportId: string,
  input: AttachEvidenceInput,
  actorId: string,
) {
  const report = await prisma.monitoringReport.findUnique({
    where: { id: reportId },
  });
  if (!report) throw new NotFoundError("Monitoring report not found");

  return prisma.$transaction(async (tx) => {
    const file = await tx.evidenceFile.create({
      data: {
        transactionId: report.transactionId,
        reportId,
        uploadedById: actorId,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        r2Key: input.r2Key,
        publicUrl: input.publicUrl,
        category: input.category,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "EVIDENCE_ATTACHED",
        entityType: "EvidenceFile",
        entityId: file.id,
        metadata: { reportId, fileName: input.fileName },
      },
    });

    return file;
  });
}

export async function getAuthorizedEvidenceDownload(
  evidenceId: string,
  user: AuthenticatedUser,
): Promise<EvidenceDownloadDto> {
  const evidence = await prisma.evidenceFile.findUnique({
    where: { id: evidenceId },
    include: {
      transaction: { select: { investorId: true, investeeId: true } },
      report: { select: { status: true } },
    },
  });

  if (!evidence) throw new NotFoundError("Evidence file not found");

  if (user.role === UserRole.INVESTOR) {
    if (evidence.transaction.investorId !== user.investorProfileId) {
      throw new ForbiddenError("You do not have access to this evidence");
    }
    if (
      !evidence.report ||
      evidence.report.status !== ReportStatus.VERIFIED_PUBLISHED
    ) {
      throw new ForbiddenError("Unverified draft evidence is not accessible");
    }
  } else if (user.role === UserRole.INVESTEE) {
    if (evidence.transaction.investeeId !== user.investeeProfileId) {
      throw new ForbiddenError("You do not have access to this evidence");
    }
    if (
      !evidence.report ||
      evidence.report.status !== ReportStatus.VERIFIED_PUBLISHED
    ) {
      throw new ForbiddenError("Unverified draft evidence is not accessible");
    }
  }

  const downloadUrl = await storageService.getPresignedDownloadUrl(
    evidence.r2Key,
    3600,
    evidence.fileName,
  );

  return {
    downloadUrl,
    fileName: evidence.fileName,
  };
}

export async function deleteDraftEvidence(
  reportId: string,
  evidenceId: string,
  actorId: string,
) {
  const report = await prisma.monitoringReport.findUnique({
    where: { id: reportId },
  });
  if (!report) throw new NotFoundError("Monitoring report not found");
  if (report.status !== ReportStatus.DRAFT) {
    throw new BusinessRuleError(
      "Only evidence on draft reports can be deleted",
    );
  }

  const existingFile = await prisma.evidenceFile.findFirst({
    where: { id: evidenceId, reportId },
  });
  if (!existingFile) throw new NotFoundError("Evidence file not found");

  await prisma.$transaction(async (tx) => {
    await tx.evidenceFile.delete({ where: { id: evidenceId } });

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "EVIDENCE_DELETED",
        entityType: "EvidenceFile",
        entityId: evidenceId,
        metadata: { reportId, fileName: existingFile.fileName },
      },
    });
  });

  logger.info({ id: evidenceId, reportId }, "evidence_deleted");
  return { deletedId: evidenceId };
}

export async function deleteDraftReport(reportId: string, actorId: string) {
  const existing = await prisma.monitoringReport.findUnique({
    where: { id: reportId },
  });
  if (!existing) throw new NotFoundError("Monitoring report not found");
  if (existing.status !== ReportStatus.DRAFT) {
    throw new BusinessRuleError("Only draft reports can be deleted");
  }

  await prisma.$transaction(async (tx) => {
    await tx.evidenceFile.deleteMany({ where: { reportId } });
    await tx.monitoringReport.delete({ where: { id: reportId } });

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "REPORT_DRAFT_DELETED",
        entityType: "MonitoringReport",
        entityId: reportId,
        metadata: {
          transactionId: existing.transactionId,
          title: existing.title,
        },
      },
    });
  });

  logger.info(
    { id: reportId, transactionId: existing.transactionId },
    "draft_report_deleted",
  );
  return { deletedId: reportId };
}
