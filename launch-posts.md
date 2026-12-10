# Launch posts — ERP 2026 (Nandha Engineering College demo)

Verified on 2026-12-08. All copy below uses the real demo and working credentials.

## Confirmed facts

| Item | Value |
| --- | --- |
| Live demo | https://erp-2026-sandy.vercel.app/ |
| Backend (used by demo) | https://erp-2026-p7x9.onrender.com/api |
| Branding | Nandha Engineering College — **kept on purpose** for the demo |
| Student | `student@demo.com` / `Demo@123` → `/student-dashboard` ✅ verified |
| Faculty | `faculty@demo.com` / `Demo@123` → `/faculty-dashboard` ✅ verified |
| HOD | `hod@demo.com` / `Demo@123` → `/hod-dashboard` ✅ verified |
| Admin | not public — keep it that way |
| Code | https://github.com/saimahe82-cmd/ERP_2026 (**confirm this is the repo you want public**; the other remote is `harshinihh8164419-netizen/ERP-project`) |

## Before you post (do these in order)

1. **Push everything, then verify the demo page.** Done locally: LICENSE (MIT), rewritten README with demo credentials and setup docs, `backend/.env.example`, `frontend/.env.example`, four real screenshots in `docs/screenshots/`, and a "Live demo — no signup needed" credentials panel in `frontend/src/pages/Welcome.jsx`. None of it is on Vercel yet:
   ```powershell
   git add -A
   git commit -m "Prepare open-source launch: license, docs, demo credentials, screenshots"
   git push erp2026 HEAD
   ```
   Then reload https://erp-2026-sandy.vercel.app/ and confirm the credentials table appears on the welcome page.
2. **Add two more screenshots before PH/Uneed** (optional but useful): a leave/OD application form and the faculty approval modal with bulk select. The four captured so far are welcome, student dashboard, faculty dashboard and HOD dashboard.
3. **Get a square logo (512px+) and a 20–40s GIF** for Product Hunt and Uneed. The current logo is `frontend/src/assets/nec-logo.jpeg`.
4. **Position it honestly:** this is a real ERP deployed for Nandha Engineering College, released open source so other departments/institutions can self-host it. Do not claim generic multi-tenant SaaS — it isn't.
5. **Community etiquette:** HN — no upvote requests, reply to every comment. Uneed — intro yourself before posting the product, no DM spam, English. IH — disclose it's yours and say it's early. PH — schedule 1–3 days ahead, launch 12:01 AM PT, be online all day.
6. **Suggested order:** Uneed submit → PH schedule → HN (weekday 8–10 AM PT) → IH → Reddit.

---

## 1. Reddit — r/SideProject

**Title:** I built an open-source ERP for a college department — role-based dashboards, leave/OD approvals and an actual audit trail

**Body:**

> I've been building this for a few months and it's finally live. The demo is the real deployment for Nandha Engineering College: https://erp-2026-sandy.vercel.app/
>
> The problem: leave requests, on-duty assignments and approvals were living in a spreadsheet plus an email/chat thread. No audit trail, nobody could tell who approved what, and chasing a request meant pinging three people.
>
> What it does: separate portals for students, faculty, HOD and admins. Students apply for leave/OD; faculty approve or reject with bulk actions; HOD sees department-wide requests and member lists with CSV export; admins manage users and see stats by role/department. Also notifications, password resets by email, PDF downloads, and an AI profile-analysis page for students.
>
> Stack: Node + Express + MongoDB, React on the frontend. The part I spent the most time on wasn't features, it was auth: shared per-IP rate limits on the login endpoints, a separate JWT secret and token for admin routes so a student token can never reach them, reset tokens stored only as SHA-256 hashes, constant-time credential comparison, and proxy-aware client IPs so the rate limits work behind a reverse proxy.
>
> It's free and open source: https://github.com/saimahe82-cmd/ERP_2026
>
> There's no signup — three shared demo accounts are listed on the landing page:
> - Student: `student@demo.com`
> - Faculty: `faculty@demo.com`
> - HOD: `hod@demo.com`
> - Password for all: `Demo@123`
>
> This is early and definitely not polished. I'd love honest feedback: if you run a department or small team, what would make you trust software like this with real data? And what would you need before self-hosting it?
>
> Happy to answer questions about the code or the mistakes I made.

