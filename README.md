# RedPulse — Emergency Blood Response Network

RedPulse is an emergency blood bank coordination system designed to match blood requests with compatible nearby donors during urgent medical situations. The platform integrates PostGIS geospatial indexing, a multi-factor ranking model, real-time WebSocket telemetry, and role-based operational workflows for administrators, hospitals, and volunteer donors.

---

## System Overview

```
                                      +--------------------+
                                      |   Hospital Staff   |
                                      +---------+----------+
                                                |
                                                v
+------------------+                  +--------------------+                  +------------------+
|   Donor Portal   | <==============> |  Core API (NestJS) | <==============> |   Admin Portal   |
| (Mobile / React) |   WebSockets     +---------+----------+   REST & Auth    | (Review & Guard) |
+------------------+                            |                             +------------------+
                                                v
                                      +--------------------+
                                      | PostgreSQL PostGIS |
                                      +--------------------+
                                                |
                                                v
                                      +--------------------+
                                      |   Amazon SES AWS   |
                                      +--------------------+
```

### Core Architecture
- **Web Dashboard**: React 18 + Vite dashboard with Leaflet/CartoDB live mapping, customized views for Administrators, Hospital Staff, and Donors.
- **Mobile Application**: React Native (Expo) app for donors to receive emergency push notifications and view live hospital routing.
- **Backend Services**:
  - `services/core-api`: NestJS REST and WebSocket gateway handling user lifecycle, approval queues, inventory tracking, and AWS SES email dispatch.
  - `services/ai-engine`: Python FastAPI microservice providing donor scoring, distance calculation, and demand forecasting.
- **Persistence & Caching**: PostgreSQL 15 with PostGIS spatial extensions, Redis 7 for real-time pub/sub and state caching.
- **Cloud Notification Layer**: Amazon Simple Email Service (AWS SES) for transactional confirmation and approval notifications.

---

## Role-Based Access Control

The platform provides tailored interfaces based on real-world clinical and administrative needs:

### 1. Medical Sector Administrator (`ADMIN`)
- **Master Command**: System-wide view of all emergency alerts, hospital inventories, and active responder units.
- **Applicant Review Queue**: Dedicated portal to inspect newly registered donors (name, contact information, blood type, address, GPS coordinates). Administrators verify medical eligibility and approve or reject accounts.
- **Security & Authorization**: Approving an account grants login credentials and triggers an automated AWS SES confirmation email. Unapproved accounts are restricted from accessing system resources.

### 2. Hospital Staff (`HOSPITAL`)
- **Emergency Dispatch**: Trigger critical blood requests with urgency ratings (e.g., Critical, Urgent, Routine), target blood components (Whole Blood, PRBC, Platelets, Plasma), and unit quantities.
- **Interactive Geolocation**: Search locations or manually pin exact coordinate locations on the map.
- **Inventory Management**: Real-time tracking of on-hand units, shelf-life expirations, and stock levels.
- **Live Responder Radar**: Real-time tracking of committed donors navigating toward the facility with live ETA calculations.

### 3. Volunteer Donor (`DONOR`)
- **Safety-First Registration**: Applicants complete a registration form with contact details, address, and blood group. The profile is routed to the administrator queue for review.
- **Volunteer Command Hub**: Once approved, donors can toggle availability status (`ACTIVE` vs `STANDBY`), review sector emergency broadcasts, inspect blood group compatibility matrices, and locate nearby medical centers.
- **Emergency Commits**: Direct one-click commitment to emergency requests in their geographic sector.

---

## Getting Started

### Prerequisites
- Node.js (v18 or higher)
- Python (v3.10 or higher)
- Docker Desktop (for PostgreSQL + PostGIS and Redis)

---

### Step-by-Step Setup

#### 1. Database & Cache Infrastructure
```bash
docker compose up -d
```
Starts PostgreSQL with PostGIS on port `5432` and Redis on port `6379`. Database tables and initial seed data are applied automatically on startup.

#### 2. Backend Core API (NestJS)
```bash
cd services/core-api
npm install
npm run start:dev
```
- Core API: `http://localhost:3001`
- Swagger Documentation: `http://localhost:3001/api/docs`

#### 3. AI Dispatch Engine (FastAPI)
```bash
cd services/ai-engine
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```
- Engine Docs: `http://localhost:8000/docs`

#### 4. Web Dashboard (React)
```bash
cd apps/web-dashboard
npm install
npm run dev
```
- Dashboard URL: `http://localhost:5173`

#### 5. Mobile Application (Expo)
```bash
cd apps/mobile
npm install
npx expo start
```
Scan the displayed QR code with the Expo Go app on iOS or Android, or press `w` to run in a web browser.

---

## Demo Accounts

Pre-configured accounts for local testing and demonstration:

| Role | Account Email | Password | Access Level |
|------|---------------|----------|--------------|
| Administrator | `cityhosp@demo.com` | `demo123` | Full administrative control & approvals queue |
| Hospital | `apexhosp@demo.com` | `demo123` | Hospital emergency dispatch & inventory |
| Approved Donor | `donor1@demo.com` | `demo123` | Active verified responder with hub access |
| Standby Donor | `donor2@demo.com` | `demo123` | Secondary verified responder |

---

## AWS SES Email Configuration

RedPulse uses Amazon SES to deliver transactional emails for donor registration confirmations, administrative approvals, and critical hospital alerts.

To connect your AWS SES credentials:
1. Copy AWS IAM keys and verified sender email into `.env`:
   ```env
   SES_REGION=us-east-1
   MAIL_FROM=notifications@yourdomain.com
   SES_ACCESS_KEY=your_access_key_id
   SES_SECRET_KEY=your_secret_access_key
   SES_SANDBOX_OVERRIDE_EMAIL=your_email@domain.com
   ```
2. See the detailed setup instructions in [docs/AWS_SES_SETUP_GUIDE.md](docs/AWS_SES_SETUP_GUIDE.md).
3. If keys are omitted during development, RedPulse operates in simulator mode without interrupting application flow.

---

## Verification & Testing

Run unit and integration suites:
```bash
# Core API Tests
cd services/core-api
npm test

# Build Verification
npm run build
cd ../../apps/web-dashboard
npm run build
```
