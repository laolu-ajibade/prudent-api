import { type PrismaClient, UserRole } from "@prisma/client";
import type { SeededAccounts } from "./seedUsers";

export async function seedTransactions(
  prisma: PrismaClient,
  accounts: SeededAccounts,
): Promise<void> {
  const now = new Date();
  const inSixtyDays = new Date(now.getTime() + 60 * 86400 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400 * 1000);

  const alphaTxn = await prisma.transaction.upsert({
    where: { reference: "TXN-2026-001" },
    update: {},
    create: {
      reference: "TXN-2026-001",
      investeeId: accounts.alphaId,
      investorId: accounts.investorAId,
      commodity: "Sesame",
      commercialActivity:
        "Sesame seed aggregation, cleaning, and export warehouse stocking",
      capitalDeployedNgn: 100000000,
      expectedProcurementMt: 100,
      verifiedProcurementMt: 80,
      procurementDeviationThresholdPct: 10,
      procurementUnitPriceNgn: 1000000,
      projectedSellingPriceNgn: 1280000,
      timelineStart: thirtyDaysAgo,
      timelineEnd: inSixtyDays,
      status: "AT_RISK",
      milestones: {
        create: [
          {
            title: "Warehouse Aggregation & Grading",
            description: "Procure and grade 100 metric tonnes of white sesame seed.",
            targetDate: new Date(now.getTime() + 15 * 86400 * 1000),
            status: "DELAYED",
          },
          {
            title: "Export Container Stuffing",
            description: "Complete SGS pre-shipment inspection and port dispatch.",
            targetDate: inSixtyDays,
            status: "PENDING",
          },
        ],
      },
      repayments: {
        create: {
          amountNgn: 20000000,
          paidAt: new Date(now.getTime() - 7 * 86400 * 1000),
          reference: "REP-2026-001",
          notes: "Initial partial principal settlement from first export batch",
          recordedById: accounts.adminId,
        },
      },
      reports: {
        create: {
          authorId: accounts.adminId,
          verifierId: accounts.adminId,
          title: "Field Verification Inspection #1 — Kano Aggregation Hub",
          observations:
            "Physical weighbridge audit confirmed 80 MT of cleaned sesame bagged and stored. Remaining 20 MT delayed due to regional transport bottleneck.",
          verifiedVolumeMt: 80,
          status: "VERIFIED_PUBLISHED",
          version: 1,
          publishedAt: new Date(now.getTime() - 2 * 86400 * 1000),
        },
      },
      riskAlerts: {
        create: {
          type: "PROCUREMENT_SHORTFALL",
          severity: "HIGH",
          title: "20% Procurement Shortfall Detected (Sesame)",
          message:
            "Verified procurement (80 MT) is 20.00% below expected volume (100 MT), exceeding the 10% deviation threshold.",
          status: "OPEN",
          triggeredBy: "SYSTEM_DEVIATION_CHECK",
        },
      },
      recommendations: {
        create: {
          authorId: accounts.adminId,
          targetAudience: "BOTH",
          title: "Secondary Aggregation Corridor & Weekly Weighbridge Audits",
          mitigationAction:
            "Reallocate 20 MT procurement quota to Jigawa secondary suppliers and schedule weekly physical stock counts until target is met.",
        },
      },
    },
  });

  const horizonTxn = await prisma.transaction.upsert({
    where: { reference: "TXN-2026-002" },
    update: {},
    create: {
      reference: "TXN-2026-002",
      investeeId: accounts.horizonId,
      investorId: accounts.investorAId,
      commodity: "Soybeans",
      commercialActivity:
        "Soybean grain procurement and domestic processor off-take",
      capitalDeployedNgn: 50000000,
      expectedProcurementMt: 110,
      verifiedProcurementMt: 108,
      procurementDeviationThresholdPct: 10,
      procurementUnitPriceNgn: 454545,
      projectedSellingPriceNgn: 560000,
      timelineStart: thirtyDaysAgo,
      timelineEnd: inSixtyDays,
      status: "ACTIVE",
      milestones: {
        create: [
          {
            title: "Farm-Gate Procurement",
            description: "Aggregate 110 MT non-GMO soybeans.",
            targetDate: new Date(now.getTime() + 10 * 86400 * 1000),
            status: "COMPLETED",
            completedAt: new Date(now.getTime() - 3 * 86400 * 1000),
          },
          {
            title: "Off-Taker Delivery & Settlement",
            description: "Deliver graded lots to processor and remit principal.",
            targetDate: inSixtyDays,
            status: "IN_PROGRESS",
          },
        ],
      },
      reports: {
        create: {
          authorId: accounts.adminId,
          verifierId: accounts.adminId,
          title: "Warehouse Intake Verification — Kaduna Depot",
          observations:
            "108 MT verified at intake. Moisture content within 11% tolerance.",
          verifiedVolumeMt: 108,
          status: "VERIFIED_PUBLISHED",
          version: 1,
          publishedAt: new Date(now.getTime() - 4 * 86400 * 1000),
        },
      },
    },
  });

  const meridianTxn = await prisma.transaction.upsert({
    where: { reference: "TXN-2026-003" },
    update: {},
    create: {
      reference: "TXN-2026-003",
      investeeId: accounts.meridianId,
      investorId: accounts.investorBId,
      commodity: "Lithium",
      commercialActivity:
        "Spodumene/lithium concentrate processing and export logistics",
      capitalDeployedNgn: 60000000,
      expectedProcurementMt: 12,
      verifiedProcurementMt: 12,
      procurementDeviationThresholdPct: 10,
      procurementUnitPriceNgn: 5000000,
      projectedSellingPriceNgn: 6450000,
      timelineStart: thirtyDaysAgo,
      timelineEnd: inSixtyDays,
      status: "ACTIVE",
      milestones: {
        create: [
          {
            title: "Ore Assay & Concentration",
            description: "Verify grade >= 5.5% Li2O across 12 MT batch.",
            targetDate: new Date(now.getTime() + 5 * 86400 * 1000),
            status: "COMPLETED",
            completedAt: new Date(now.getTime() - 5 * 86400 * 1000),
          },
        ],
      },
      repayments: {
        create: {
          amountNgn: 10000000,
          paidAt: new Date(now.getTime() - 5 * 86400 * 1000),
          reference: "REP-2026-002",
          notes: "First tranche principal repayment",
          recordedById: accounts.adminId,
        },
      },
      reports: {
        create: {
          authorId: accounts.adminId,
          verifierId: accounts.adminId,
          title: "Assay & Yard Inspection #1 — Nasarawa Processing Site",
          observations: "Full 12 MT batch assayed and sealed for export.",
          verifiedVolumeMt: 12,
          status: "VERIFIED_PUBLISHED",
          version: 1,
          publishedAt: new Date(now.getTime() - 5 * 86400 * 1000),
        },
      },
    },
  });

  const existingLogs = await prisma.auditLog.count();
  if (existingLogs === 0) {
    await prisma.auditLog.createMany({
      data: [
        {
          actorId: accounts.adminId,
          actorRole: UserRole.PRUDENT_ADMIN,
          action: "TRANSACTION_SEEDED",
          entityType: "Transaction",
          entityId: alphaTxn.id,
          metadata: { reference: alphaTxn.reference },
        },
        {
          actorId: accounts.adminId,
          actorRole: UserRole.PRUDENT_ADMIN,
          action: "TRANSACTION_SEEDED",
          entityType: "Transaction",
          entityId: horizonTxn.id,
          metadata: { reference: horizonTxn.reference },
        },
        {
          actorId: accounts.adminId,
          actorRole: UserRole.PRUDENT_ADMIN,
          action: "TRANSACTION_SEEDED",
          entityType: "Transaction",
          entityId: meridianTxn.id,
          metadata: { reference: meridianTxn.reference },
        },
      ],
    });
  }
}
