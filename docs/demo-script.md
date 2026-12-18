# WarmReach — 3-Minute Hackathon Demo Script

### 0:00–0:20 — Problem Introduction
> "Every winter, NGOs coordinate blanket drives over WhatsApp and spreadsheets—leading to double-claimed pickups, inaccurate stock, and shelters running out of blankets in 5°C weather. WarmReach fixes this."

### 0:20–0:45 — Platform Overview
- Show the WarmReach landing page (`/`), highlight the tagline *"Every Donation. Every Delivery. A Warmer Tomorrow."*
- Log in via `/login` using the role-based dashboards (Donor, Collection Center, Volunteer, Shelter, Admin).

### 0:45–1:15 — Donation & Allocation
- On **Donor Dashboard**, submit 50 blankets.
- Switch to **Collection Center Dashboard**, click **Receive** and **Accept All** to verify quality and move stock into `Available`.
- On **Admin Dashboard**, show **WarmMatch** ranking the shelter match with transparent score breakdown (Urgency, Shortage, Cold Weather Risk, Distance, Wait Time) and create a delivery task.

### 1:15–1:45 — Concurrency Demonstration
- Run `npm run test:concurrency` (or show two volunteer sessions claiming the same task).
- Show **1 successful claim (201)** and **19 conflict responses (409 Conflict)**, with inventory remaining 100% consistent.

### 1:45–2:15 — Dynamic Rerouting
- Volunteer confirms pickup with the single-use verification code.
- Shelter reduces its requirement by 50%.
- Show the **Pending Dynamic Reroute** banner on Admin Dashboard and approve the multi-stop manifest.

### 2:15–2:40 — AWS Architecture
- Show `infrastructure/template.yaml` (SAM template for DynamoDB tables, Cognito, Lambda, API Gateway, S3, EventBridge, SNS).

### 2:40–2:55 — Impact & Conclusion
- Show **WarmImpact** charts and CSV export on Admin Dashboard.
> "WarmReach ensures that every available winter donation reaches a verified need through intelligent allocation, concurrency-safe inventory, and transparent volunteer coordination."
