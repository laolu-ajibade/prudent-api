import crypto from "node:crypto";
import { UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import {
  EmailTemplateNames,
  OTP_EXPIRY_MINUTES,
  PASSWORD_RESET_EXPIRY_MINUTES,
  REFRESH_TOKEN_EXPIRY_MS,
  getEmailAssetUrls,
} from "../../../config/constants/email";
import { env } from "../../../config/env";
import { sendTemplatedEmail } from "../../../lib/email";
import {
  BusinessRuleError,
  ConflictError,
  UnauthorizedError,
} from "../../../lib/errors";
import { logger } from "../../../lib/logger";
import { prisma } from "../../../lib/prisma";
import type { AuthenticatedUser } from "../../../types";
import {
  type SignupResponseDto,
  toAuthenticatedUserDto,
} from "../dto/auth.dto";
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  ResetPasswordInput,
  SignupInput,
  UpdateProfileInput,
  VerifyOtpInput,
} from "../schema/auth.schema";

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function generateSixDigitCode(): string {
  return String(crypto.randomInt(100000, 999999));
}

export async function issueRefreshToken(
  userId: string,
  familyId?: string,
): Promise<string> {
  const rawToken = crypto.randomBytes(48).toString("hex");
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hashToken(rawToken),
      familyId: familyId ?? crypto.randomUUID(),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_EXPIRY_MS),
    },
  });
  return rawToken;
}

export async function rotateRefreshToken(
  rawRefreshToken: string,
): Promise<{ user: AuthenticatedUser; refreshToken: string }> {
  const tokenHash = hashToken(rawRefreshToken);
  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          investorProfile: { select: { id: true } },
          investeeProfile: { select: { id: true } },
        },
      },
    },
  });

  if (!existing || existing.expiresAt < new Date()) {
    throw new UnauthorizedError("Invalid or expired refresh token");
  }

  if (existing.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    logger.warn(
      { userId: existing.userId, familyId: existing.familyId },
      "refresh_token_reuse",
    );
    throw new UnauthorizedError("Session invalidated; please sign in again");
  }

  const nextRawToken = crypto.randomBytes(48).toString("hex");
  await prisma.$transaction([
    prisma.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    }),
    prisma.refreshToken.create({
      data: {
        userId: existing.userId,
        tokenHash: hashToken(nextRawToken),
        familyId: existing.familyId,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_EXPIRY_MS),
      },
    }),
  ]);

  return {
    user: toAuthenticatedUserDto(existing.user),
    refreshToken: nextRawToken,
  };
}

