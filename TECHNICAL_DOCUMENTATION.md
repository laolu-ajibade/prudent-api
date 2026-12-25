# Prudent Monitoring — Technical Documentation

## Live Deployment URLs
- **Frontend (`client/` — Vercel):** https://prudent-web.vercel.app/
- **Backend (`server/` — Render):** https://prudent-api.onrender.com
- **Health Check:** https://prudent-api.onrender.com/api/health

---

## 1. Technology Stack & Architectural Decisions
- **Frontend (`client/` — `prudent-web`):** Standalone Next.js 15 (App Router), React 19, TypeScript (Strict), TanStack React Query (`@tanstack/react-query`), Tailwind CSS v4 (`@theme` semantic tokens), Lucide React, Biome, Vitest. Deployed on **Vercel**.
- **Backend (`server/` — `prudent-api`):** Standalone Fastify v5, TypeScript (Strict), Prisma v7 (`@prisma/adapter-pg` + `pg` Pool), PostgreSQL (Supabase), Zod, `@fastify/jwt` (with rotating refresh tokens & reuse detection), `@aws-sdk/client-s3` (Cloudflare R2), Resend + Pug email templates, ExcelJS, Biome, Vitest. Deployed on **Render**.
- **Decoupled Deployment:** `client/` and `server/` are 100% standalone, independently deployed projects with zero shared runtime packages or monorepo symlinks.

### Backend Architecture: Modular Monolith (Feature-Sliced 5-Layer Clean Architecture)
The server is organized as a **Feature-Sliced Modular Monolith** split into independent domain modules (`auth`, `profiles`, `transactions`, `reports`, `risks`, `market`, `media`), where every module enforces a strict 5-layer boundary:
`routes` (auth/RBAC) → `schema` (Zod gateway validation) → `controller` (thin HTTP adapter) → `services` (business logic & `prisma.$transaction`) → `dto` (explicit response serialization).

**Why We Chose This Architecture:**
- **ACID Transactions Without Microservice Overhead:** Core workflows (e.g., publishing a monitoring report + updating `verifiedProcurementMt` + generating a `RiskAlert` + logging an `AuditLog`) must succeed or roll back atomically in PostgreSQL. A modular monolith gives us strong domain boundaries without distributed-transaction complexity or network hops.
- **Fast Execution & Clear Ownership:** Every feature lives in one predictable folder, keeping development speed high within the assessment window while remaining easy to audit and extend.

**Key Pros:**
- **Financial & Data Integrity:** Multi-step mutations run inside `prisma.$transaction` with zero risk of partial updates.
- **Security by Layer:** Authentication and RBAC (`requireRole`) are enforced at the route layer, while `INVESTOR`/`INVESTEE` ownership and `VERIFIED_PUBLISHED` filters are enforced in services and DTOs.
- **Maintainability & Future Extraction:** Any module (such as `market` or `media`) can later be extracted into a standalone microservice with minimal refactoring because modules communicate through clean service/DTO contracts.

---

## 2. Important Dependencies & Tools Used (and Why)

### Frontend (`client/`)
| Package / Tool | Purpose & Why Chosen |
| :--- | :--- |
| `next` (`^15.2.3`) + `react` (`^19.0.0`) | App Router provides file-based portal routing (`/prudent`, `/investor`, `/investee`), built-in Metadata/SEO APIs (`sitemap.ts`, `robots.ts`, `manifest.ts`), and `next/image` optimization without extra routing or bundler setup. |
| `@tanstack/react-query` (`^5.x`) | Manages all server state (portfolio transactions, transaction details, and market benchmarks) with automatic caching, request deduplication, window-focus revalidation, and `invalidateQueries()` after mutations. |
| `tailwindcss` (`^4.0.14`) + `@tailwindcss/postcss` | Utility-first styling with CSS `@theme` design tokens in `globals.css`, keeping bundle size minimal and enforcing consistent colors/spacing across all portals. |
| `lucide-react` (`^0.475.0`) | Lightweight tree-shakeable icon set for portal KPIs, alerts, status indicators, and navigation controls. |
| `zod` (`^3.24.2`) | Client-side schema validation matching backend contracts before API submission. |
| `@biomejs/biome` (`^1.9.4`) | Single fast tool replacing ESLint + Prettier for formatting and linting with zero config sprawl. |
| `vitest` (`^3.0.8`) | Fast Vite-native unit test runner for utility and logger tests. |
| `husky` + `@commitlint/cli` | Enforces type-checking, linting, formatting, and conventional commit messages at commit time. |

