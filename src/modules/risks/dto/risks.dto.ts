import type { AlertSeverity, AlertStatus, UserRole } from "@prisma/client";

export interface RiskAlertDto {
  id: string;
  transactionId: string;
  transactionReference: string;
  commodity: string;
  investeeName: string;
  type: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  status: AlertStatus;
  triggeredBy: string;
  createdAt: string;
}

export interface AuditLogDto {
  id: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  metadata: unknown;
  createdAt: string;
}

export interface AuditLogPageDto {
  logs: AuditLogDto[];
  totalCount: number;
}
