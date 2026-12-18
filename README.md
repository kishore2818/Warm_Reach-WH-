# WarmReach

**Every Donation. Every Delivery. A Warmer Tomorrow.**

*Built for AWS Winter Hacks 2026 – WeMakeDevs × AWS Builder Center (Problem Statement: Blanket Run)*

---

## Overview

During winter, NGOs, community organizations, and volunteers collect blankets, jackets, sweaters, and winter essentials for shelters and vulnerable communities. Managing these drives via spreadsheets and WhatsApp groups causes duplicate volunteer claims, inaccurate inventory, missed emergencies, and wasted trips when shelter needs change mid-transit.

**WarmReach** is a cloud-native, concurrency-safe winter donation and logistics platform connecting **Donors**, **Collection Centers**, **Volunteers**, **Shelters / NGOs**, and **Administrators** on AWS.

## Architecture

```mermaid
flowchart TD
    Users["Donors / Volunteers / Shelters / Centers / Admin"] --> NextJS["Next.js App Router (AWS Amplify Hosting)"]
    NextJS --> APIGW["Amazon API Gateway (HTTP API)"]
    APIGW --> Cognito["Amazon Cognito (JWT + RBAC Groups)"]
    APIGW --> Lambda["AWS Lambda (Node.js + Express via serverless-http)"]
    Lambda --> DDB["Amazon DynamoDB (TransactWriteItems + On-Demand)"]
    Lambda --> S3["Amazon S3 (Private Presigned Media)"]
    Lambda --> EB["Amazon EventBridge (5-min Expiry Cleanup + Events)"]
    EB --> Lambda
    Lambda --> SNS["Amazon SNS (Emergency Alerts)"]
    Lambda --> CW["Amazon CloudWatch (Logs & Monitoring)"]
```

## Key Features

1. **Concurrency-Safe Inventory (`TransactWriteItems`)**
   - Maintains the invariant: `Total Received = Available + Reserved + In Transit + Delivered + Damaged`.
   - Atomic 10-step claim transaction prevents duplicate volunteer claims, negative inventory, and shelter over-allocation (returns **HTTP 409 Conflict** on concurrent contention).
   - Idempotency keys prevent duplicate API retries.
   - EventBridge-triggered reservation expiration releases unclaimed stock back to `Available`.

2. **Admin-Gated Onboarding & Verification**
   - New **Donors**, **Volunteers**, and **Shelters** submit their **12-digit Aadhaar number**, **previous work images**, and **pinned map location** during registration.
   - Accounts remain in `PENDING_APPROVAL` until an **Administrator** inspects their details and location pointer on the Admin Dashboard and clicks **Accept** or **Reject**.

3. **Live Geographical Logistics (Leaflet Maps)**
   - **Visitor Landing Page (`/`)**: Displays a live map of approved **Shelters and their active item needs** (color-coded by urgency).
   - **Volunteer Dashboard (`/volunteer/dashboard`)**: Displays an **India Relief Map** with both approved **Donor locations** and **Shelter needs**.

4. **WarmMatch Explainable Allocation Engine**
   - Deterministic weighted priority scoring: Urgency (30%), Demand Shortage (25%), Cold Weather Risk (20%), Distance Efficiency (15%), Waiting Time (10%).
   - Displays transparent score breakdowns and straight-line Haversine distance estimates.

5. **Dynamic Requirement Change & Multi-Stop Rerouting**
   - Detects when a shelter reduces its requirement while items are in transit, calculates surplus, finds nearby compatible shelters, and proposes a multi-stop manifest for coordinator approval.

6. **QR Code Pickup & Delivery Verification + WarmAlert & WarmImpact**
   - Cryptographically random, single-use, SHA-256 hashed verification tokens prevent replay attacks.
   - **WarmAlert** broadcasts critical winter emergencies; **WarmImpact** provides real-time Recharts analytics with CSV export.

## Monorepo Structure

```text
warmreach/
├── shared/          # Shared TypeScript types, constants, Zod schemas
├── backend/         # Express REST API, Lambda handler, DynamoDB transactions, WarmMatch, tests
├── frontend/        # Next.js 14 App Router, Tailwind CSS, Leaflet maps, Recharts, 5 role dashboards
├── infrastructure/  # AWS SAM template (template.yaml) & samconfig.toml.example
├── scripts/         # DynamoDB Local table creation, seed script, 20-request concurrency stress test
└── docs/            # Architecture, DynamoDB transactions, deployment, demo script, write-up
```

## Steps to Run Locally

### Prerequisites
- Node.js 20+ and npm 10+

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/kishore2818/Warm_Reach-WH-.git
cd Warm_Reach-WH-
npm install --workspaces --include-workspace-root
```

### 2. Build Shared Types
```bash
npm --workspace=shared run build
```

### 3. Start Backend & Frontend
Open two terminals:

**Terminal 1 — Backend API (`http://localhost:4000`):**
```bash
npm run dev:backend
```

**Terminal 2 — Frontend Web App (`http://localhost:3000`):**
```bash
npm run dev:frontend
```

> **Local Data Persistence:** In local development mode, data (newly registered accounts, approvals, donations, requirements, and deliveries) is automatically persisted on your local device at `.dynamodb/local-db.json` so your changes survive server restarts.

### 4. Demo Accounts
Open `http://localhost:3000/login` and use the **Demo Environment Quick-Fill** buttons (password for all seeded accounts: `WarmReach@2026`):
- **Donor**: `donor@warmreach.org`
- **Volunteer**: `volunteer@warmreach.org`
- **Shelter**: `shelter@warmreach.org`
- **Admin**: `admin@warmreach.org`

### Optional: Run with DynamoDB Local (Docker)
```bash
docker compose up -d
DYNAMODB_ENDPOINT=http://localhost:8000 npm run tables:local
DYNAMODB_ENDPOINT=http://localhost:8000 USE_IN_MEMORY_DB=false npm run seed
```

## Automated Testing

```bash
npm run build
npm test
```

Verified test results (`vitest run`):
- **2 test files passed, 9/9 tests passed**
- Covers 20-simultaneous-claims concurrency (`1` succeeded, `19` HTTP `409 Conflict`, `0` negative inventory), competing tasks over-allocation guard, idempotency replay protection, reservation expiration vs. pickup race guard, QR replay protection, RBAC `403` enforcement, Aadhaar + previous work + Admin approval gate, and dynamic multi-stop rerouting.

## AWS Deployment

See [docs/deployment.md](docs/deployment.md) for complete `sam build`, `sam deploy --guided`, AWS Amplify Hosting, and stack cleanup instructions.

## License

MIT — see [LICENSE](LICENSE).