### Backend (`server/`)
| Package / Tool | Purpose & Why Chosen |
| :--- | :--- |
| `fastify` (`^5.2.1`) + `fastify-type-provider-zod` | High-throughput HTTP framework with native schema-driven validation and clean plugin encapsulation (`cors`, `helmet`, `rate-limit`). |
| `prisma` / `@prisma/client` / `@prisma/adapter-pg` (`^7.10.1`) + `pg` | Type-safe PostgreSQL ORM with multi-file schema organization (`server/prisma/schema/*.prisma`), versioned migrations, `$transaction` atomicity, and `pg` connection pooling compatible with Supabase PgBouncer. |
| `@fastify/jwt` (`^9.0.4`) + `bcryptjs` (`^3.0.2`) | Stateless 15-minute access JWTs paired with bcrypt password hashing and database-backed rotating refresh tokens. |
| `@fastify/cors`, `@fastify/helmet`, `@fastify/rate-limit`, `@fastify/multipart` | Hardens HTTP headers, restricts origins to the deployed frontend, rate-limits auth/upload endpoints, and supports multipart fallback uploads. |
| `zod` (`^3.24.2`) | Runtime validation of env vars (`src/config/env.ts`), params, queries, and request bodies—rejecting `blob:` URLs and negative financial amounts at the API gateway. |
| `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` | S3-compatible client for Cloudflare R2 private evidence storage, issuing short-lived presigned `PUT` (upload) and RBAC-gated `GET` (download) URLs. |
| `resend` + `pug` | Transactional email delivery for 6-digit signup OTP verification and password-reset codes using maintainable Pug HTML templates. |
| `exceljs` (`^4.4.0`) | Generates `.xlsx` transaction register and audit-trail exports for Prudent Admin and Investors. |
| `pino` + `pino-pretty` | Structured single-line JSON logging with zero-overhead production serialization. |
| `vitest` (`^3.0.8`) | Runs end-to-end Fastify `app.inject()` integration tests against PostgreSQL (RBAC, IDOR, draft isolation, repayments, amendments, and `.xlsx` export). |

---

## 3. Frontend State Management (How & Why)

### How State Flows End-to-End
1. **Session & Auth Persistence (`client/src/services/api/client.ts`):**
   - On login or OTP verification, `saveAuthSession` stores `prudent_auth_token` (15m access JWT), `prudent_refresh_token` (opaque rotating token), and `prudent_auth_user` in `localStorage`.
   - Every API call goes through `apiRequest<T>()` in `client/src/services/api/client.ts`, which attaches `Authorization: Bearer <token>`.
   - If an endpoint returns `401`, `refreshAccessTokenSingleFlight()` deduplicates concurrent refresh requests using a shared `activeRefreshPromise`, calls `POST /api/v1/auth/refresh`, rotates both tokens in `localStorage`, and transparently retries the failed request once.
2. **Portal Server-State Orchestration (`client/src/components/shared/query-provider.tsx` & `client/src/hooks/usePortalSession.ts`):**
   - `QueryProvider` wraps the Next.js root layout with a session-scoped `QueryClient` (`staleTime: 60s`, `retry: 1`, `refetchOnWindowFocus: false` to prevent redundant tab-switch refetches).
   - Each portal page (`/prudent`, `/investor`, `/investee`) mounts `usePortalSession(expectedRole)`.
   - On mount, it verifies the stored user's role against `expectedRole` (redirecting mismatched roles to their own `ROLE_ROUTES[user.role]` or unauthenticated users to `/login`), then enables three React Query hooks:
     - `portfolioQuery` (`[QUERY_KEYS.PORTFOLIO, expectedRole, user.id]`) → `prudentService.getTransactions()`
     - `detailQuery` (`[QUERY_KEYS.TRANSACTION_DETAIL, expectedRole, selectedId]`) → `prudentService.getTransactionDetail(selectedId)`
     - `marketQuery` (`[QUERY_KEYS.MARKET_PRICES]`, `staleTime: 5m`) + `refreshMarketMutation` → `prudentService.getMarketPrices()`
   - On `/prudent`, `auditLogs` is cached via `useQuery` (`ADMIN_AUDIT_LOGS`, `staleTime: 30s`), and `investees` (`ADMIN_INVESTEES`) / `investors` (`ADMIN_INVESTORS`) are lazy-loaded (`enabled: Boolean(user && isModalOpen)`, `staleTime: 5m`) only when **New Transaction** is opened.
   - After any mutation (creating transactions, publishing/amending reports, adding milestones, recording repayments), `handleRefreshAll()` calls `queryClient.invalidateQueries()` on `PORTFOLIO` and `TRANSACTION_DETAIL` so KPIs, exposures, and alerts always reflect **server-calculated PostgreSQL totals**.
   - On logout or session expiry, `queryClient.clear()` wipes all cached role-scoped queries so a subsequent login never sees stale state.