---

## 2. Product Hunt

**Name:** ERP 2026

**Tagline** (≤60 chars, pick one):
- `Open-source ERP for departments stuck in approval spreadsheets`
- `Role-based ERP for leave, duty and approvals — self-hostable`

**Description** (≤260 chars):

> ERP 2026 replaces approval spreadsheets with role-based portals for students, faculty, department heads and admins: leave and duty requests, bulk approvals, notifications and CSV exports. Open source, with a live college demo.

**Maker's first comment:**

> Hey Product Hunt — I built ERP 2026 for a college department that was tracking every leave and on-duty approval in a spreadsheet and an email thread. Requests got lost, there was no audit trail, and month-end reporting meant manually copying rows.
>
> **Who it's for:** departments, offices and small institutions that need role-based request/approval workflows but can't justify a six-figure ERP or per-seat SaaS pricing. The live demo is our real deployment for Nandha Engineering College.
>
> **What's different:** it's open source and self-hostable, and we treated security as a feature — separate JWT secrets for admin vs. regular users, reset tokens stored only as hashes, per-endpoint rate limits, and proxy-aware IPs so those limits actually work in production.
>
> **Where we are:** early. Core workflows work; docs and onboarding still need work. The demo needs no signup — three shared role accounts are listed on the landing page.
>
> The thing I most want to hear today: if you were evaluating this for your own department, what would be the first blocker?
>
> Demo: https://erp-2026-sandy.vercel.app/ · Code: https://github.com/saimahe82-cmd/ERP_2026

**Tags:** `Open Source`, `Productivity`, `Education` (max 3)

---

## 3. Hacker News — Show HN

**Title:** Show HN: ERP 2026 – open-source college ERP with role-based approvals

**Body:**

> I built ERP 2026, a self-hostable ERP that replaces the spreadsheets and email threads used for leave, on-duty and internal approvals in a college department. It's deployed for Nandha Engineering College and released under an open-source license.
>
> Demo: https://erp-2026-sandy.vercel.app/
> Code: https://github.com/saimahe82-cmd/ERP_2026
>
> The demo has read-only shared accounts so you can try it without signing up: `student@demo.com`, `faculty@demo.com`, `hod@demo.com`, password `Demo@123`.
>
> What it does: separate portals for students, faculty, HOD and admins; leave and on-duty request flows with bulk approve/reject; department-wide request lists with CSV export; notifications; email-based password reset; PDF downloads; and user management with stats by role and department.
>
> The part I care most about is the auth layer, because that's where systems like this usually fail:
>
> - Login is split across three endpoints with per-role limits sharing one bucket (10 per 15 min per IP, successful logins excluded).
> - Admin auth uses a separate JWT secret and an independent token, so a regular user JWT can never reach admin routes; credentials are compared with `crypto.timingSafeEqual`.
> - Forgot-password returns the same generic response for known and unknown addresses. Only a SHA-256 hash of the reset token is stored, so a database dump can't be replayed.
> - All limits live in one policy file. `X-Forwarded-For` is ignored by default and only trusted via `TRUST_PROXY`, so direct clients can't spoof an IP to dodge the limits.
> - Production fails loudly if MongoDB is unreachable — there's no silent in-memory fallback.
>
> Stack: Node/Express, MongoDB Atlas, React, SMTP email.
>
> I'd especially like critique on the auth design: is a separate admin JWT secret the right call versus one token with role claims? And what would you need before trusting this with real student data?
>
> I'm around all day to answer questions.

