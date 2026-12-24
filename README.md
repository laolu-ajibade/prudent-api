# Prudent Monitoring API (`server/`)

Standalone **Fastify v5 + TypeScript + Prisma v7 + PostgreSQL** backend for Prudent Monitoring.

---

## Quick Start

```bash
cd server
cp .env.example .env       # Set DATABASE_URL, JWT_SECRET, R2, Resend, COMMODITY_PRICE_API_KEY
npm install
npx prisma generate
npx prisma migrate deploy  # Or: npx prisma migrate dev --name init
npm run db:seed            # Seeds 6 test accounts + 3 sample transactions
npm run dev                # Starts API at http://localhost:4000
```

---

## Architecture & Module Flow

Requests flow through a strict 5-layer boundary per module (`src/modules/<name>/`):
`routes` (`schema/*.schema.ts` via `fastify-type-provider-zod`) → `controller` (typed `TypedRequest`) → `services` (business logic & `prisma.$transaction`) → `dto` (serialized response).

- **`auth`**: Signup (`INVESTOR` / `INVESTEE`), 6-digit OTP email verification, Login, Refresh Token Rotation, Logout, Forgot/Reset Password.
- **`profiles`**: Investee creation & Investor listing (`PRUDENT_ADMIN`).
- **`transactions`**: Role-scoped transactions, dynamic exposure/deviation/margin math, milestones, and principal repayments.
- **`reports`**: Draft monitoring reports, `DRAFT → VERIFIED_PUBLISHED` verification (triggers auto-shortfall alerts + `AuditLog`), post-publish amendments (`ReportAmendment`), and RBAC-checked R2 evidence downloads.
- **`risks`**: Automated/manual `RiskAlert`s, mitigation `Recommendation`s, and `AuditLog`s.
- **`market`**: CommodityPriceAPI (`SOYBEAN-SPOT`, `LC`) + USD/NGN FX + labeled simulated `Sesame` feed + automated `PRICE_MOVEMENT` alerts.
- **`media`**: Cloudflare R2 `storageService` (presigned direct-to-R2 PUT + multipart fallback).

---

## Authentication & Security Summary

- **JWT + Refresh Token Rotation:** Login/Verify-OTP issues a short-lived JWT access token (`15m`) and an opaque SHA-256-hashed `RefreshToken` (`1d`) tied to a `familyId`. Refreshing rotates the token; reusing a revoked token invalidates the entire family.
- **Role & Tenant Isolation:** `authenticate` verifies the JWT and `requireRole` + service-layer filters scope `INVESTOR` queries to `investorProfileId` and `INVESTEE` queries to `investeeProfileId`. `DRAFT` reports are excluded for non-admin roles.

---

## Scripts

```bash
npm run format   # Biome lint + format
npm run check    # tsc --noEmit
npm run test     # Vitest integration/unit suite
npm run build    # Production build to dist/
```
