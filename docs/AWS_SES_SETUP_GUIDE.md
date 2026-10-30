# ☁️ RedPulse — AWS SES Cloud Email Activation Guide

This guide details the complete process to configure and activate **Amazon Simple Email Service (AWS SES)** for RedPulse. Once configured, RedPulse automatically sends real-time confirmation emails upon donor registration, approval notification emails when an administrator grants access, and critical alerts during hospital emergencies.

---

## 🏗️ Architecture Overview

```
 [ Customer / Donor ]
         │
         ▼ (Registers Account)
 [ React Dashboard / Mobile App ]
         │
         ▼ (POST /api/auth/register)
 [ NestJS Core API Service (Port 3001) ]
         │
         ├──> PostgreSQL (Saves user: status = 'PENDING', is_approved = false)
         │
         └──> [ MailService (@aws-sdk/client-ses) ]
                     │
                     ▼ (IAM Access Keys & Region)
         [ Amazon Simple Email Service (AWS SES) ]
                     │
                     ▼ (TLS Encrypted SMTP / HTTPS)
             [ Donor's Inbox ]
      ("Application Received — Under Verification")
```

When an **Administrator** approves the applicant in the Dashboard:
```
 [ Administrator ] ──> Approvals Queue ──> Click "Approve & Grant Access"
                                                      │
                                                      ▼
                                       [ NestJS Admin Service ]
                                                      │
                                                      ├──> DB: status = 'ACTIVE', is_approved = true
                                                      └──> AWS SES ──> Donor Inbox ("Account Approved! Access Granted")
```

---

## 📋 Prerequisites

