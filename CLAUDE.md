# Aristaeus - Automated Bowl Kitchen System

**AI Assistant Reference Guide**

This document provides an overview of the Aristaeus project for AI assistants working on the codebase.

---

## Project Overview

Aristaeus is a bowl ordering system: users customize bowls through a web interface, orders are stored in a database, and the kitchen fulfills them from the admin order view. Ingredient dispensing is being automated: `firmware/` holds the ESP32 dispenser robots and their operator dashboard (imported from MachineControllerOS on 2026-11-24 — see `firmware/CLAUDE.md`). They are not yet connected to orders; the planned link is a local bridge on the kitchen PC that pulls pending orders from the API.

The earlier robot subsystem in this repo (removed 2026-09-17) never connected to a device and is unrelated to `firmware/`.

---

## Architecture

```
Browser ──► CloudFront ──┬── /*      → S3 (SvelteKit adapter-static build)
                         └── /api/*  → API Gateway → Lambda → RDS (Prisma)
```

Everything is in AWS and managed by Terraform. One frontend build serves three hosts:

| Host                  | Shows at `/`                                    | CloudFront distribution           |
| --------------------- | ----------------------------------------------- | --------------------------------- |
| `algramo.app`         | Landing ("Ordena ahora" + "Quiénes somos" link) | `site` (also `www.`, 301 to apex) |
| `builder.algramo.app` | Ordering flow (`/builder`)                      | `site`                            |
| `admin.algramo.app`   | Admin hub (`/admin`)                            | `admin`, DNS off (see below)      |

- `frontend/src/hooks.ts` (`reroute`) maps only the root: `builder.*/` → `/builder`, `admin.*/` → `/admin`. Every other path (`/order`, `/privacy`, `/admin/orders`, …) means the same on every host.
- Each distribution proxies `/api/*` to API Gateway, so the browser calls the API on its own origin (no CORS).
- The site router CloudFront function 404s `/admin*` on the public hosts.
- **admin.algramo.app stays off** (`admin_dns_enabled = false`) until the orders API has authentication. Reach the admin through the admin distribution's CloudFront domain until then.
- Cross-host links use build-time URLs: `BUILDER_URL` (`VITE_BUILDER_URL`) and `SITE_URL` (`VITE_SITE_URL`) in `frontend/src/lib/constants.ts`. Locally they fall back to `/builder` and `/`.
- DNS: one Route 53 zone, one ACM certificate per environment for `<domain>` + `*.<domain>`, so a new subdomain needs no certificate work.

### Why This Architecture?

- **S3 + CloudFront**: static hosting on our own domain, with `/api` on the same origin
- **AWS Lambda + API Gateway**: Serverless, pay-per-use, scales automatically
- **Terraform**: Infrastructure as code for AWS deployments
- **RDS PostgreSQL**: a single managed PostgreSQL instance (`aristaeus-db`), Prisma support

---

## Technology Stack

- **Monorepo:** npm workspaces
- **Frontend:** SvelteKit 2.0 + TypeScript + Svelte 5 runes
- **Frontend UI:** TailwindCSS 4.x + Skeleton UI 4.x component library
- **Frontend i18n:** svelte-i18n (English + Spanish)
- **Frontend PDF:** jspdf (label generation)
- **Frontend Deployment:** S3 + CloudFront (static adapter), one build for apex/builder/admin hosts
- **Backend:** AWS Lambda + API Gateway (deployed via Terraform)
- **Infrastructure:** Terraform
- **Local Development:** Express dev server wrapping Lambda handlers
- **ORM:** Prisma
- **Database:** PostgreSQL (AWS RDS instance)
- **Validation:** Zod
- **Shared Types:** `@aristaeus/shared` package
- **Linting:** ESLint + Prettier with Husky pre-commit hooks
- **Node.js:** Both backend and frontend CI use Node 20 (vite 8 + tailwind v4 oxide require Node >= 20)
- **Firmware:** ESP32 + PlatformIO (espressif32 6.x / Arduino core 2.x), MQTT (mosquitto), Python dashboard — not an npm workspace

---

## Project Structure

