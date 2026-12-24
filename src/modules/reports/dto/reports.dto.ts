import type { ReportStatus } from "@prisma/client";

export interface ReportMutationResultDto {
  id: string;
  status: ReportStatus;
  version: number;
  publishedAt: string | null;
  generatedAlertId?: string | null;
}

export interface EvidenceDownloadDto {
  downloadUrl: string;
  fileName: string;
}