*Show HN rules: non-trivial, personally built, something people can try, you present in the thread. No asking friends to upvote.*

---

## 4. Indie Hackers

**Title:** I built an open-source ERP to kill the approval spreadsheet — here's what I got right and wrong

**Body:**

> Disclosure up front: I built this, nobody is paying me to post it, and there's no revenue. It's open source.
>
> **Status:** early. Running as the real internal system for one college department, with a public demo.
>
> I started building ERP 2026 because a department I know was tracking leave requests, duty assignments and approvals in a spreadsheet plus an email thread. No audit trail, no clear owner, and reporting meant manually copying rows.
>
> The obvious move was to build features. I did the opposite for the first few weeks and worked on the boring security parts instead:
>
> - Separate JWT secrets and tokens for admin vs. regular users, so a student token can never reach admin routes
> - Reset tokens stored only as hashes and generic responses so you can't enumerate accounts
> - Rate limits per endpoint consolidated into one policy file
> - Proxy-aware IPs, because behind nginx or Render every request otherwise looks like it comes from the same address
>
> That was the right call for trust, but it meant I delayed the things users actually see. The docs are still thin, there's no multi-tenancy, and setup requires knowing your way around env vars. Those are next.
>
> **Specific feedback I'm looking for:**
>
> 1. Would you self-host this, or only consider a hosted version?
> 2. Which workflow should I build next — expenses, attendance, inventory, or something else?
> 3. What would make you trust it with real student/employee data?
>
> Demo (no signup, credentials on the landing page): https://erp-2026-sandy.vercel.app/
> Code: https://github.com/saimahe82-cmd/ERP_2026
>
> I'll be in the comments.

---

## 5. Uneed (uneed.best)

**First, a community intro post** (Uneed says don't make the product your first post):

> Hey Uneed community — I'm a maker building open-source tools for internal workflows. I've been reading here a while and figured I should introduce myself before sharing anything. Most of my time lately has gone into auth and rate-limiting details that nobody sees until they break. Looking forward to seeing what everyone's building.

**Product submission:**

- **Name:** ERP 2026
- **Tagline:** `Open-source ERP for departments stuck in approval spreadsheets`
- **URL:** https://erp-2026-sandy.vercel.app/
- **Description:**

> Departments still run leave requests, duty assignments and approvals through spreadsheets and email threads. ERP 2026 puts those workflows in one place: role-based portals for students, faculty, HODs and admins, request and bulk-approval flows, notifications and CSV exports. It's open source and self-hostable, with a live demo of a real college deployment.

- **Category:** Business / Education / Productivity
- **Pricing:** Free / Open source
- **Assets:** logo + screenshots from the checklist

**Maker comment:**

> Hi Uneed — I built ERP 2026 for a department that was tracking every leave and duty approval in a spreadsheet. It grew into a self-hostable ERP with separate portals for students, faculty, HODs and admins.
>
> It's early and open source. The auth layer is the part I'm proudest of: separate admin credentials with their own JWT secret, hashed reset tokens, per-endpoint rate limits and proxy-aware IPs. The docs are the part I'm least proud of and I'm fixing them now.
>
> The demo needs no signup — three shared role accounts are listed on the landing page: https://erp-2026-sandy.vercel.app/
>
> I'd love to know: if you were evaluating this for your own team or department, what would be the first blocker?
>
> Code: https://github.com/saimahe82-cmd/ERP_2026

---

## What to expect / how to handle it

- **HN:** expect skepticism about a college-specific tool; answer honestly about what's generic and what isn't. No marketing words, no upvote requests.
- **Reddit:** the post needs a story and a question. Don't cross-post the same text to other subs the same day.
- **PH:** vague taglines underperform; be online all launch day and reply to every comment.
- **IH:** "early, no revenue" is credible. The three questions are the point of the post.
- **Uneed:** English only, no AI filler, no DM spam; submit early because of the queue.
