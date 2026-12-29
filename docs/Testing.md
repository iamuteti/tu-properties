# Testing Guide - TU Properties (Multi-Tenant SaaS)

> Seed data, demo accounts and manual test scenarios. Architecture is in `GUIDE.md`; progress and open tasks are
> in `ROADMAP.md`; production setup is in `docs/DEPLOYMENT.md`.

This guide outlines how to test the multi-tenant functionality using the provided seed data.

> The demo seed refuses to overwrite a database that already has organizations. On a
> development database, set `ALLOW_DEMO_RESET=true` in `backend/.env` to re-run it. It never
> runs with `NODE_ENV=production`.

## 1. Setup

Ensure you have your database running and the `.env` file configured (see `backend/.env.example`).

### Reset and Seed Database
Run the following commands in the `backend` directory:

```bash
# Drop, recreate, migrate and seed (super admin + demo organizations, users, business data)
npm run db:reset:demo

# Or seed an existing, migrated database
npm run db:seed
```

> `npm run db:seed:demo` runs the demo-data script standalone
> (`src/prisma/demo-data.ts`). `npm run db:seed` is the documented entry point
> and produces the state described in this file.
>
> **The demo seed rebuilds only demo organizations** (`Organization.isDemo`).
> Every other organization, its users and its uploads are left alone, so
> `db:seed:jedan` data survives a re-seed. A database seeded before the flag
> existed needs `npm run db:reset:demo` once.

### Choosing the markets the demo covers

The seed covers Kenya and the United States by default — the two markets the
public site shows and the plan catalogue prices (`DEFAULT_DEMO_MARKETS` in
`backend/src/common/pricing-currencies.ts`). The other thirteen profiles in
`jurisdictions.ts` are complete and still seedable; they simply are not the
default. This is a seeding choice, not a restriction on the platform: an
organization can be onboarded in any ISO-4217 currency.

Two environment variables control it:

```bash
# The primary market — the one that gets the two full demo organizations
# (Rohi with the whole dataset, Westhill as the starter). Everything else
# gets a market organization with the same portfolio and rent history, located,
# priced and taxed for that market.
DEMO_COUNTRY=KE npm run db:seed:demo

# A subset of markets, by ISO-3166-1 alpha-2 code. Unset, it defaults to
# Kenya and the United States (KE,US). An unknown code fails the seed loudly
# rather than silently skipping a market.
DEMO_COUNTRIES=KE,ZA,IN,BR npm run db:seed:demo
```

With no variables set, the seed therefore produces Rohi and Westhill (Kenya)
plus the United States market organization. To reproduce the pre-narrowing
fifteen-market demo, name the markets explicitly — nothing was deleted from the
seeder, only from the default.

Each market is seeded from its own jurisdiction profile
(`backend/src/prisma/jurisdictions.ts`): currency, locale, timezone,
consumption-tax rate, telephone format, names, addresses, banks, tax ID
format, utility tariffs and a rent band in the local currency. A Johannesburg
rent is rand and a Seoul telephone number is eleven digits because the profile
says so, not because a constant was copied.

The organization name and the logins of each market are **fixed**, not
randomized — see the account table in section 2 — so a demo script can name
the login it wants before the seed has run. Property, tenant and street names
inside a market are randomized, as they are everywhere else.

## 2. Test User Accounts

The seed creates demo accounts representing different roles and organizations.
The password for **all** accounts is `Password123!`.

### Super Admin Account (Platform Admin)
| Role | Email | Password | Organization |
| :--- | :--- | :--- | :--- |
| **Super Admin** | `admin@tuproperties.co.ke` | `Password123!` | None (access to ALL organizations) |

**Purpose:** Can access all organizations, create new organizations, manage platform settings.

---

### Organization 1: Westhill Properties
| Role | Email | Password | Organization |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@westhill.co.ke` | `Password123!` | Westhill Properties |
| **Property Manager** | `manager@westhill.co.ke` | `Password123!` | Westhill Properties |
| **Accountant** | `accountant@westhill.co.ke` | `Password123!` | Westhill Properties |

**Purpose:** Westhill is a **small starter organization** — one property, two
units, two tenants, one agreement and two invoices — use it to create
properties, tenants, leases, and invoices from scratch.

---

### Organization 2: Rohi Estate Management
| Role | Email | Password | Organization |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@rohi.co.ke` | `Password123!` | Rohi Estate Management |

Both organizations also get role logins, `<name>@rohi.co.ke` and
`<name>@westhill.co.ke`: `maintenance`, `technician`, `procurement` and
`leasing`. Rohi also has `manager` (Property Manager) and `finance`
(Accountant).

**Purpose:** Rohi contains the **full demo dataset** (7 landlords, 11 managed
buildings, 213 units, 197 tenants, plus leases, nine months of invoices,
payments, receipts and ledger entries, and 6 houses for sale). Use it to verify
list/filter/pagination behavior.

---

### Organizations 3+: the market organizations