3. **Global Error Handling & Pop-Up Notifications (`client/src/components/shared/toast-provider.tsx` & `server/src/plugins/errorHandler.ts`):**
   - `ToastProvider` wraps the root layout, exposing `useToast()` (`showToast`, `showError`) and global `window` (`unhandledrejection`, `error`) + React Query (`QueryCache`, `MutationCache`) error listeners so all API and runtime errors surface as deduplicated pop-up notifications with zero inline form error boxes.
   - `toUserFriendlyError()` (`client/src/utils/error.ts`) and `registerErrorHandler()` (`server/src/plugins/errorHandler.ts`) sanitize Prisma, Zod, and transient DB/network errors into clear user-facing messages.
   - Ephemeral UI state (modal open/close, search/filter inputs, accordion toggles, staged draft uploads) stays local to the relevant component or hook with React `useState` / `useCallback`.

### Why TanStack React Query Instead of Redux or Zustand
- **Purpose-Built for Server State:** Portal data (transactions, reports, alerts, market quotes) lives in PostgreSQL, not in client-only state. React Query handles caching, deduplication, background revalidation, and mutation invalidation out of the box—whereas Redux or Zustand would require hand-rolling loading/error/cache logic.
- **Financial Accuracy Over Optimistic UI:** Invalidating queries after mutations guarantees exposure, repayments, and shortfall alerts never drift from backend calculations.
- **Multi-Page Scaling:** Shared `QueryClient` caching means navigating between `/prudent`, `/prudent/transactions`, `/prudent/transactions/[id]`, and `/prudent/audit-trail` stays fast as the platform grows.

---

