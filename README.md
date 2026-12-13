# ERP 2026

An open-source, full-stack ERP built for a college department and released so other departments and institutions can self-host it. It replaces approval spreadsheets and email threads with role-based portals, an audit trail and reporting.

**Live demo:** https://erp-2026-sandy.vercel.app/ — no signup required.

| Role | Demo login | Password |
| --- | --- | --- |
| Student | `student.demo@nec.edu` | `Student@123` |
| Faculty | `faculty.demo@nec.edu` | `Faculty@123` |
| HOD | `hod.demo@nec.edu` | `Hod@12345` |

These match `backend/scripts/seedDemoUsers.js` (`npm run seed:demo` in `backend`).

The demo is the real deployment for Nandha Engineering College. The three accounts are shared and read-only in spirit — please don't change account settings.

## Screenshots

![Welcome](docs/screenshots/00-welcome.png)
![Student dashboard](docs/screenshots/01-student-dashboard.png)
![Faculty dashboard](docs/screenshots/02-faculty-dashboard.png)
![HOD dashboard](docs/screenshots/03-hod-dashboard.png)

## Features

- **Student portal** — leave and on-duty applications, request history, leave balance, profile insights
- **Faculty portal** — manage students/proctees, review and bulk approve/reject requests, student detail modals, notifications
- **HOD portal** — department-wide student and faculty requests, member lists with year/department filters and CSV export
- **Admin panel** — stats by role and department, user management, CSV export, brute-force protection
- **Platform** — role-scoped access, email password resets, PDF downloads, rate-limited endpoints

## Tech stack

- Backend: Node.js, Express, MongoDB (Mongoose), JWT, bcrypt, Nodemailer, multer
- Frontend: React 18, React Router, plain CSS
- Deployed demo: Vercel (frontend) + Render (backend) + MongoDB Atlas

## Local setup

```powershell
# Backend
cd backend
npm install
copy .env.example .env   # then edit with real values
node server.js           # http://localhost:5000

# Frontend (new terminal)
cd frontend
npm install
copy .env.example .env.local   # REACT_APP_API_URL should point to the backend /api
npm start                # http://localhost:3000
```

The server needs a database: set `MONGODB_URI`, or set `USE_LOCAL_MONGO=true` to use the persistent store in `backend/data/mongo-data` (useful on demo machines with no MongoDB service). `JWT_SECRET` is required; admin routes additionally require `JWT_ADMIN_SECRET` and return 503 without it. Email-based password reset requires `SMTP_HOST`, `SMTP_USER` and `SMTP_PASS`.

## Configuration

See `backend/.env.example` and `frontend/.env.example` for the full list. The important ones:

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `JWT_SECRET` | Signs regular user tokens |
| `JWT_ADMIN_SECRET` | Separate secret for admin tokens — a user token cannot reach admin routes |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | Bootstrap admin login |
| `FRONTEND_URL` | CORS origin and base URL in reset emails |
| `TRUST_PROXY` | Trust `X-Forwarded-For` behind Render/nginx; leave unset for a directly exposed server |
| `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS` | Password-reset email delivery |
| `REACT_APP_API_URL` | Backend API URL baked into the frontend build |

## Tests

```powershell
cd backend
npm test        # node --test: approval status machine, department access, upload signatures, validation
```

`.github/workflows/ci.yml` runs the backend tests and a production frontend build on every push and pull request.

## Security notes

- Every upload is checked against the file's magic bytes, not just its extension or the browser-supplied MIME type; rejected files are deleted.
- Student records are scoped by assignment and department. Users without a department are denied department-wide views instead of seeing everyone.
- Login lockout is tracked per account **and** client IP, so one attacker cannot lock a user out.
- Internal errors return a generic message; details stay in the server log. 5xx responses never include `err.message`.
- Leave and OD approvals are written to an `AuditLog` collection (readable at `GET /api/admin/audit-logs`) instead of only stdout.
- Rotate `ADMIN_PASSWORD`, `JWT_SECRET` and `JWT_ADMIN_SECRET` before deploying, and never commit `backend/.env`.

## Deployment notes

- Build the frontend with `npm run build` and publish `frontend/build`.
- Set `REACT_APP_API_URL` **before** building — it is compiled into the bundle.
- Set `TRUST_PROXY=1` on Render/nginx so the login/forgot-password rate limiters see real client IPs.
- There is no Dockerfile or Procfile; the backend starts with `node server.js`.

## License

MIT — see [LICENSE](LICENSE).
