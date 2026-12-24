import type { UserRole } from "@prisma/client";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  investorProfileId: string | null;
  investeeProfileId: string | null;
  investorProfile?: {
    name: string;
    code: string;
  } | null;
  investeeProfile?: {
    businessName: string;
    sector: string;
    contactName: string;
    contactEmail: string;
  } | null;
}

export interface ApiPaginationMeta {
  page?: number;
  limit?: number;
  total?: number;
  hasMore?: boolean;
}

export interface ApiSuccessEnvelope<T> {
  data: T;
  meta?: ApiPaginationMeta;
}

export interface ApiErrorDetail {
  field: string;
  issue: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
}

export type MediaResourceType = "image" | "video" | "raw";

export interface R2UploadResult {
  url: string;
  public_id: string;
  resource_type: MediaResourceType;
  format: string;
  bytes: number;
}

export interface R2PresignedUploadResult {
  uploadUrl: string;
  publicUrl: string;
  key: string;
  signedContentType: string;
}

export interface R2PresignedUploadInput {
  folder?: string;
  filename: string;
  mimetype: string;
  expiresInSeconds?: number;
}

export interface CommodityMarketQuote {
  commodity: string;
  symbol: string;
  priceUsd: number;
  priceNgn: number;
  fxRateNgn: number;
  unit: string;
  currency: string;
  source: string;
  isSimulated: boolean;
  isStale: boolean;
  fetchedAt: string;
}