## 4. External Data Sources & Integrations
- **CommodityPriceAPI (`/v2/rates/latest`):** Retrieves live spot prices for **Soybeans** (`SOYBEAN-SPOT`) and **Lithium** (`LC`) with a 5s timeout and 15-minute PostgreSQL cache (`CommodityPriceCache`).
- **Stale-While-Revalidate Caching (`market.service.ts`):** When cached quotes exist (`cached.length >= 3`) and `forceRefresh === false`, `getMarketPrices()` returns cached quotes immediately and runs a single-flight `syncMarketCache()` in the background if the cache is older than 15 minutes—preventing external API latency from blocking dashboard loads.
- **USD/NGN FX Rate (`open.er-api.com`):** Converts USD-denominated commodity benchmarks into ₦ (NGN) equivalents with cached fallback (`DEFAULT_FX_NGN_PER_USD`).
- **Simulated Regional Reference Feed:** Used for **Sesame** (not available on CommodityPriceAPI's supported symbol catalog) and as an automatic fallback when `COMMODITY_PRICE_API_KEY` is absent or rate-limited; clearly labeled as `SIMULATED` in the API and UI.
- **Cloudflare R2 & Resend:** Private object storage for monitoring evidence (presigned `PUT` + Fastify multipart fallback + RBAC-checked presigned `GET` downloads) and transactional emails for signup OTP and password reset.

---

## 5. AI Tools Used & How They Contributed
- **Tools Used:** Antigravity (Gemini)
- **AI Governance & Design Ground Truth (`AGENTS.md` & `DESIGN.md`):**
  - **Engineering Guardrails (`AGENTS.md` at root, `client/`, and `server/`):** Constrained every AI-assisted edit to enforce strict TypeScript (zero `any`), standalone `client/` and `server/` boundaries, 5-layer Fastify module isolation, centralized `src/types/` definitions, no magic strings, Cloudflare R2-only media persistence, single-line Pino logging, and mandatory post-change verification (`biome`, `tsc --noEmit`, `vitest`).
  - **Product Design System (`client/DESIGN.md`):** Governed all UI generation using Tailwind v4 `@theme` semantic tokens, `Plus Jakarta Sans` + `JetBrains Mono` typography, `tabular-nums` financial formatting, accessible status indicators, and strict restraint against decorative AI UI clichés.
- **Contribution:** Accelerated multi-file Prisma v7 schema design, modular 5-layer Fastify boilerplate, strict TypeScript DTOs, Vitest RBAC/workflow test authoring, Tailwind v4 UI components, and QA verification while keeping human engineering oversight on security boundaries, financial calculations, and deployment setup.

---

## 6. Actual Working Hours Spent
- **Total Time:** `12 hours`

---

## 7. Key Technical Decisions & Trade-Offs
- **Draft vs. Published Isolation at the Query Layer:** `INVESTOR` and `INVESTEE` queries filter `MonitoringReport` strictly to `VERIFIED_PUBLISHED`, ensuring unverified drafts never leak or affect portfolio metrics.
- **Rotating Refresh Tokens with Reuse Detection:** Short-lived 15m JWT access tokens paired with opaque SHA-256-hashed refresh tokens (`RefreshToken.familyId`) revoke the entire token family if reuse is detected.
- **Backend-Proxied Fallback for R2:** Direct-to-R2 presigned `PUT`s automatically fall back to `POST /api/v1/media/upload` if browser CORS is blocked, preventing upload failures during evaluation.
- **Consolidated `transactions` & `risks` Modules:** Grouped milestones/repayments under `transactions` and alerts/recommendations/audit logs under `risks` to keep the codebase lean without sacrificing clean separation.

---

## 8. Known Limitations & Incomplete Features
- **Investors & Investees Directory Views:** Prudent Admin can onboard new Investors and Investees via **New Profile** and assign them in **New Transaction**, but there is no dedicated directory screen (`/prudent/investors` or `/prudent/investees`) to browse, search, edit, or deactivate all existing profiles.
- **Sesame Pricing:** Uses a clearly labeled `SIMULATED` regional feed (`Simulated Regional Reference Feed`) because CommodityPriceAPI does not list a sesame symbol.
- **Historical Price Series:** Market Intelligence currently charts prevailing commodity snapshots rather than multi-month historical time-series data.
- **Custom Domain Email Delivery:** Production email delivery via Resend requires DNS verification on the sending domain; local/unverified environments log or fall back gracefully.

---

## 9. Additional Work & Future Enhancements (With More Time)
- **Dedicated Investor & Investee Directories:** Full searchable/paginated Admin directory pages for viewing, editing, and managing Investor and Investee profiles, linked transactions, and onboarding status.
- **Automated Price-Movement Alerts & Historical Charts:** Scheduled commodity price polling (`pg-boss` / cron) to store multi-month historical trends and auto-generate risk alerts on adverse price drops.
- **Orphaned R2 Media Cleanup & File Scanning:** Background sweep for staged R2 uploads that were never attached to a saved draft, plus malware/antivirus scanning on uploaded evidence.
- **In-App Notification Center & Email Digests:** Real-time notification feed for published monitoring reports, risk alerts, and repayment confirmations.
- **Production Observability & E2E Testing:** Automated Supabase backups/read replicas, centralized error/APM tracking (e.g., Sentry + OpenTelemetry), and Playwright end-to-end browser tests in CI.

---

## 10. Running Locally
1. **Backend (`server/`):**
   ```bash
   cd server && cp .env.example .env
   npm install && npx prisma migrate deploy && npx prisma db seed
   npm run dev
   ```
2. **Frontend (`client/`):**
   ```bash
   cd client && cp .env.example .env.local
   npm install && npm run dev
   ```
3. **Verification:** Run `npm run lint && npm run check && npm run test` in `server/`, and `npm run check && npm run type-check && npm run test` in `client/`.

---

## 11. Security Architecture & Checklist

### Authentication & Session Lifecycle
- [x] **Password Hashing:** All passwords hashed with `bcryptjs` (`auth.service.ts`, `profiles.service.ts`); plaintext passwords are never stored or returned.
- [x] **Short-Lived JWTs + Rotating Refresh Tokens:** Signed access JWTs (`@fastify/jwt`, 15m default) paired with opaque SHA-256-hashed refresh tokens (`RefreshToken.familyId`). Reusing a rotated/revoked refresh token automatically revokes the entire token family.
- [x] **Email Verification & Password Reset:** 6-digit OTP verification (`OtpVerification`, 15m expiry, hashed) on signup and single-use hashed `PasswordResetToken` (15m expiry) for password resets.
- [x] **Secure Onboarding Invites:** Admin-created Investee and Investor accounts receive cryptographically random temporary passwords (`crypto.randomBytes`) via `investee_invite.pug` / `investor_invite.pug`.

### Authorization, RBAC & Multi-Tenancy Isolation (IDOR Prevention)
- [x] **JWT-Bound Tenant Identity:** Each `INVESTOR` and `INVESTEE` account is tied to its own `investorProfileId` or `investeeProfileId` on the verified JWT (`request.user`). Tenant scope is always derived server-side from `request.user` — never from client-supplied query/body IDs.
- [x] **Universal Query-Layer Tenant Scoping:** `buildTransactionScopeWhere(user)` (`transactions.service.ts`) scopes every portfolio KPI, transaction list, transaction detail, Operations Register query, and `.xlsx` export to `{ investorId: user.investorProfileId }` for Investors and `{ investeeId: user.investeeProfileId }` for Investees.
- [x] **Cross-Tenant Evidence & Resource Guards:** Direct lookups by ID (`getTransactionDetail`, `getEvidenceDownloadUrl`) verify tenant ownership before returning records or issuing presigned R2 URLs, blocking cross-tenant IDOR access (e.g., Investor A cannot access Investor B's Meridian Minerals transaction or evidence).
- [x] **Admin-Only Global & Profile Endpoints:** Route-level `authenticate` + `requireRole(...)` (`server/src/middlewares/auth.ts`) restricts multi-tenant views, `/api/v1/profiles/*`, and `/api/v1/risks/audit-logs*` strictly to `PRUDENT_ADMIN`.
- [x] **Draft Report & Evidence Isolation:** `DRAFT` monitoring reports and unverified evidence are excluded for `INVESTOR` and `INVESTEE` across transaction details, the Operations Register, and `/api/v1/reports/evidence/:evidenceId/download`.
- [x] **Client Cache & Session Isolation:** React Query keys are scoped by `[expectedRole, user.id]`, portal pages redirect mismatched roles, and `queryClient.clear()` wipes all cached tenant data on sign-out or session expiry.
- [x] **Automated Multi-Tenancy Tests:** `server/tests/workflow.test.ts` verifies strict Investor A vs. Investor B isolation, Investee isolation, and `403 Forbidden` enforcement on Admin-only routes.

### Input Validation, File Uploads & Storage Security
- [x] **Gateway Schema Validation:** Every route validates headers, params, queries, and request bodies with Zod (`fastify-type-provider-zod`), rejecting malformed payloads before reaching services.
- [x] **Startup Environment Validation:** Required secrets (`DATABASE_URL`, `JWT_SECRET`, R2 credentials, etc.) are validated at boot via `server/src/config/env.ts`.
- [x] **Evidence Upload Hardening:** Enforces MIME-type allowlists (images, PDF, `.xlsx`, `.xls`, `.csv`), file-size limits, max 4 files per report, and rejects `blob:` URLs at the Zod gateway (`attachEvidenceSchema`).
- [x] **Private Object Storage:** Evidence files reside in Cloudflare R2 and are accessed only through short-lived presigned `PUT` (upload) and RBAC-checked presigned `GET` (download) URLs.

### HTTP Hardening, CORS & Rate Limiting
- [x] **Backend Security Headers & CORS:** `@fastify/helmet` and strict origin allowlisting (`server/src/plugins/cors.ts` via `env.CORS`).
- [x] **Frontend Security Headers:** `client/next.config.ts` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Strict-Transport-Security`.
- [x] **Rate Limiting:** `@fastify/rate-limit` enforces 120 req/min globally (`server/src/plugins/rateLimit.ts`) to mitigate brute-force and abuse.

### Data Integrity, Auditability & Safe Error Handling
- [x] **Atomic Financial Transactions:** Multi-step writes (publishing reports + updating `verifiedProcurementMt` + generating `RiskAlert` + logging `AuditLog`, recording repayments with overpayment checks) run inside `prisma.$transaction`.
- [x] **Immutable Audit Trail & Snapshots:** Sensitive actions write to `AuditLog`, and published report edits require formal `ReportAmendment` snapshots.
- [x] **Zero-Leak Error Handling:** `registerErrorHandler` (`server/src/plugins/errorHandler.ts`) and `toUserFriendlyError()` (`client/src/utils/error.ts`) sanitize Prisma, Zod, and DB/network errors so internal stack traces, file paths, or DB hosts are never exposed to users.