This is an **npm workspaces monorepo**. All commands should be run from the root directory.

```
aristaeus/
├── package.json                       # Root package.json with workspaces config
├── package-lock.json                  # Shared lockfile for all workspaces
├── docker-compose.yml                 # Local PostgreSQL database
├── tsconfig.base.json                 # Shared TypeScript configuration
├── eslint.config.js                   # ESLint flat config
├── .prettierrc                        # Prettier configuration
├── .prettierignore                    # Prettier ignore patterns
├── .husky/                            # Husky pre-commit hooks
├── .gitignore                         # Root gitignore
├── CLAUDE.md                          # This file - AI assistant reference
├── docs/
│   └── plans/                         # Design notes for planned work
│
├── firmware/                          # ESP32 dispenser robots (PlatformIO) — see firmware/CLAUDE.md
│   ├── platformio.ini                 # One env per board (esp32_01..04) + native tests
│   ├── lib/, src/                     # Firmware (C++)
│   ├── test/                          # Host-side Unity tests (pio test -e native)
│   └── tools/dashboard.py             # Operator dashboard + recipe runner (Python, kitchen PC)
│
├── frontend/                          # @aristaeus/frontend workspace
│   ├── package.json                   # Frontend-specific dependencies
│   ├── svelte.config.js               # SvelteKit config (adapter-static)
│   ├── .env.local                     # Local backend URL (committed)
│   ├── .env.hosted.example            # Template for hosted backend URL
│   ├── src/
│   │   ├── routes/
│   │   │   ├── +page.svelte           # Landing (algramo.app): "Ordena ahora" + "Quiénes somos" link
│   │   │   ├── +layout.svelte         # Layout wrapper
│   │   │   ├── +layout.ts             # Static rendering config
│   │   │   ├── builder/               # Ordering flow (builder.algramo.app): menu/size/builder/cart/checkout
│   │   │   ├── nosotros/              # "Quiénes somos" about page (ENG-125)
│   │   │   ├── order/                 # Order received page (/order?c=<checkoutId>)
│   │   │   ├── admin/                 # Admin hub (admin.algramo.app) + orders, coupons, pickup-points, store
│   │   │   ├── privacy/               # Law 1581 privacy policy
│   │   │   └── privacy/delete/        # User data deletion request form
│   │   ├── hooks.ts                   # reroute: host root → /builder or /admin
│   │   ├── lib/
│   │   │   ├── api/
│   │   │   │   └── client.ts          # API client for AWS backend
│   │   │   ├── components/
│   │   │   │   ├── Landing.svelte         # "Ordena ahora" hero (apex, and builder's first view)
│   │   │   │   ├── LandingModal.svelte    # Menú / Arma tu bowl choice
│   │   │   │   ├── Menu.svelte, MenuCard.svelte # Pre-configured menu cards
│   │   │   │   ├── Size.svelte            # Bowl size picker
│   │   │   │   ├── Builder.svelte         # Ingredient picker by category
│   │   │   │   ├── Cart.svelte            # Cart with quantity / edit / remove
│   │   │   │   ├── Fulfillment.svelte     # Pickup point vs delivery choice
│   │   │   │   ├── Delivery.svelte        # Address + contact form, quote, checkout
│   │   │   │   ├── Pickup.svelte          # Pickup checkout
│   │   │   │   ├── PauseModal.svelte      # Store paused / closed notice
│   │   │   │   ├── Footer.svelte
│   │   │   │   ├── atoms/, molecules/, organisms/, templates/ # Shared building blocks (Button, BottomSheet, …)
│   │   │   │   └── __tests__/             # Component unit tests
│   │   │   ├── utils/                     # cart, checkout, coupons, labelGenerator (jspdf), …
│   │   │   │   └── __tests__/             # Utility unit tests
│   │   │   ├── constants.ts               # WhatsApp/Nequi numbers, BUILDER_URL, SITE_URL
│   │   │   ├── types/                 # Frontend-specific types
│   │   │   └── i18n/                  # Internationalization (en.json, es.json)
│   │   └── app.d.ts
│   ├── test/
│   │   └── setup.ts                   # Vitest test setup
│   └── static/
│
├── backend/                           # @aristaeus/backend workspace
│   ├── package.json                   # Backend dependencies
│   ├── tsconfig.json                  # Backend TypeScript config
│   ├── .env.local                     # Docker PostgreSQL connection (committed)
│   ├── .env.hosted.example            # Template for RDS credentials
│   ├── prisma/
│   │   ├── schema.prisma              # Database schema
│   │   ├── seed.ts                    # Database seed script (ingredients)
│   │   └── seed-menus.ts              # Separate menus seed script (5 curated menus)
│   ├── infra/                         # Terraform infrastructure
│   │   ├── main.tf                    # Main Terraform config
│   │   ├── lambda.tf                  # Lambda function definitions (22 functions)
│   │   ├── api_gateway.tf             # API Gateway configuration (22 routes)
│   │   ├── iam.tf                     # IAM roles and policies
│   │   ├── variables.tf               # Terraform variables
│   │   ├── outputs.tf                 # Terraform outputs
│   │   ├── cloudfront.tf              # site + admin distributions, /api proxy
│   │   ├── dns.tf                     # Route 53 records (apex, www, builder, admin) + ACM
│   │   ├── s3_web.tf                  # Private bucket for the frontend build
│   │   ├── functions/                 # CloudFront functions (site router)
│   │   └── backend.tf                 # Terraform backend config (S3 + DynamoDB)
│   ├── scripts/
│   │   └── build-lambda.sh            # Lambda build script (local + CI)
│   └── src/
│       ├── dev-server.ts              # Express dev server for local development
│       ├── handlers/
│       │   ├── ingredients.ts         # GET /api/ingredients
│       │   ├── menus.ts               # GET /api/menus
│       │   ├── orders.ts              # Order list/detail/status handlers (admin)
│       │   ├── checkout.ts            # Checkout quote/create/status
│       │   ├── coupons.ts             # Coupon admin (x-admin-token)
│       │   ├── users.ts               # GET /api/users/check-phone, DELETE /api/users
│       │   └── __tests__/             # Handler unit tests
│       └── lib/
│           ├── db.ts                  # Prisma client singleton
│           ├── response.ts            # API response helpers
│           ├── nutrition.ts           # Server-side nutrition calc
│           ├── pricing.ts             # Cart totals: subtotal, discount, service fee
│           └── coupons.ts             # Coupon evaluation + atomic budget decrement
│
├── packages/
│   └── shared/                        # @aristaeus/shared workspace
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts               # Main exports
│           └── types/
│               └── index.ts           # Shared TypeScript types
│
└── .github/
    └── workflows/
        ├── lint.yml                   # Linting & formatting checks
        ├── firmware.yml               # PlatformIO build of every board + native tests
        ├── deploy-frontend.yml        # Frontend build → S3 + CloudFront invalidation
        └── deploy-backend.yml         # Backend deployment via Terraform
```

