import { type PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

export interface SeededAccounts {
  adminId: string;
  investorAId: string;
  investorBId: string;
  alphaId: string;
  horizonId: string;
  meridianId: string;
}

export async function seedUsers(prisma: PrismaClient): Promise<SeededAccounts> {
  const hash = async (pw: string) => bcrypt.hash(pw, 10);

  const admin = await prisma.user.upsert({
    where: { email: "admin@prudentmonitoring.test" },
    update: { isEmailVerified: true },
    create: {
      email: "admin@prudentmonitoring.test",
      passwordHash: await hash("PrudentAdmin!2026"),
      name: "Prudent Admin",
      role: UserRole.PRUDENT_ADMIN,
      isEmailVerified: true,
    },
  });

  const investorA = await prisma.user.upsert({
    where: { email: "investor.a@arktest.com" },
    update: { isEmailVerified: true },
    create: {
      email: "investor.a@arktest.com",
      passwordHash: await hash("InvestorA!2026"),
      name: "Zenith Agro Capital (Investor A)",
      role: UserRole.INVESTOR,
      isEmailVerified: true,
      investorProfile: {
        create: {
          name: "Zenith Agro Capital (Investor A)",
          code: "INV-A",
        },
      },
    },
    include: { investorProfile: true },
  });

  const investorB = await prisma.user.upsert({
    where: { email: "investor.b@arktest.com" },
    update: { isEmailVerified: true },
    create: {
      email: "investor.b@arktest.com",
      passwordHash: await hash("InvestorB!2026"),
      name: "Horizon Mineral Partners (Investor B)",
      role: UserRole.INVESTOR,
      isEmailVerified: true,
      investorProfile: {
        create: {
          name: "Horizon Mineral Partners (Investor B)",
          code: "INV-B",
        },
      },
    },
    include: { investorProfile: true },
  });

  const alpha = await prisma.user.upsert({
    where: { email: "ops@alphacommodities.test" },
    update: { isEmailVerified: true },
    create: {
      email: "ops@alphacommodities.test",
      passwordHash: await hash("AlphaInvestee!2026"),
      name: "Alpha Commodities Ltd",
      role: UserRole.INVESTEE,
      isEmailVerified: true,
      investeeProfile: {
        create: {
          businessName: "Alpha Commodities Ltd",
          sector: "Agriculture",
          contactName: "Tunde Adeyemi",
          contactEmail: "ops@alphacommodities.test",
        },
      },
    },
    include: { investeeProfile: true },
  });

  const horizon = await prisma.user.upsert({
    where: { email: "ops@horizontrading.test" },
    update: { isEmailVerified: true },
    create: {
      email: "ops@horizontrading.test",
      passwordHash: await hash("HorizonInvestee!2026"),
      name: "Horizon Trading Ltd",
      role: UserRole.INVESTEE,
      isEmailVerified: true,
      investeeProfile: {
        create: {
          businessName: "Horizon Trading Ltd",
          sector: "Commodities Trading",
          contactName: "Chidi Okafor",
          contactEmail: "ops@horizontrading.test",
        },
      },
    },
    include: { investeeProfile: true },
  });

  const meridian = await prisma.user.upsert({
    where: { email: "ops@meridianminerals.test" },
    update: { isEmailVerified: true },
    create: {
      email: "ops@meridianminerals.test",
      passwordHash: await hash("MeridianInvestee!2026"),
      name: "Meridian Minerals Ltd",
      role: UserRole.INVESTEE,
      isEmailVerified: true,
      investeeProfile: {
        create: {
          businessName: "Meridian Minerals Ltd",
          sector: "Mining",
          contactName: "Amina Bello",
          contactEmail: "ops@meridianminerals.test",
        },
      },
    },
    include: { investeeProfile: true },
  });

  return {
    adminId: admin.id,
    investorAId: investorA.investorProfile!.id,
    investorBId: investorB.investorProfile!.id,
    alphaId: alpha.investeeProfile!.id,
    horizonId: horizon.investeeProfile!.id,
    meridianId: meridian.investeeProfile!.id,
  };
}
