import type {
  AlertSeverity,
  AlertStatus,
  EvidenceCategory,
  MilestoneStatus,
  RecommendationAudience,
  ReportStatus,
  TransactionStatus,
} from "@prisma/client";

export interface TransactionSummaryDto {
  id: string;
  reference: string;
  commodity: string;
  commercialActivity: string;
  status: TransactionStatus;
  investee: {
    id: string;
    businessName: string;
    sector: string;
  };
  investor: {
    id: string;
    name: string;
    code: string;
  };
  capitalDeployedNgn: number;
  totalRepaidNgn: number;
  outstandingPrincipalNgn: number;
  expectedProcurementMt: number;
  verifiedProcurementMt: number;
  procurementDeviationThresholdPct: number;
  procurementDeviationPct: number;
  procurementUnitPriceNgn: number | null;
  projectedSellingPriceNgn: number | null;
  estimatedMarginPct: number | null;
  openAlertsCount: number;
  timelineStart: string;
  timelineEnd: string;
}

export interface TransactionPortfolioDto {
  transactions: TransactionSummaryDto[];
  totalCount: number;
  page: number;
  limit: number;
  hasMore: boolean;
  metrics: {
    totalDeployedNgn: number;
    totalRepaidNgn: number;
    totalOutstandingExposureNgn: number;
    activeTransactionsCount: number;
    openAlertsCount: number;
  };
}

export interface TransactionDetailDto extends TransactionSummaryDto {
  milestones: Array<{
    id: string;
    title: string;
    description: string | null;
    targetDate: string;
    status: MilestoneStatus;
    completedAt: string | null;
  }>;
  repayments: Array<{
    id: string;
    amountNgn: number;
    paidAt: string;
    reference: string;
    notes: string | null;
  }>;
  reports: Array<{
    id: string;
    title: string;
    observations: string;
    verifiedVolumeMt: number;
    status: ReportStatus;
    version: number;
    publishedAt: string | null;
    createdAt: string;
    authorName: string;
    verifierName: string | null;
    evidenceFiles: Array<{
      id: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      category: EvidenceCategory;
      createdAt: string;
    }>;
    amendments: Array<{
      id: string;
      summaryOfChanges: string;
      createdAt: string;
      editorName: string;
    }>;
  }>;
  riskAlerts: Array<{
    id: string;
    type: string;
    severity: AlertSeverity;
    title: string;
    message: string;
    status: AlertStatus;
    createdAt: string;
  }>;
  recommendations: Array<{
    id: string;
    targetAudience: RecommendationAudience;
    title: string;
    mitigationAction: string;
    createdAt: string;
    authorName: string;
  }>;
}

export type OperationType =
  | "REPORT"
  | "REPAYMENT"
  | "MILESTONE"
  | "RISK_ALERT"
  | "RECOMMENDATION";

export interface OperationRegisterItemDto {
  id: string;
  type: OperationType;
  transactionId: string;
  transactionReference: string;
  commodity: string;
  investeeName: string;
  title: string;
  summary: string;
  status: string;
  occurredAt: string;
  amountNgn?: number;
  verifiedVolumeMt?: number;
  version?: number;
  targetDate?: string;
  completedAt?: string | null;
  severity?: AlertSeverity;
  targetAudience?: RecommendationAudience;
  authorName?: string;
  evidenceFiles?: Array<{
    id: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    category: EvidenceCategory;
    createdAt: string;
  }>;
  amendments?: Array<{
    id: string;
    summaryOfChanges: string;
    createdAt: string;
    editorName: string;
  }>;
}

export interface OperationsRegisterDto {
  items: OperationRegisterItemDto[];
  totalCount: number;
  page: number;
  limit: number;
  hasMore: boolean;
}
