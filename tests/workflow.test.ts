import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { prisma } from "../src/lib/prisma";

interface LoginEnvelope {
  data: {
    token: string;
    user: { id: string; role: string; email: string };
  };
}

interface PortfolioEnvelope {
  data: {
    transactions: Array<{
      id: string;
      reference: string;
      commodity: string;
      outstandingPrincipalNgn: number;
      procurementDeviationPct: number;
    }>;
    metrics: {
      totalDeployedNgn: number;
      totalRepaidNgn: number;
      totalOutstandingExposureNgn: number;
    };
  };
}

describe("Prudent Monitoring API — Core Workflows & RBAC", () => {
  let app: FastifyInstance;
  let adminToken = "";
  let investorAToken = "";
  let investorBToken = "";
  let alphaInvesteeToken = "";

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();

    const login = async (email: string, password: string): Promise<string> => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: { email, password },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json<LoginEnvelope>();
      return body.data.token;
    };

    adminToken = await login("admin@prudentmonitoring.test", "PrudentAdmin!2026");
    investorAToken = await login("investor.a@arktest.com", "InvestorA!2026");
    investorBToken = await login("investor.b@arktest.com", "InvestorB!2026");
    alphaInvesteeToken = await login("ops@alphacommodities.test", "AlphaInvestee!2026");
  });

  let createdReportId = "";
  let createdAlertId = "";
  let horizonId = "";

  afterAll(async () => {
    if (createdAlertId) {
      await prisma.riskAlert.deleteMany({ where: { id: createdAlertId } });
    }
    if (createdReportId) {
      await prisma.monitoringReport.deleteMany({ where: { id: createdReportId } });
    }
    if (horizonId) {
      await prisma.transaction.update({
        where: { id: horizonId },
        data: { verifiedProcurementMt: 108, status: "ACTIVE" },
      });
    }
    await app.close();
    await prisma.$disconnect();
  });

  it("health endpoint verifies PostgreSQL connectivity", async () => {
    const res = await app.inject({ method: "GET", url: "/api/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.database).toBe("connected");
  });

  it("enforces dynamic initial exposures and strict investor data isolation", async () => {
    const resA = await app.inject({
      method: "GET",
      url: "/api/v1/transactions",
      headers: { authorization: `Bearer ${investorAToken}` },
    });
    expect(resA.statusCode).toBe(200);
    const bodyA = resA.json<PortfolioEnvelope>();
    expect(bodyA.data.transactions.length).toBe(2);
    expect(bodyA.data.metrics.totalOutstandingExposureNgn).toBe(130000000);

    const resB = await app.inject({
      method: "GET",
      url: "/api/v1/transactions",
      headers: { authorization: `Bearer ${investorBToken}` },
    });
    expect(resB.statusCode).toBe(200);
    const bodyB = resB.json<PortfolioEnvelope>();
    expect(bodyB.data.transactions.length).toBe(1);
    expect(bodyB.data.metrics.totalOutstandingExposureNgn).toBe(50000000);

    const meridianId = bodyB.data.transactions[0].id;
    const crossAccess = await app.inject({
      method: "GET",
      url: `/api/v1/transactions/${meridianId}`,
      headers: { authorization: `Bearer ${investorAToken}` },
    });
    expect(crossAccess.statusCode).toBe(403);
  });

  it("blocks investees from creating or publishing monitoring reports", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/reports",
      headers: { authorization: `Bearer ${alphaInvesteeToken}` },
      payload: {
        transactionId: "any",
        title: "Unauthorized",
        observations: "Should fail",
        verifiedVolumeMt: 100,
      },
    });
    expect(res.statusCode).toBe(403);
  });

  it("hides DRAFT reports from investors until VERIFIED_PUBLISHED and triggers shortfall alert", async () => {
    const listRes = await app.inject({
      method: "GET",
      url: "/api/v1/transactions",
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const horizon = listRes
      .json<PortfolioEnvelope>()
      .data.transactions.find((t) => t.reference === "TXN-2026-002");
    expect(horizon).toBeDefined();

    const draftRes = await app.inject({
      method: "POST",
      url: "/api/v1/reports",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        transactionId: horizon!.id,
        title: "Draft Audit — Horizon",
        observations: "Unverified draft observation",
        verifiedVolumeMt: 75,
      },
    });
    expect(draftRes.statusCode).toBe(201);
    const draftId = draftRes.json<{ data: { id: string } }>().data.id;
    createdReportId = draftId;
    horizonId = horizon!.id;

    const beforePublish = await app.inject({
      method: "GET",
      url: `/api/v1/transactions/${horizon!.id}`,
      headers: { authorization: `Bearer ${investorAToken}` },
    });
    const beforeReports = beforePublish.json<{
      data: { reports: Array<{ id: string }>; verifiedProcurementMt: number };
    }>().data;
    expect(beforeReports.reports.some((r) => r.id === draftId)).toBe(false);
    expect(beforeReports.verifiedProcurementMt).toBe(108);

    const publishRes = await app.inject({
      method: "POST",
      url: `/api/v1/reports/${draftId}/publish`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(publishRes.statusCode).toBe(200);
    createdAlertId = publishRes.json<{ data: { generatedAlertId: string } }>().data.generatedAlertId;
    expect(createdAlertId).toBeTruthy();

    const afterPublish = await app.inject({
      method: "GET",
      url: `/api/v1/transactions/${horizon!.id}`,
      headers: { authorization: `Bearer ${investorAToken}` },
    });
    const afterData = afterPublish.json<{
      data: { reports: Array<{ id: string }>; verifiedProcurementMt: number };
    }>().data;
    expect(afterData.reports.some((r) => r.id === draftId)).toBe(true);
    expect(afterData.verifiedProcurementMt).toBe(75);
  });

  it("returns commodity market quotes with fallback and timestamps", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/market-prices",
      headers: { authorization: `Bearer ${investorAToken}` },
    });
    expect(res.statusCode).toBe(200);
    const quotes = res.json<{ data: { quotes: Array<{ commodity: string; priceNgn: number }> } }>()
      .data.quotes;
    expect(quotes.length).toBeGreaterThanOrEqual(3);
    expect(quotes.every((q) => q.priceNgn > 0)).toBe(true);
  });

  it("supports signup -> OTP verification -> refresh token rotation -> reuse revocation -> password reset", async () => {
    const testEmail = `e2e.auth.${Date.now()}@arktest.com`;
    const signupRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      payload: {
        name: "E2E Auth Tester",
        email: testEmail,
        password: "Password!2026",
        role: "INVESTOR",
        organizationName: "E2E Capital",
      },
    });
    expect(signupRes.statusCode).toBe(201);
    const devOtp = signupRes.json<{ data: { devOtp?: string } }>().data.devOtp;
    expect(devOtp).toBeTruthy();

    const verifyRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/verify-otp",
      payload: { email: testEmail, otp: devOtp },
    });
    expect(verifyRes.statusCode).toBe(200);
    const firstRefresh = verifyRes.json<{ data: { refreshToken: string } }>().data.refreshToken;
    expect(firstRefresh).toBeTruthy();

    const rotateRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      payload: { refreshToken: firstRefresh },
    });
    expect(rotateRes.statusCode).toBe(200);
    const secondRefresh = rotateRes.json<{ data: { refreshToken: string } }>().data.refreshToken;
    expect(secondRefresh).toBeTruthy();
    expect(secondRefresh).not.toBe(firstRefresh);

    const reuseRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      payload: { refreshToken: firstRefresh },
    });
    expect(reuseRes.statusCode).toBe(401);

    const familyRevokedRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      payload: { refreshToken: secondRefresh },
    });
    expect(familyRevokedRes.statusCode).toBe(401);

    const forgotRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/forgot-password",
      payload: { email: testEmail },
    });
    expect(forgotRes.statusCode).toBe(200);
    const devResetToken = forgotRes.json<{ data: { devResetToken?: string } }>().data.devResetToken;
    expect(devResetToken).toBeTruthy();

    const resetRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/reset-password",
      payload: { token: devResetToken, newPassword: "NewPassword!2026" },
    });
    expect(resetRes.statusCode).toBe(200);

    const loginRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: testEmail, password: "NewPassword!2026" },
    });
    expect(loginRes.statusCode).toBe(200);

    const createdUser = await prisma.user.findUnique({ where: { email: testEmail } });
    if (createdUser) {
      await prisma.investorProfile.deleteMany({ where: { userId: createdUser.id } });
      await prisma.user.delete({ where: { id: createdUser.id } });
    }
  });

  it("recalculates exposure on repayment, blocks overpayment, and tracks report amendments", async () => {
    const listRes = await app.inject({
      method: "GET",
      url: "/api/v1/transactions",
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const meridian = listRes
      .json<PortfolioEnvelope>()
      .data.transactions.find((t) => t.reference === "TXN-2026-003");
    expect(meridian).toBeDefined();

    const overpayRes = await app.inject({
      method: "POST",
      url: `/api/v1/transactions/${meridian!.id}/repayments`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        amountNgn: 999999999,
        paidAt: new Date().toISOString(),
        reference: `REP-OVER-${Date.now()}`,
      },
    });
    expect(overpayRes.statusCode).toBe(400);

    const repayRef = `REP-CI-${Date.now()}`;
    const repayRes = await app.inject({
      method: "POST",
      url: `/api/v1/transactions/${meridian!.id}/repayments`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        amountNgn: 5000000,
        paidAt: new Date().toISOString(),
        reference: repayRef,
      },
    });
    expect(repayRes.statusCode).toBe(201);
    expect(repayRes.json<{ data: { outstandingPrincipalNgn: number } }>().data.outstandingPrincipalNgn).toBe(
      45000000,
    );

    const detailRes = await app.inject({
      method: "GET",
      url: `/api/v1/transactions/${meridian!.id}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const report = detailRes
      .json<{
        data: { reports: Array<{ id: string; status: string; version: number }> };
      }>()
      .data.reports.find((r) => r.status === "VERIFIED_PUBLISHED");
    expect(report).toBeDefined();

    const amendRes = await app.inject({
      method: "POST",
      url: `/api/v1/reports/${report.id}/amend`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        summaryOfChanges: "CI verification amendment",
      },
    });
    expect(amendRes.statusCode).toBe(200);
    expect(amendRes.json<{ data: { version: number } }>().data.version).toBe(
      report.version + 1,
    );

    await prisma.repayment.deleteMany({ where: { reference: repayRef } });
    await prisma.reportAmendment.deleteMany({
      where: { reportId: report.id, summaryOfChanges: "CI verification amendment" },
    });
    await prisma.monitoringReport.update({
      where: { id: report.id },
      data: { version: report.version },
    });
  });

  it("supports register pagination and Excel .xlsx export with search filtering", async () => {
    const pageRes = await app.inject({
      method: "GET",
      url: "/api/v1/transactions?page=1&limit=1",
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(pageRes.statusCode).toBe(200);
    const pageBody = pageRes.json<{
      data: {
        transactions: Array<{ id: string }>;
        totalCount: number;
        hasMore: boolean;
      };
    }>();
    expect(pageBody.data.transactions.length).toBe(1);
    expect(pageBody.data.totalCount).toBeGreaterThanOrEqual(3);
    expect(pageBody.data.hasMore).toBe(true);

    const exportRes = await app.inject({
      method: "GET",
      url: "/api/v1/transactions/export?search=Sesame",
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(exportRes.statusCode).toBe(200);
    expect(exportRes.headers["content-type"]).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(exportRes.rawPayload.byteLength).toBeGreaterThan(100);
  });

  it("supports auth/me, profiles CRUD with auto-generated investee password, and audit-log endpoints", async () => {
    const meRes = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json<{ data: { role: string } }>().data.role).toBe(
      "PRUDENT_ADMIN",
    );

    const [investeesRes, investorsRes, alertsRes] = await Promise.all([
      app.inject({
        method: "GET",
        url: "/api/v1/profiles/investees",
        headers: { authorization: `Bearer ${adminToken}` },
      }),
      app.inject({
        method: "GET",
        url: "/api/v1/profiles/investors",
        headers: { authorization: `Bearer ${adminToken}` },
      }),
      app.inject({
        method: "GET",
        url: "/api/v1/risks/alerts",
        headers: { authorization: `Bearer ${adminToken}` },
      }),
    ]);
    expect(investeesRes.statusCode).toBe(200);
    expect(investorsRes.statusCode).toBe(200);
    expect(alertsRes.statusCode).toBe(200);

    const forbiddenAuditRes = await app.inject({
      method: "GET",
      url: "/api/v1/risks/audit-logs/page",
      headers: { authorization: `Bearer ${investorAToken}` },
    });
    expect(forbiddenAuditRes.statusCode).toBe(403);

    const [auditListRes, auditPageRes, auditExportRes] = await Promise.all([
      app.inject({
        method: "GET",
        url: "/api/v1/risks/audit-logs",
        headers: { authorization: `Bearer ${adminToken}` },
      }),
      app.inject({
        method: "GET",
        url: "/api/v1/risks/audit-logs/page?page=1&limit=10",
        headers: { authorization: `Bearer ${adminToken}` },
      }),
      app.inject({
        method: "GET",
        url: "/api/v1/risks/audit-logs/export",
        headers: { authorization: `Bearer ${adminToken}` },
      }),
    ]);
    expect(auditListRes.statusCode).toBe(200);
    expect(auditPageRes.statusCode).toBe(200);
    expect(
      auditPageRes.json<{ data: { totalCount: number } }>().data.totalCount,
    ).toBeGreaterThan(0);
    expect(auditExportRes.statusCode).toBe(200);
    expect(auditExportRes.headers["content-type"]).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(auditExportRes.rawPayload.byteLength).toBeGreaterThan(100);

    const tempEmail = `qa-investee-${Date.now()}@prudentmonitoring.test`;
    const createInvesteeRes = await app.inject({
      method: "POST",
      url: "/api/v1/profiles/investees",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        businessName: "QA Temp Agro Ltd",
        sector: "Agriculture",
        contactName: "QA Contact",
        contactEmail: tempEmail,
      },
    });
    expect(createInvesteeRes.statusCode).toBe(201);
    const createdProfileId =
      createInvesteeRes.json<{ data: { id: string } }>().data.id;

    const createdUser = await prisma.user.findUnique({
      where: { email: tempEmail },
    });
    expect(createdUser).not.toBeNull();
    expect(createdUser?.isEmailVerified).toBe(true);

    await prisma.auditLog.deleteMany({
      where: { entityId: createdProfileId },
    });
    await prisma.investeeProfile.deleteMany({
      where: { id: createdProfileId },
    });
    await prisma.user.deleteMany({
      where: { email: tempEmail },
    });

    const investorEmail = `qa-investor-${Date.now()}@prudentmonitoring.test`;
    const investorCode = `INV-${Date.now().toString().slice(-4)}`;
    const createInvestorRes = await app.inject({
      method: "POST",
      url: "/api/v1/profiles/investors",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        name: "QA Temp Capital",
        contactEmail: investorEmail,
        code: investorCode,
      },
    });
    expect(createInvestorRes.statusCode).toBe(201);
    const createdInvestorId =
      createInvestorRes.json<{ data: { id: string; code: string } }>().data.id;
    expect(
      createInvestorRes.json<{ data: { code: string } }>().data.code,
    ).toBe(investorCode);

    await prisma.auditLog.deleteMany({
      where: { entityId: createdInvestorId },
    });
    await prisma.investorProfile.deleteMany({
      where: { id: createdInvestorId },
    });
    await prisma.user.deleteMany({
      where: { email: investorEmail },
    });

    const txnListRes = await app.inject({
      method: "GET",
      url: "/api/v1/transactions",
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const meridianTxn = txnListRes
      .json<{
        data: { transactions: Array<{ id: string; reference: string }> };
      }>()
      .data.transactions.find((t) => t.reference === "TXN-2026-003");
    expect(meridianTxn).toBeDefined();

    const draftWithEvidenceRes = await app.inject({
      method: "POST",
      url: "/api/v1/reports",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        transactionId: meridianTxn!.id,
        title: "QA Draft With Evidence",
        observations: "Initial weighbridge check",
        verifiedVolumeMt: 10,
        evidenceFiles: [
          {
            fileName: "slip.pdf",
            mimeType: "application/pdf",
            sizeBytes: 1024,
            r2Key: "test/slip.pdf",
            publicUrl: "https://example.com/test/slip.pdf",
            category: "INSPECTION_REPORT",
          },
        ],
      },
    });
    expect(draftWithEvidenceRes.statusCode).toBe(201);
    const draftId =
      draftWithEvidenceRes.json<{ data: { id: string } }>().data.id;

    const patchDraftRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/reports/${draftId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        title: "QA Draft Updated",
        evidenceFiles: [
          {
            fileName: "photo.jpg",
            mimeType: "image/jpeg",
            sizeBytes: 2048,
            r2Key: "test/photo.jpg",
            publicUrl: "https://example.com/test/photo.jpg",
            category: "INSPECTION_REPORT",
          },
        ],
      },
    });
    expect(patchDraftRes.statusCode).toBe(200);

    const deleteDraftRes = await app.inject({
      method: "DELETE",
      url: `/api/v1/reports/${draftId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(deleteDraftRes.statusCode).toBe(200);
  });
});