Every market in `DEMO_COUNTRIES` other than the primary one gets an
organization of its own with the portfolio and rent history of the main demo:
11 buildings, 213 units, 197 tenants and nine months of rent posted to the
ledger. The logins are the same on every run:

| Market | Organization | Admin login | Resident portal login |
| :--- | :--- | :--- | :--- |
| United States | Harborline Property Group | `admin@us.example.com` | `tenant@us.example.com` |
| United Kingdom | Alderway Lettings | `admin@gb.example.com` | `tenant@gb.example.com` |
| South Africa | Protea Ridge Property Management | `admin@za.example.com` | `tenant@za.example.com` |
| United Arab Emirates | Sandbar Property Management | `admin@ae.example.com` | `tenant@ae.example.com` |
| India | Gulmohar Estate Services | `admin@in.example.com` | `tenant@in.example.com` |

Their places, landlords, businesses and rent level are written out in
`backend/src/prisma/demo-markets.ts`. Any other profile in `jurisdictions.ts`
still seeds as `admin@<code>.example.com`, with generated place names.

They cover rentals and accounting only: maintenance, procurement, payroll and
utilities have data in Rohi alone.

---

### Organization: Jedan Apartments (separate seed)

| Role | Email | Password | Organization |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@jedan-apartments.co.ke` | `Password123!` | Jedan Apartments |
| **Manager** | `manager@jedan-apartments.co.ke` | `Password123!` | Jedan Apartments |

**Purpose:** the immersive one-estate dataset (1 property, 44 units, 53
tenants). Seeded by `npm run db:seed:jedan`, which is a **separate script** —
the demo seed leaves it alone.

The manager login holds the **Property Manager** system role through a
`RoleAssignment` row, and the seed writes the role matrix itself, so the
account works after a standalone `db:seed:jedan` even if `db:seed:roles` has
never been run on that database. Note what the Property Manager role does
**not** carry: the finance register (`invoices`, `payments`, `arrears`) belongs
to an administrator or an accountant, so this account does not open those
screens. What it does open: properties and units, tenants and their requests,
agreements, the security-deposit register, receipt capture (Billing & Finance →
Capture Manually), and the utility meter register and billing.

## 3. Multi-Tenancy Test Scenarios

### Scenario 1: Data Isolation
1. Login as `admin@rohi.co.ke` (Rohi Estate Management).
2. Verify the large demo dataset is visible (properties, units, tenants, invoices).
3. Logout and login as `admin@westhill.co.ke` (Westhill Properties).
4. Verify only Westhill's own rows are visible — its one property, two units
   and two tenants — and **none** of Rohi's hundred properties.

### Scenario 2: Super Admin Access
1. Login as `admin@tuproperties.co.ke` (Super Admin).
2. Navigate to Dashboard → Organizations.
3. Verify you can see ALL organizations.
4. Create a new organization.
5. Verify you can see data from ALL organizations (super admin bypasses the tenant filter).

### Scenario 3: Role-Based Access
1. Login as `accountant@westhill.co.ke`.
2. Verify finance pages are available and the nav hides admin-only items.
3. Navigate to Settings — should be restricted (Settings is visible to SUPER_ADMIN/ADMIN only).
4. Login as `manager@westhill.co.ke` (Property Manager) and verify property/tenant/lease
   pages are available but finance pages are hidden from the nav.

### Scenario 4: A market organization
1. Login as `admin@us.example.com` (the United States market).
2. Properties → verify 11 properties in US cities.
3. Finance → Invoices → verify the amounts are in **USD** and the numbers start
   `DEMO-US-INV-`.
4. Login as `tenant@us.example.com` → the resident portal shows only that
   tenant's invoices and receipts.

### Scenario 5: Market isolation
1. Login as `admin@us.example.com`; no Kenyan building is visible.
2. Login as `admin@rohi.co.ke`; no US building is visible.
3. Login as `admin@tuproperties.co.ke` (Super Admin); both organizations are
   listed.

## 4. Test Data

### Organizations
| Name | Slug | Subdomain | Plan |
| :--- | :--- | :--- | :--- |
| Westhill Properties | westhill-properties | demo | PROFESSIONAL |
| Rohi Estate Management | rohi-estate-management | rohi | ENTERPRISE |
| Harborline Property Group (and the other markets above) | `<name>-<code>` | m`<code>` | PROFESSIONAL |

### Business Data
- **Westhill Properties:** 1 property, 2 units, 2 tenants, 1 agreement, 2 invoices.
- **Rohi Estate Management:** 7 landlords, 11 managed buildings, 213 units and
  197 tenants (written out in `backend/src/prisma/demo-portfolio.ts`), with nine
  months of rent posted to the ledger and 6 houses for sale. The buildings are
  the same on every run; resident names, payment dates and who is in arrears
  vary. Every demo email address is on `example.com`.
  Since Module 6 the seed also produces **owner statements, owner charges and
  payouts** for the 12 landlords with the largest portfolios (~24 statements,
  ~20 charges, ~15 payouts) — generated from the payments it just created, so
  every statement reconciles.
- **Market organizations:** the Rohi portfolio's shape and rent history in that
  market's currency (see the table above).

---

## 5. Testing Steps

1. **Database Reset**: `npm run db:reset:demo`.
2. **Test Data Isolation**:
   - Login as admin@rohi.co.ke → sees the full demo dataset.
   - Login as admin@westhill.co.ke → sees only Westhill's one property.
   - Login as manager@westhill.co.ke → sees no finance nav.
3. **Test Super Admin**:
   - Login as admin@tuproperties.co.ke → access the Organizations page.
4. **Test New Organization**:
   - As Super Admin, create a new organization.
   - Create a user for that organization.
   - Login as the new user → should only see their org's data (none, initially).
5. **Test a market organization**:
   - Login as admin@us.example.com → 11 properties, USD invoices.
   - Login as tenant@us.example.com → the resident portal, that tenant's
     invoices only.
   - Login as admin@rohi.co.ke → the Kenyan dataset; the US organization must
     not be visible from either account.

---

## 6. Automated Tests

- **Backend unit tests** (no database needed — all Prisma collaborators are mocked):
  ```bash
  cd backend && npx jest --runInBand
  ```
  **1552 tests across 83 suites** (`npx jest`, 2026-12-28) — the ones that matter:
  - `jurisdictions.spec.ts` — the market list and the profiles behind it agree
    exactly (a profile with no market is a country the seeder would skip; a
    market with no profile is a country the seeder would crash on), **Africa is
    Kenya and South Africa only**, every profile is complete (currency, locale,
    timezone, tax rate, telephone prefixes that fit the subscriber length, a
    rent band with min < max), the primary market is hoisted to the front, and
    an unknown code is refused.
  - `statement-calculator.spec.ts` + `payout-status.spec.ts` (Module 6) — the owner-statement
    arithmetic in integer cents, the overlapping-period double-pay guard, carry-forward of an
    unpaid balance, and every payout gate (reference required to be paid, reason required to
    fail, no overpayment, PAID terminal).
  - `owner-statements.service.spec.ts`, `landlord-payouts.service.spec.ts`,
    `landlord-charges.service.spec.ts` (Module 6) — the derivation (including the sale-invoice
    exclusion), charge freezing, tenant isolation, and the payout lifecycle.
  - `auth.service.spec.ts` — session issuance (`jti` linkage), MFA-disabled/enabled login
    paths, `verifyMfa` (valid/invalid code, expired challenge), MFA enrollment
    (setup/enable/disable), logout + revoke-others, password reset revokes all sessions.
  - `properties.service.spec.ts` — the tenant-scoped CRUD pattern (create connects the
    caller's org, list filters by `organizationId`, read-by-id 404s cross-tenant,
    update/delete pre-verify ownership).
  - `common/utils.spec.ts` — `getTenantId` fail-closed, `requireRecord`, `assertTenantRecord`.
- **No CI.** Run these before deploying:
  backend: `npm run typecheck` and `npx jest`;
  frontend: `npx tsc --noEmit` and `npm run build`.

## 7. Auth Hardening Behaviors (2026-10-03)

- **Sessions:** every login creates a `Session` row tied to the JWT's `jti`.
  `POST /auth/logout` revokes the current session immediately (the cookie stops
  working, not just at expiry); `POST /auth/sessions/revoke-others` kills all
  other devices; a password reset kills every session. Verified behavior:
  request with a revoked cookie → 401.
- **MFA (TOTP):** Settings → Security → "Enable 2FA" gives a one-time secret +
  `otpauth://` URL; confirm with a 6-digit code. Once enabled, `/auth/login`
  returns `{ mfaRequired, mfaToken }` with no session cookie; the login page
  then asks for the authenticator code (`POST /auth/mfa/verify`). Wrong code →
  401. The challenge token expires after 5 minutes.
- **Rate limiting (per client IP):** login 10/5 min, trial signup 5/hour,
  forgot/reset password 5/15 min, MFA verify 10/5 min → then HTTP 429 with
  `retryAfter`. Note: in-memory, per-process — a multi-instance deploy needs a
  shared store behind the same guard.
- **Audit trail:** all mutating requests + login/MFA/session/password-reset
  events are written to `AuditLog` with the actor's `organizationId`.
  `GET /audit` (ADMIN = own organization only, SUPER_ADMIN = all; cross-tenant
  reads 404).
- **Password reset:** "Forgot your password?" emails a link over `SMTP_*`. To test
  without a mail server, run `npm run smtp:sink`, or use the `resetToken` that the
  `forgot-password` response carries when `NODE_ENV=development`.

## 8. Troubleshooting

1. **Database Connection**: Verify `DATABASE_URL` in `backend/.env`.
2. **Re-seed**: If data gets messy, run `npm run db:reset:demo`.
3. **Check Organization ID**: Users without an `organizationId` can only be Super Admins.
