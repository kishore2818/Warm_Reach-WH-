# WarmReach — Hackathon Submission Write-Up

## 1. The Winter Donation Distribution Problem
Every winter, community winter drives rely on ad-hoc spreadsheets, phone calls, and WhatsApp groups. This creates double-claimed pickups, inaccurate stock counts, critical shelter shortages going unnoticed, and wasted volunteer trips when shelter requirements change mid-route.

## 2. How WarmReach Solves It
WarmReach unifies **Donors, Collection Centers, Volunteers, Shelters/NGOs, and Administrators** in a single cloud-native platform with end-to-end lifecycle tracking, QR-verified handovers, and explainable priority matching (**WarmMatch**).

## 3. Handling Simultaneous Claims
Volunteer claims execute inside an atomic DynamoDB `TransactWriteItems` transaction with optimistic concurrency control (`version` checks) and idempotency keys. In our 20-request concurrency test, **1 claim succeeds (HTTP 201)** and **19 concurrent claims are cleanly rejected (HTTP 409 Conflict)** with zero negative inventory.

## 4. Handling Changing Shelter Requirements
When a shelter reduces its requirement while items are in transit, WarmReach detects the exact surplus, searches nearby compatible shelters, and generates a multi-stop rerouting proposal (e.g., *Stop 1: Shelter A – 15 blankets, Stop 2: Shelter B – 15 blankets*) for coordinator approval.

## 5. AWS Services Integrated
- **AWS Amplify Hosting** (Next.js App Router frontend)
- **Amazon API Gateway + AWS Lambda** (Node.js/Express REST API via `serverless-http`)
- **Amazon Cognito** (JWT authentication & 5 role groups)
- **Amazon DynamoDB** (16 on-demand tables + transactional inventory control)
- **Amazon S3** (private presigned URLs for donation & proof photos)
- **Amazon EventBridge** (5-minute scheduled reservation expiry cleanup)
- **Amazon SNS** (WarmAlert emergency broadcasts)
- **Amazon CloudWatch** (structured JSON logs with sensitive-field redaction)

## 6. Verified Outcomes
- All 8 automated integration & concurrency tests pass (`vitest run`).
- Full monorepo (`shared`, `backend`, `frontend`) builds cleanly with zero TypeScript errors.
