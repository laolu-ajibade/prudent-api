# AGENTS.md (`server/` — `prudent-api`)

This file provides development standards, architectural rules, and operational guidance when working in `server/`.

---

# MANDATORY: Check When Done — NEVER SKIP THIS
AFTER EVERY CODE CHANGE, WITHOUT EXCEPTION, YOU MUST:
1. **No Magic Strings Allowed** — Define named constants, enums, or configuration maps in `src/config/constants/`.
2. **All Types & Interfaces in `src/types/`** — Every exported interface, type alias, or DTO must live in `src/types/` (or a module's `dto/` folder). This applies to **every file without exception** — including controllers, routes, services, schemas, and infrastructure/library files under `src/lib/`. Never declare exported interfaces inline in `src/lib/` files (e.g., `storageService.ts`). Private module-only shapes (unexported, single-file use) are the only acceptable inline types.
3. **Scan Related Files** — Check route registrations, controller calls, service functions, DTO serializers, Zod schemas, and sibling services for anything missing, broken, or inconsistent with your change.
4. **Briefly Explain Changes** — Provide a concise summary of the problem, the fix applied, and any important architectural considerations.
5. **Call Out Breaking Changes** — Explicitly warn if a change impacts DB schema, Prisma migrations, API response contracts, or authentication.
6. **Run Verification Suite**:
   - `npm run lint` / `npm run format` (Biome linting and formatting)
   - `npm run check` (`tsc --noEmit` type checking)
   - `npm run test` (Vitest unit/integration test suite)
7. **End With Completion Confirmation** — End with a one-line statement confirming whether anything important is missing: `"Nothing important appears to be missing."`

---

# CORE BACKEND RULES

- **STANDALONE & INDEPENDENT DEPLOYMENT:**
  `server/` (`prudent-api`) is a 100% standalone, independently deployed project. It MUST NOT depend on `client/` (`prudent-web`) or any shared root monorepo packages. All types, DTOs, schemas, and configurations must remain completely self-contained within `server/`.

- **STRICT ARCHITECTURAL PLACEMENT & MODULAR BOUNDARIES:**
  Everything in the codebase MUST be defined strictly in its designated architectural layer without exception:
  - **Routes** → `src/modules/{feature}/{feature}.routes.ts` (Fastify route definitions, schema attachments, auth & RBAC pre-handlers)
  - **Controllers** → `src/modules/{feature}/{feature}.controller.ts` (Thin request parsing, context extraction, delegating to services, returning formatted response via `reply.success`)
  - **Services** → `src/modules/{feature}/services/{feature}.service.ts` (Core business logic, database transactions, domain validation)
  - **Schemas** → `src/modules/{feature}/schema/{feature}.schema.ts` (Zod validation schemas for query, params, headers, and request bodies)
  - **DTOs** → `src/modules/{feature}/dto/{feature}.dto.ts` (API response contracts, serialization helpers, and TypeScript types)
  - **Global Utilities** → `src/utils/{utility}.ts` (Pure, stateless helpers)
  - **Core Infrastructure / Libraries** → `src/lib/{infrastructure}.ts` (Prisma client, error classes, logger, `storageService.ts`, commodity/FX clients)
  - **Configuration & Constants** → `src/config/` (`env.ts` for Zod env vars, `constants/` for static configuration maps)
  - Remove all unnecessary or redundant comments. Keep code clean, lean, and self-documenting.

- **ZERO `any` POLICY (Strict TypeScript):**
  `any` is strictly prohibited anywhere in the codebase. Always use explicit types from `@prisma/client`, `src/types`, module DTOs, or Zod inferences (`z.infer<...>`). For unknown inputs or error catching, use `unknown` with explicit runtime type narrowing.

- **STRICT SCOPE ENFORCEMENT:**
  NEVER introduce unrequested endpoints, database columns, utility functions, or dependencies unless explicitly requested.

- **CUSTOM ERROR HANDLING & DOMAIN EXCEPTIONS:**
  Never throw generic `Error` for client-facing or business logic failures. Always throw typed domain exceptions from `src/lib/errors.ts`:
  - `DomainError` / `BusinessRuleError` (400 - Business rule violations)
  - `ValidationError` (400 - Invalid data format/input)
  - `UnauthorizedError` (401 - Missing or invalid JWT)
  - `ForbiddenError` (403 - Insufficient role or resource permissions)
  - `NotFoundError` (404 - Entity not found)
  - `ConflictError` (409 - Unique constraint / duplicate state conflicts)
  - `TechnicalError` (500 - System / 3rd-party integration errors)

- **ROLE-BASED ISOLATION & DRAFT/PUBLISHED INTEGRITY:**
  - Every `INVESTOR` query must filter strictly by `investorId === user.investorProfileId`.
  - Every `INVESTEE` query must filter strictly by `investeeId === user.investeeProfileId`.
  - `DRAFT` monitoring reports and unverified observations must NEVER be returned to `INVESTOR` or `INVESTEE` roles, nor affect verified metrics.
  - Investees cannot submit/verify monitoring reports or revoke investor access while contractual obligations remain in effect.

- **DATA INTEGRITY & TRANSACTIONS:**
  - Use `prisma.$transaction` for multi-step mutations (e.g., publishing a monitoring report + updating transaction procurement volume + generating a deviation risk alert + writing an `AuditLog`).
  - Relations to critical financial data must use `onDelete: Restrict` where applicable.

- **MEDIA STORAGE & CLOUDFLARE R2 ENFORCEMENT:**
  All evidence files and media assets must be stored in Cloudflare R2 via `storageService` (`src/lib/storageService.ts`).
  - **Gateway Validation**: Schemas in `src/modules/*/schema/` must explicitly reject local `blob:` URLs using `.refine((val) => !val?.startsWith("blob:"), ...)` at the gateway level.
  - **No In-Service Bloat**: Rely on schema validation rather than scattering defensive runtime shims throughout database queries.

---

# PROJECT OVERVIEW & TECH STACK

**Prudent Monitoring API** is built with **Fastify**, **Prisma ORM**, and **PostgreSQL** (hosted on Supabase).

| Layer | Technology |
|---|---|
| Runtime | Node.js |
| Framework | Fastify (with `fastify-type-provider-zod`) |
| Language | TypeScript (Strict Mode) |
| ORM | Prisma (PostgreSQL) |
| Validation | Zod |
| Testing | Vitest |
| Code Quality | Biome (linting + formatting) |
| Auth | JWT (`@fastify/jwt`) + Custom RBAC middleware |
| Storage | Cloudflare R2 (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`) |
| Email | Resend + Pug templates (`assets/templates/emails/`) |
| Exports | ExcelJS (`.xlsx` transaction & audit-trail exports) |
| External Data | CommodityPriceAPI + USD/NGN FX rate API |

---

# CODEBASE STRUCTURE

```
server/src/
├── app.ts                  # Fastify app factory (plugin registration, hooks)
├── server.ts               # Process startup & HTTP listen
├── config/                 # Environment & app constants
│   ├── env.ts              # Zod-validated environment variables
│   └── constants/          # App-wide constants (roles, alerts, commodities, errors)
├── lib/                    # Shared libraries & singletons
│   ├── prisma.ts           # PrismaClient instance
│   ├── errors.ts           # AppError and DomainError hierarchy
│   ├── email.ts            # Resend + Pug transactional email sender
│   ├── storageService.ts   # Cloudflare R2 S3Client, presigned URLs, upload/delete
│   ├── commodityClient.ts  # CommodityPriceAPI + FX rate client with fallback
│   └── logger.ts           # Pino logger configuration
├── plugins/                # Fastify plugins
│   ├── cors.ts             # CORS configuration
│   ├── errorHandler.ts     # Global centralized error handler
│   ├── rateLimit.ts        # Route & global rate limiting
│   └── response.ts         # reply.success() custom decorator
├── middlewares/            # Authentication & RBAC pre-handlers
│   └── auth.ts             # authenticate, requireRole
├── routes/                 # Central route registry mounting module routes + /api/health
├── modules/                # Feature-sliced domain modules (dto/, schema/, services/, *.controller.ts, *.routes.ts)
│   ├── auth/
│   ├── profiles/
│   ├── transactions/
│   ├── reports/
│   ├── risks/
│   ├── market/
│   └── media/
├── types/                  # App-wide shared TypeScript interfaces
└── utils/                  # Pure stateless helpers (currency, calculations, zodHelper)
```

---

### Stealth Logging Standards (MANDATORY)
- **No Multi-Line Verbose Logger Blocks**: Avoid sprawled multi-line `logger.info({ ... })` statements.
- **Compact & Single-Line**: Keep logger calls concise on a single line capturing only essential identifiers (e.g., `id`, `reference`, `status`).
- **No Redundant Multi-Layer Logging**: Log once at the meaningful boundary.

---

# PRODUCTION LAUNCH & BACKEND STANDARDS

Follow these rules when building and preparing `server/` for Render + Supabase production launch (see `docs/TODO_SERVER_LAUNCH.md` for the full checklist):

- **No Overengineering:** Prefer built-in Fastify, Prisma, and platform features over extra libraries, message brokers, or premature caching.
- **Auth, IDOR & Abuse Protection:** Enforce authentication and role/ownership checks on every endpoint; hash passwords with `bcrypt`/`argon2`; validate all bodies/queries/params with Zod; rate-limit `/api/auth/login` and `/media/*`; restrict CORS to our domains; map Prisma/Zod/transient DB errors in `plugins/errorHandler.ts` to user-friendly messages and never leak secrets or stack traces.
- **Draft Reports & Onboarding:** `POST /api/v1/reports` and `PATCH /api/v1/reports/:id` support optional `evidenceFiles` arrays (max 4) inside a single `prisma.$transaction`; `POST /api/v1/profiles/investees` and `POST /api/v1/profiles/investors` support Admin onboarding with automated invite emails (`investee_invite.pug`, `investor_invite.pug`).
- **Database Discipline:** Add indexes on `WHERE`/`JOIN`/`ORDER BY` columns, paginate/cap list endpoints, avoid N+1 queries, wrap multi-step writes in `prisma.$transaction`, store UTC timestamps, use versioned Prisma migrations, and never run destructive DB commands against production.
- **External Calls & Health:** Enforce timeouts and graceful fallback on CommodityPriceAPI and FX calls; expose `GET /api/health` checking DB connectivity; log sensitive actions to `AuditLog`.
- **Startup & Build Gate:** Validate all env vars at startup (`src/config/env.ts`), keep `server/.env.example` updated, check `npm audit`, and run `npm run lint`, `npm run check`, `npm run test`, and `npm run build` before launch.
