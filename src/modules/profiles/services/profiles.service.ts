import crypto from "node:crypto";
import { UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { APPNAME, EmailTemplateNames } from "../../../config/constants/email";
import { sendTemplatedEmail } from "../../../lib/email";
import { ConflictError } from "../../../lib/errors";
import { prisma } from "../../../lib/prisma";
import type {
  InvesteeProfileDto,
  InvestorProfileDto,
} from "../dto/profiles.dto";
import type { CreateInvesteeInput } from "../schema/profiles.schema";

export async function listInvestees(): Promise<InvesteeProfileDto[]> {
  const rows = await prisma.investeeProfile.findMany({
    orderBy: { createdAt: "desc" },
  });
  return rows.map((row) => ({
    id: row.id,
    businessName: row.businessName,
    sector: row.sector,
    contactName: row.contactName,
    contactEmail: row.contactEmail,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function listInvestors(): Promise<InvestorProfileDto[]> {
  return prisma.investorProfile.findMany({
    select: { id: true, name: true, code: true },
    orderBy: { code: "asc" },
  });
}

function generateTemporaryPassword(): string {
  return `${crypto.randomBytes(6).toString("base64url")}!A1`;
}

export async function createInvestee(
  input: CreateInvesteeInput,
  actorId: string,
): Promise<InvesteeProfileDto> {
  const email = input.contactEmail.toLowerCase().trim();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new ConflictError(
      "An account with this contact email already exists",
    );
  }

  const plainPassword = input.password ?? generateTemporaryPassword();
  const passwordHash = await bcrypt.hash(plainPassword, 10);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email,
        passwordHash,
        name: input.businessName,
        role: UserRole.INVESTEE,
        isEmailVerified: true,
        investeeProfile: {
          create: {
            businessName: input.businessName,
            sector: input.sector,
            contactName: input.contactName,
            contactEmail: email,
          },
        },
      },
      include: { investeeProfile: true },
    });

    if (!user.investeeProfile) {
      throw new Error("Failed to create investee profile");
    }

    await tx.auditLog.create({
      data: {
        actorId,
        actorRole: UserRole.PRUDENT_ADMIN,
        action: "INVESTEE_CREATED",
        entityType: "InvesteeProfile",
        entityId: user.investeeProfile.id,
        metadata: { businessName: input.businessName },
      },
    });

    return user.investeeProfile;
  });

  void sendTemplatedEmail(
    email,
    `Your ${APPNAME} Investee Account`,
    EmailTemplateNames.INVESTEE_INVITE,
    {
      contactName: input.contactName,
      businessName: input.businessName,
      email,
      temporaryPassword: plainPassword,
    },
  );

  return {
    id: created.id,
    businessName: created.businessName,
    sector: created.sector,
    contactName: created.contactName,
    contactEmail: created.contactEmail,
    createdAt: created.createdAt.toISOString(),
  };
}