---

## Current Implementation Status

### ✅ Completed (MVP Functional)

- Monorepo structure with npm workspaces
- **Frontend bowl builder** - fully functional with API integration
  - Ingredient selection from database
  - Bowl size selection (250g, 450g, 600g) with capacity enforcement
  - Real-time nutritional summary calculation
  - Customer name input
  - Order submission to backend API
  - Loading, error, and success states
  - Internationalization (English/Spanish)
- **Admin orders page** (`/admin/orders`)
  - View all orders from database
  - Update order status via dropdown
  - Real-time refresh functionality
- **Backend Lambda handlers** (fully deployed to AWS)
  - `GET /api/ingredients` - fetch available ingredients
  - `GET /api/menus` - fetch pre-configured menus with ingredients
  - `GET /api/orders` - list all orders (admin)
  - `GET /api/orders/{id}` - get order details
  - `PUT /api/orders/{orderId}/status` - admin status update
  - `GET /api/users/check-phone` - returning customer lookup
  - `DELETE /api/users` - delete user data (Law 1581 compliance)
- **Checkout** (2026-10-15; Wompi in-app payment is parked on branch `feat/wompi-payments`)
  - One `Checkout` per cart owns N orders, created straight as `pending` (`paymentStatus = 'not_required'`)
  - `POST /api/checkout/quote` is the only place checkout money is computed (delivery fee = the estimator's point estimate, coupon discount; service fee off since 2026-10-21, `serviceFee` is always 0)
  - The customer sees one delivery fee plus an ⓘ disclaimer sheet: if the courier charges more, alGramo absorbs it
  - `/order?c=<checkoutId>` shows the received order (AG-#### order number)
- **Coupons** (`percent`, `fixed`, `free_shipping`) — APLICAR on the delivery screen, `/admin/coupons` to create/edit/toggle/delete; budget decremented atomically when the checkout is created (no refund on admin cancel)
- **Menu system** - pre-configured bowl selections
  - `Menu` and `MenuIngredient` database models
  - 5 seeded menus with full ingredient recipes and pricing
  - `MenuView.svelte` component with nutrition preview
- **Pricing logic** - fully implemented
  - Per-ingredient `pricePerG` field on Ingredient model
  - Bowl packaging base prices: 250g=1200 COP, 450g=1300 COP, 600g=1400 COP
  - Total price = base price + sum(ingredient.pricePerG × quantityGrams)
- **User & privacy features** (Law 1581 / Colombian data protection)
  - Returning customer detection via phone lookup
  - User data deletion endpoint + `/privacy/delete` page
  - `/privacy` page with full policy text
- **Frontend flow**: algramo.app landing (or `/nosotros`) → builder.algramo.app: menu or size → builder → cart → pickup/delivery → `/order`
- **Prisma database schema** with PostgreSQL
- **Terraform infrastructure** for AWS deployment
- **CI/CD Pipelines**
  - GitHub Actions for frontend deployment to S3 + CloudFront
  - GitHub Actions for backend deployment via Terraform
- **Express dev server** for local development

### 📋 Not Started (Out of Scope for MVP)

- User authentication/accounts
- In-app payment (Wompi, parked on `feat/wompi-payments`)
- Pay on-site (AL-55) and `free_product` / `buy_x_get_y` coupons
- Inventory/stock management
- Order modifications/cancellations
- Allergen tracking

---

## Key Business Rules

### Nutritional Calculation

- **Client-side:** Real-time calculation as user builds bowl
- **Server-side:** Must recalculate and validate on order submission (prevent tampering)
- **Formula:** `(ingredient_value_per_100g * quantity_grams) / 100`
- **Critical:** Client and server calculations MUST match exactly

### Bowl Size Constraints

- **Fixed bowl sizes:** 250g, 450g, 600g
- **User selection:** Must choose a bowl size before/during bowl building
- **Capacity enforcement:** Total ingredient weight cannot exceed selected bowl size
- **UI feedback:** Show remaining capacity, prevent exceeding limit

### Ingredient Selection

- **Minimum quantity:** 10g per ingredient
- **Categories:** protein, base, vegetable, topping, dressing
- **Availability:** Only show ingredients where `available = true`
- **Sequence order:** Ingredients have an assembly order for the kitchen

### Order Status Lifecycle

```
pending → preparing → ready → completed
             ↓
          failed / cancelled
```

---

## Quick Reference: File Locations

### Backend Code (`@aristaeus/backend`)

- Lambda handlers: `backend/src/handlers/`
- Dev server: `backend/src/dev-server.ts`
- Prisma schema: `backend/prisma/schema.prisma`
- Database seed: `backend/prisma/seed.ts`
- Terraform infra: `backend/infra/`
- Utilities: `backend/src/lib/`

### Frontend Code (`@aristaeus/frontend`)

- Landing: `frontend/src/routes/+page.svelte`
- Ordering flow (bowl builder): `frontend/src/routes/builder/+page.svelte`
- Host routing: `frontend/src/hooks.ts`
- API client: `frontend/src/lib/api/client.ts`
- Components: `frontend/src/lib/components/`
- Static config: `frontend/src/routes/+layout.ts`

### Shared Package (`@aristaeus/shared`)

- Types: `packages/shared/src/types/index.ts`
- Main exports: `packages/shared/src/index.ts`

### Configuration

- Root package.json: `package.json` (workspaces config)
- Svelte config: `frontend/svelte.config.js` (adapter-static)
- Terraform config: `backend/infra/*.tf`

---

## Common Development Tasks

### Initial Setup

```bash
npm install                    # Install all workspace dependencies
```

### Development Modes

Three development configurations are available:

| Mode              | Command                | Frontend       | Backend        | Database          |
| ----------------- | ---------------------- | -------------- | -------------- | ----------------- |
| **Local**         | `npm run dev:local`    | localhost:5173 | localhost:3000 | Docker PostgreSQL |
| **Hybrid**        | `npm run dev:hybrid`   | localhost:5173 | localhost:3000 | AWS RDS           |
| **Frontend-only** | `npm run dev:frontend` | localhost:5173 | AWS Lambda     | AWS RDS           |

```bash
# Full local development (Docker DB required)
npm run dev:local

# Local backend with hosted database
npm run dev:hybrid

# Frontend only, connecting to production backend
npm run dev:frontend
```

#### First-time Local Setup

```bash
npm run docker:up              # Start Docker PostgreSQL
npm run db:setup               # Push schema and seed data
npm run dev:local              # Run local development
```

#### Using Hosted Database

```bash
# Create .env.hosted files from templates
cp backend/.env.hosted.example backend/.env.hosted
cp frontend/.env.hosted.example frontend/.env.hosted

# Edit with your credentials, then run:
npm run dev:hybrid             # Local backend + hosted DB
npm run dev:frontend           # Hosted backend + hosted DB
```

### Linting & Formatting

```bash
npm run lint                   # Run ESLint on all files
npm run lint:fix               # Run ESLint and auto-fix issues
npm run format                 # Format all files with Prettier
npm run format:check           # Check formatting without modifying
```

**Pre-commit hooks:** Husky automatically runs lint-staged on commit, which:

- Runs ESLint with auto-fix on staged `.js`, `.ts`, `.svelte` files
- Formats staged files with Prettier

### Database Operations

```bash
npm run db:generate            # Generate Prisma client
npm run db:push                # Push schema to database
npm run db:seed                # Seed database with sample data
npm run db:studio              # Open Prisma Studio GUI
npm run db:setup               # Push schema + seed (shortcut)
```

### Building & Deployment

```bash
# Frontend build (static files in frontend/build)
npm run build

# Build Lambda package for AWS deployment
npm run build:backend          # Creates dist/lambda.zip

# Deploy backend to AWS (via Terraform)
cd backend/infra
terraform init
terraform apply
```

### Environment Setup

Environment files are managed by npm scripts. Use development modes instead of editing `.env` directly:

| File                   | Purpose                      | Committed                              |
| ---------------------- | ---------------------------- | -------------------------------------- |
| `backend/.env.local`   | Docker PostgreSQL connection | Yes                                    |
| `backend/.env.hosted`  | RDS credentials              | No (create from `.env.hosted.example`) |
| `frontend/.env.local`  | Local backend URL            | Yes                                    |
| `frontend/.env.hosted` | AWS API Gateway URL          | No (create from `.env.hosted.example`) |

The `.env` files are auto-generated when running `npm run dev:local`, `dev:hybrid`, or `dev:frontend`.

---

## API Endpoints Quick Reference

### User-Facing

- `GET /api/ingredients` - Get available ingredients
- `GET /api/menus` - Get pre-configured menus with ingredients
- `POST /api/checkout/quote` - Price a cart (delivery, coupon, service fee). No writes
- `POST /api/checkout` - Create checkout + pending orders, returns `{ checkoutId, orderNumber }`
- `GET /api/checkout/{id}` - Order number for the `/order` page
- `GET /api/orders/{id}` - Get order status
- `GET /api/users/check-phone` - Check if phone number has a registered account
- `DELETE /api/users` - Delete user account and data (Law 1581)

### Admin

- `GET /api/orders` - List all orders (admin view)
- `PUT /api/orders/{orderId}/status` - Update order status (admin)
- `PUT /api/config` - Close/open the store (`ordersPaused`) and edit `weeklyHours` (`/admin/store`, header `x-admin-token`). Outside hours only pickup orders are accepted (503 `storeClosed` for delivery); closed blocks all orders (503 `ordersPaused`)
- `GET` / `POST /api/coupons`, `PATCH` / `DELETE /api/coupons/{id}` - Coupon admin (edit locks code/type/value once redeemed; delete only if never redeemed) (header `x-admin-token` = `ADMIN_TOKEN`)

---

## Database Schema Quick Reference

### Ingredients Table

```sql
id, name, category,
calories_per_100g, protein_g_per_100g, carbs_g_per_100g,
fat_g_per_100g, fiber_g_per_100g,
price_per_g,
available, display_order
```

### Menus Table

```sql
id, name_es, name_en, description_es, description_en,
bowl_size, active, display_order,
created_at, updated_at
```

### Menu Ingredients Table (junction)

```sql
id, menu_id, ingredient_id,
quantity_grams, sequence_order
```

### Orders Table

```sql
id, bowl_size, customer_name, status,
total_calories, total_protein_g, total_carbs_g, total_fat_g, total_fiber_g, total_weight_g,
created_at, assigned_at, started_at, completed_at
```

### Order Items Table

```sql
id, order_id, ingredient_id,
quantity_grams, sequence_order
```

Full schema: See `backend/prisma/schema.prisma`

---

## Deployment Guide

### Frontend (S3 + CloudFront)

1. **Automatic:** a push to `main` that touches `frontend/**` runs `deploy-frontend.yml`. It builds once with `VITE_API_URL=''` (same-origin `/api`), `VITE_BUILDER_URL=https://builder.algramo.app` and `VITE_SITE_URL=https://algramo.app`, syncs `frontend/build` to the web bucket, and invalidates both distributions.
2. **Repo settings:** variables `AWS_REGION`, `WEB_BUCKET`, `SITE_DISTRIBUTION_ID`, `ADMIN_DISTRIBUTION_ID` (from `terraform output`); secret `AWS_ROLE_ARN`.
3. **New host or alias:** add it in `backend/infra/dns.tf` (alias on a distribution + A/AAAA records), map its root in `frontend/src/hooks.ts`, and `terraform apply` before the frontend that links to it deploys.

### AWS (Backend via Terraform)

1. **Prerequisites:**
   - AWS CLI configured with appropriate credentials
   - Terraform installed (`brew install terraform` or download from terraform.io)
   - RDS PostgreSQL database provisioned

2. **Build Lambda package:**

   ```bash
   # Generate Prisma client
   npm run db:generate

   # Build Lambda zip
   npm run build:backend
   ```

3. **Deploy with Terraform:**

   ```bash
   cd backend/infra

   # Initialize Terraform
   terraform init

   # Create terraform.tfvars with your values
   echo 'database_url = "postgresql://user:pass@host:5432/aristaeus"' > terraform.tfvars

   # Plan and review changes
   terraform plan

   # Apply infrastructure
   terraform apply
   ```

4. **Frontend:** nothing to update. CloudFront proxies `/api/*` to the API Gateway that Terraform created.

---

## Important Notes for AI Assistants

### What NOT to Implement (Out of Scope)

- User authentication/accounts
- Inventory/stock management
- Order modifications/cancellations
- Allergen tracking

### Code Style & Patterns

- **TypeScript:** Strict typing everywhere
- **Svelte 5:** Use runes (`$state`, `$derived`, `$effect`)
- **Backend:** Zod for validation, Prisma for database
- **API:** Return JSON, use standard HTTP status codes
- **Linting:** All code must pass ESLint and Prettier checks before commit
- **Formatting:** Uses tabs, single quotes, no trailing commas (see `.prettierrc`)

### Testing the Backend Locally

```bash
# Terminal 1: Start backend
npm run dev:backend

# Terminal 2: Test endpoints
curl http://localhost:3000/api/ingredients
curl -X POST http://localhost:3000/api/orders -H "Content-Type: application/json" -d '{"bowlSize":450,"items":[{"ingredientId":1,"quantityGrams":100}]}'
```

---

## Version History

| Date       | Version | Changes                                                                                                                          |
| ---------- | ------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 2025-12-02 | 1.0     | Initial CLAUDE.md creation                                                                                                       |
| 2025-12-14 | 1.1     | Converted to npm workspaces monorepo, added `@aristaeus/shared` package                                                          |
| 2025-12-14 | 2.0     | Added serverless backend (Lambda + Prisma), GitHub Pages deployment                                                              |
| 2025-12-15 | 2.1     | Migrated from Serverless Framework to Terraform, added Express dev server                                                        |
| 2026-01-09 | 3.0     | **MVP Complete** - Connected frontend to backend, admin orders page, all endpoints deployed                                      |
| 2026-02-03 | 3.1     | Added ESLint + Prettier linting, Husky pre-commit hooks, CI lint checks                                                          |
| 2026-02-21 | 3.2     | Added deployment checklist, lessons learned from checkPhone endpoint deployment                                                  |
| 2026-03-26 | 3.3     | Menu system, pricing logic, Law 1581 compliance (users/privacy), 3-view UI, bowl sizes 250/450/600                               |
| 2026-09-17 | 4.0     | Removed the robot subsystem and the v1 grid delivery fallback; folded the separate spec docs into this file                      |
| 2026-09-27 | 4.1     | Wompi in-app checkout (Checkout model, webhook, /order page), coupons + /admin/coupons, removed POST /api/orders                 |
| 2026-10-15 | 4.2     | Wompi held back (orders go straight to pending); delivery fee = point estimate + disclaimer; coupon edit/delete                  |
| 2026-11-24 | 4.3     | Imported MachineControllerOS into `firmware/` (history kept, secrets scrubbed), cleanup, firmware CI + agent                     |
| 2026-12-18 | 4.4     | Hosts split: apex landing, builder.algramo.app ordering flow, admin.algramo.app (DNS off); /nosotros page; docs off GitHub Pages |

---

## Deployment Checklist & Lessons Learned

### Adding a New Lambda Endpoint

When adding a new Lambda handler (e.g., `users.ts`), you must update **all** of the following:

| File                              | What to Add                                     |
| --------------------------------- | ----------------------------------------------- |
| `backend/src/handlers/[name].ts`  | The handler code                                |
| `backend/src/dev-server.ts`       | Express route for local development             |
| `backend/scripts/build-lambda.sh` | Add to esbuild entry points                     |
| `backend/infra/lambda.tf`         | CloudWatch log group + Lambda function resource |
| `backend/infra/api_gateway.tf`    | Integration + Route + Lambda permission         |

**Critical:** a handler missing from `build-lambda.sh` is not bundled, so the deployed Lambda returns 500 even though local development works.

### Database Schema Changes

When modifying `backend/prisma/schema.prisma`:

1. **Local development:** `npm run db:push` works fine
2. **Production deployment:** Requires a migration file in `backend/prisma/migrations/`
3. **CI automatically runs:** `npx prisma migrate deploy` after Terraform apply

**To create a migration:**

```bash
# Option 1: Let Prisma generate it
npx prisma migrate dev --name descriptive_name

# Option 2: Create manually
mkdir backend/prisma/migrations/YYYYMMDDHHMMSS_descriptive_name
# Add migration.sql with the ALTER TABLE statements
```

**Common symptom:** Local works, production returns 500 errors on endpoints using new columns.

### Debugging Production vs Local Issues

If local development works but production fails:

1. **Check build scripts:** Both `.sh` and `.js` versions must include new handlers
2. **Check migrations:** Schema changes need migration files, not just `db:push`
3. **Check Terraform:** All 5 resources needed for new endpoints (log group, function, integration, route, permission)
4. **Check CloudWatch logs:** AWS Console → CloudWatch → Log groups → `/aws/lambda/aristaeus-*`

### Test Mocks After Refactoring

When changing database operations (e.g., replacing `user.upsert` with `user.findUnique`/`user.create`):

- Update test mocks in `backend/src/handlers/__tests__/*.test.ts`
- Mocks must match the new Prisma operations

---

**Last Updated:** 2026-12-18
**Project Status:** MVP Complete + Menu System + Delivery Estimation + Coupons
**Current Phase:** Production