1. An **AWS Account** ([aws.amazon.com](https://aws.amazon.com/)).
2. An active email address or a custom domain you control.
3. Node.js & RedPulse project dependencies installed.

---

## 🛠️ Step 1: Open Amazon SES in the AWS Console

1. Log into your [AWS Management Console](https://console.aws.amazon.com/).
2. In the top search bar, type **Amazon Simple Email Service** (or **SES**) and select it.
3. In the top-right corner, select your desired AWS Region:
   - For India: **Asia Pacific (Mumbai) — `ap-south-1`**
   - For US: **US East (N. Virginia) — `us-east-1`**

---

## ✉️ Step 2: Create and Verify Your Sender Identity

AWS requires verifying identities (either an email address or an entire domain) before sending emails.

### Option A: Verify a Single Email Address (Fastest — 2 Minutes)
Use this option if you don't have a custom domain:
1. In the SES Console left sidebar, click **Configuration** ➔ **Identities**.
2. Click the orange **Create identity** button.
3. Select **Email address**.
4. Enter your email (e.g., `your-hospital-admin@gmail.com` or `notifications@yourdomain.com`).
5. Click **Create identity**.
6. Check your inbox for a verification email from `Amazon Web Services`.
7. Click the verification link in the email.
8. Return to the AWS Console: the status will change to **Verified** (Green).

### Option B: Verify a Custom Domain (Recommended for Production)
1. In **Identities**, click **Create identity** and choose **Domain**.
2. Enter your domain (e.g., `redpulse.org` or `yourdomain.com`).
3. Check **Easy DKIM** and click **Create identity**.
4. Add the 3 generated CNAME records to your domain DNS provider (Route 53, GoDaddy, Cloudflare, etc.).
5. Once DNS propagates, status will change to **Verified**.

---

## ⚠️ Step 3: Understanding AWS SES Sandbox Mode

Every new AWS SES account starts in the **Sandbox Environment** by default.
In sandbox mode:
- You can send emails **only to verified identities** (both sender AND recipient must be verified in AWS SES).
- You can send up to 200 emails per 24-hour period at 1 email per second.

### Testing in Sandbox Mode:
1. Under **Identities**, click **Create identity** and verify the **recipient email address** you want to test with (e.g., your own personal email).
2. Or set `SES_SANDBOX_OVERRIDE_EMAIL` in `.env` to route all test emails to your single verified address.

### Moving to Production Mode (Optional):
1. In the SES Console, click **Account dashboard** in the left sidebar.
2. In the banner at the top, click **Request production access**.
3. Fill out the use case description:
   - Mail type: *Transactional*
   - Website URL: *Your project URL or GitHub repo*
   - Description: *"Emergency blood bank coordination platform sending real-time donor registration confirmations, administrator approval notices, and urgent hospital alerts to opted-in volunteers."*
4. AWS typically approves production access within 12–24 hours.

---

## 🔑 Step 4: Create an IAM User for RedPulse API

To allow RedPulse to call AWS SES, create an IAM user with programmatic credentials:

1. In the AWS Console search bar, search for **IAM** (Identity and Access Management).
2. In the left navigation, click **Users** ➔ **Create user**.
3. Enter username: `redpulse-ses-mailer`. Click **Next**.
4. Under **Set permissions**, select **Attach policies directly**.
5. Search for and select: `AmazonSESFullAccess` (or create a custom inline policy with `ses:SendEmail` and `ses:SendRawEmail`).
6. Click **Next** ➔ **Create user**.
7. Click on the newly created user (`redpulse-ses-mailer`).
8. Go to the **Security credentials** tab.
9. Scroll to **Access keys** and click **Create access key**.
10. Select **Application running outside AWS** ➔ Click **Next** ➔ Click **Create access key**.
11. **Copy both values immediately**:
    - **Access Key ID** (e.g., `AKIAIOSFODNN7EXAMPLE`)
    - **Secret Access Key** (e.g., `wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY`)

---

## ⚙️ Step 5: Configure RedPulse Environment Variables

Open `c:\Users\dundi\OneDrive\Desktop\expo\redpulse\.env` and configure the AWS SES section:

```env
# =============================================
# AWS SES Cloud Configuration
# =============================================
# AWS Region where your SES identity was created (e.g. ap-south-1 or us-east-1)
SES_REGION=us-east-1

# Your verified sender email address created in Step 2
MAIL_FROM=notifications@yourdomain.com

# IAM Access credentials generated in Step 4
SES_ACCESS_KEY=AKIAXXXXXXXXXXXXXXXX
SES_SECRET_KEY=XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX

# In Sandbox Mode: Route test emails to your verified personal inbox
SES_SANDBOX_OVERRIDE_EMAIL=your-verified-recipient@gmail.com

# Whitelist allowed recipients ('*' allows any verified address)
EMAIL_WHITELIST=*
```

> **Note**: If `SES_ACCESS_KEY` is left as default or empty, RedPulse automatically runs in **Development Simulator Mode**, logging email payloads and delivery previews directly to the console so development continues smoothly without AWS errors.

---

## 🧪 Step 6: Verifying the Complete Workflow

### 1. Start the Services
```bash
# Terminal 1 — Database
docker compose up -d

# Terminal 2 — NestJS Core API
cd services/core-api
npm run start:dev

# Terminal 3 — React Dashboard
cd apps/web-dashboard
npm run dev
```

### 2. Test Donor Registration Flow
1. Open the dashboard at `http://localhost:5173`.
2. Click **Create an account**.
3. Choose **🩸 Donor / Volunteer**.
4. Fill in: Name, Email, Phone, Blood Group (e.g., `O+`), City, Address.
5. Click **Complete Registration**.
6. **Result**:
   - The user sees the confirmation banner: `⏳ Request Submitted for Admin Review`.
   - Backend dispatches the **Application Received** email via AWS SES.
   - If user attempts to log in immediately, access is blocked with a 403 status explanation.

### 3. Test Administrator Approval Flow
1. Log in as an Administrator (`cityhosp@demo.com` or switch role to `👑 Admin`).
2. Navigate to **Pending Approvals** in the sidebar (shows badge with count of pending applicants).
3. Review the applicant's name, email, phone, blood group, address, and coordinates.
4. Click **✅ Approve & Grant Access**.
5. **Result**:
   - Applicant status is updated to `ACTIVE` and `is_approved = true`.
   - Backend immediately dispatches the **✅ Account Approved! Access Granted** email via AWS SES.
   - The donor can now log in and access the **Volunteer Hub**!
