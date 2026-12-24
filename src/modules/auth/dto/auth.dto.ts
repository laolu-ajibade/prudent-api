import type { AuthenticatedUser } from "../../../types";

export interface AuthResponseDto {
  token: string;
  refreshToken: string;
  user: AuthenticatedUser;
}

export interface SignupResponseDto {
  email: string;
  requiresVerification: boolean;
  message: string;
  devOtp?: string;
}

export function toAuthenticatedUserDto(user: {
  id: string;
  email: string;
  name: string;
  role: AuthenticatedUser["role"];
  investorProfile: { id: string; name?: string; code?: string } | null;
  investeeProfile: {
    id: string;
    businessName?: string;
    sector?: string;
    contactName?: string;
    contactEmail?: string;
  } | null;
}): AuthenticatedUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    investorProfileId: user.investorProfile?.id ?? null,
    investeeProfileId: user.investeeProfile?.id ?? null,
    investorProfile:
      user.investorProfile?.name && user.investorProfile?.code
        ? {
            name: user.investorProfile.name,
            code: user.investorProfile.code,
          }
        : undefined,
    investeeProfile:
      user.investeeProfile?.businessName &&
      user.investeeProfile?.sector &&
      user.investeeProfile?.contactName &&
      user.investeeProfile?.contactEmail
        ? {
            businessName: user.investeeProfile.businessName,
            sector: user.investeeProfile.sector,
            contactName: user.investeeProfile.contactName,
            contactEmail: user.investeeProfile.contactEmail,
          }
        : undefined,
  };
}