export async function revokeRefreshToken(
  rawRefreshToken?: string,
): Promise<void> {
  if (!rawRefreshToken) return;
  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(rawRefreshToken) },
  });
  if (!existing) return;
  await prisma.refreshToken.updateMany({
    where: { familyId: existing.familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function signupUser(
  input: SignupInput,
): Promise<SignupResponseDto> {
  const email = input.email.toLowerCase().trim();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new ConflictError("An account with this email already exists");
  }

  const passwordHash = await bcrypt.hash(input.password, 10);
  const otp = generateSixDigitCode();
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email,
        passwordHash,
        name: input.name,
        role: input.role,
        isEmailVerified: false,
        investorProfile:
          input.role === UserRole.INVESTOR
            ? {
                create: {
                  name: input.organizationName,
                  code: `INV-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
                },
              }
            : undefined,
        investeeProfile:
          input.role === UserRole.INVESTEE
            ? {
                create: {
                  businessName: input.organizationName,
                  sector: input.sector || "General Commerce",
                  contactName: input.name,
                  contactEmail: email,
                },
              }
            : undefined,
      },
    });

    await tx.otpVerification.create({
      data: {
        userId: user.id,
        email,
        codeHash: hashToken(otp),
        expiresAt,
      },
    });
  });

  const { delivered } = await sendTemplatedEmail(
    email,
    "Verify your Prudent Monitoring account",
    EmailTemplateNames.WELCOME_OTP,
    {
      name: input.name,
      otp,
      expiresInMinutes: OTP_EXPIRY_MINUTES,
    },
  );

  logger.info({ email, role: input.role, delivered }, "user_signup");

  return {
    email,
    requiresVerification: true,
    message: "Verification code sent to your email",
    ...(env.NODE_ENV !== "production" && !delivered ? { devOtp: otp } : {}),
  };
}

export async function verifySignupOtp(
  input: VerifyOtpInput,
): Promise<AuthenticatedUser> {
  const email = input.email.toLowerCase().trim();
  const record = await prisma.otpVerification.findFirst({
    where: {
      email,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!record || record.codeHash !== hashToken(input.otp)) {
    throw new BusinessRuleError("Invalid or expired verification code");
  }

  const user = await prisma.$transaction(async (tx) => {
    await tx.otpVerification.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    });

    return tx.user.update({
      where: { id: record.userId },
      data: { isEmailVerified: true },
      include: {
        investorProfile: { select: { id: true } },
        investeeProfile: { select: { id: true } },
      },
    });
  });

  await sendTemplatedEmail(
    user.email,
    "Welcome to Prudent Monitoring",
    EmailTemplateNames.WELCOME,
    {
      name: user.name,
      roleLabel: user.role === UserRole.INVESTOR ? "Investor" : "Investee",
    },
  );

  logger.info({ userId: user.id }, "otp_verified");
  return toAuthenticatedUserDto(user);
}

export async function resendSignupOtp(
  emailInput: string,
): Promise<SignupResponseDto> {
  const email = emailInput.toLowerCase().trim();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.isEmailVerified) {
    return {
      email,
      requiresVerification: true,
      message:
        "If your account is pending verification, a new code has been sent",
    };
  }

  const otp = generateSixDigitCode();
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

  await prisma.$transaction([
    prisma.otpVerification.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    }),
    prisma.otpVerification.create({
      data: {
        userId: user.id,
        email,
        codeHash: hashToken(otp),
        expiresAt,
      },
    }),
  ]);

  const { delivered } = await sendTemplatedEmail(
    email,
    "Your new Prudent Monitoring verification code",
    EmailTemplateNames.WELCOME_OTP,
    {
      name: user.name,
      otp,
      expiresInMinutes: OTP_EXPIRY_MINUTES,
    },
  );

  return {
    email,
    requiresVerification: true,
    message: "Verification code sent to your email",
    ...(env.NODE_ENV !== "production" && !delivered ? { devOtp: otp } : {}),
  };
}

export async function verifyUserCredentials(
  input: LoginInput,
): Promise<AuthenticatedUser> {
  const user = await prisma.user.findUnique({
    where: { email: input.email.toLowerCase().trim() },
    include: {
      investorProfile: { select: { id: true } },
      investeeProfile: { select: { id: true } },
    },
  });

  if (!user) {
    throw new UnauthorizedError("Invalid credentials");
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new UnauthorizedError("Invalid credentials");
  }

  if (!user.isEmailVerified) {
    throw new UnauthorizedError("Please verify your email before signing in");
  }

  logger.info({ userId: user.id, role: user.role }, "user_login");
  return toAuthenticatedUserDto(user);
}

export async function getUserById(userId: string): Promise<AuthenticatedUser> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      investorProfile: { select: { id: true, name: true, code: true } },
      investeeProfile: {
        select: {
          id: true,
          businessName: true,
          sector: true,
          contactName: true,
          contactEmail: true,
        },
      },
    },
  });

  if (!user) {
    throw new UnauthorizedError("User not found");
  }

  return toAuthenticatedUserDto(user);
}

export async function requestPasswordReset(
  input: ForgotPasswordInput,
): Promise<{ message: string; devResetToken?: string; devCode?: string }> {
  const email = input.email.toLowerCase().trim();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    return {
      message:
        "If an account exists for this email, reset instructions have been sent",
    };
  }

  const rawToken = crypto.randomBytes(32).toString("hex");
  const code = generateSixDigitCode();
  const expiresAt = new Date(
    Date.now() + PASSWORD_RESET_EXPIRY_MINUTES * 60 * 1000,
  );

  await prisma.$transaction([
    prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    }),
    prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(rawToken),
        codeHash: hashToken(code),
        expiresAt,
      },
    }),
  ]);

  const { frontendUrl } = getEmailAssetUrls();
  const resetUrl = `${frontendUrl}/reset-password?token=${rawToken}`;

  const { delivered } = await sendTemplatedEmail(
    email,
    "Reset your Prudent Monitoring password",
    EmailTemplateNames.PASSWORD_RESET,
    {
      name: user.name,
      resetUrl,
      code,
      expiresInMinutes: PASSWORD_RESET_EXPIRY_MINUTES,
    },
  );

  logger.info({ userId: user.id, delivered }, "password_reset_requested");

  return {
    message:
      "If an account exists for this email, reset instructions have been sent",
    ...(env.NODE_ENV !== "production" && !delivered
      ? { devResetToken: rawToken, devCode: code }
      : {}),
  };
}

export async function resetPassword(
  input: ResetPasswordInput,
): Promise<{ message: string }> {
  const now = new Date();
  let resetRecord = null;

  if (input.token) {
    resetRecord = await prisma.passwordResetToken.findFirst({
      where: {
        tokenHash: hashToken(input.token),
        usedAt: null,
        expiresAt: { gt: now },
      },
    });
  } else if (input.email && input.code) {
    const user = await prisma.user.findUnique({
      where: { email: input.email.toLowerCase().trim() },
    });
    if (user) {
      resetRecord = await prisma.passwordResetToken.findFirst({
        where: {
          userId: user.id,
          codeHash: hashToken(input.code),
          usedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: "desc" },
      });
    }
  }

  if (!resetRecord) {
    throw new BusinessRuleError("Invalid or expired password reset token");
  }

  const passwordHash = await bcrypt.hash(input.newPassword, 10);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: resetRecord.userId },
      data: { passwordHash, isEmailVerified: true },
    }),
    prisma.passwordResetToken.update({
      where: { id: resetRecord.id },
      data: { usedAt: now },
    }),
    prisma.refreshToken.updateMany({
      where: { userId: resetRecord.userId, revokedAt: null },
      data: { revokedAt: now },
    }),
  ]);

  logger.info({ userId: resetRecord.userId }, "password_reset_completed");
  return { message: "Password updated successfully. Please sign in." };
}

export async function updateUserProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<AuthenticatedUser> {
  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId },
      data: { name: input.name.trim() },
      include: {
        investorProfile: { select: { id: true } },
        investeeProfile: { select: { id: true } },
      },
    });

    if (user.investorProfile && input.organizationName) {
      await tx.investorProfile.update({
        where: { id: user.investorProfile.id },
        data: { name: input.organizationName.trim() },
      });
    }

    if (user.investeeProfile) {
      const investeeData: {
        businessName?: string;
        sector?: string;
        contactName?: string;
      } = {};
      if (input.organizationName) {
        investeeData.businessName = input.organizationName.trim();
      }
      if (input.sector) {
        investeeData.sector = input.sector.trim();
      }
      if (input.contactName) {
        investeeData.contactName = input.contactName.trim();
      }
      if (Object.keys(investeeData).length > 0) {
        await tx.investeeProfile.update({
          where: { id: user.investeeProfile.id },
          data: investeeData,
        });
      }
    }

    return tx.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        investorProfile: { select: { id: true, name: true, code: true } },
        investeeProfile: {
          select: {
            id: true,
            businessName: true,
            sector: true,
            contactName: true,
            contactEmail: true,
          },
        },
      },
    });
  });

  logger.info({ userId: updated.id }, "profile_updated");
  return toAuthenticatedUserDto(updated);
}

export async function changeUserPassword(
  userId: string,
  input: ChangePasswordInput,
): Promise<{ message: string }> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new UnauthorizedError("User not found");
  }

  const valid = await bcrypt.compare(input.currentPassword, user.passwordHash);
  if (!valid) {
    throw new BusinessRuleError("Current password is incorrect");
  }

  const passwordHash = await bcrypt.hash(input.newPassword, 10);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    }),
    prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  logger.info({ userId }, "password_changed");
  return { message: "Password changed successfully" };
}
