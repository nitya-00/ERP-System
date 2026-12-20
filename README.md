# School ERP

School ERP is a role-based school management system for running the daily
academic, administrative, financial, and communication work of a school. It
provides separate portals for administrators, teachers, and parents so
each person sees only the information and actions relevant to them.

The current product is a React frontend with realistic local demo data. A Node.js
and Express backend workspace has been added as the foundation for the next phases;
the frontend does **not** call a live database or API yet.

## What the project manages

- Student records, guardians, admissions, class and section placement
- Teacher records, class-teacher assignment, subjects, and timetables
- Daily attendance and attendance summaries
- Exams, marks, results, and report-card data
- Fee collection, payment status, and receipts
- Notices and notifications for the correct school audience
- School-wide reports and operational dashboard information

## User portals and features

### Administrator portal

The administrator manages the school as a whole.

| Area | Administrator capabilities |
| --- | --- |
| Dashboard | View school-level student, teacher, attendance, fee collection, class, and notice summaries. |
| Admissions | Review applications, approve or reject them, and convert approved applicants into students. |
| Students | Search and view student records; create and maintain enrolment information. |
| Teachers & classes | View teachers, assign class teachers, and manage class/section setup. |
| Fees | View payment records, paid/pending/overdue status, record payments, and generate receipts. |
| Exams & results | Create and manage exam setup, view marks, and monitor results. |
| Reports | Review academic, attendance, student, and financial reporting information. |
| Notices | Publish school, class, section, parent, or teacher notices; optionally send notifications. |
| Notifications | Review and manage the administrator's notifications. |

### Teacher portal

The teacher works only with their assigned classes and teaching responsibilities.

| Area | Teacher capabilities |
| --- | --- |
| Dashboard | See assigned-class summaries, upcoming work, and recent school communication. |
| My Classes | Open classes assigned to the teacher and view enrolled students. |
| Attendance | Take and update the daily attendance register for assigned classes. |
| Marks | Enter and save marks for the teacher's assigned class, subject, and exam. |
| Timetable | View the teacher's timetable and teaching periods. |
| Notices | Read notices intended for teachers and permitted school/class communications. |
| Notifications | View teacher-specific alerts, reminders, and updates. |

Teachers must never be able to access a class or subject that has not been
assigned to them.

### Parent portal

The parent portal is centred on the children linked to that parent account.

| Area | Parent capabilities |
| --- | --- |
| My Children | View profiles and key information for linked children. |
| Attendance | Review each linked child's attendance record and summary. |
| Fees | Review invoices, payment status, due amounts, receipts, and payment history for linked children. |
| Results | View published examination marks and results for linked children. |
| Notices | Read notices sent to parents, the child's class, section, or the whole school. |
| Notifications | View reminders and alerts relevant to the parent or their children. |

A parent must only be able to access records for children explicitly linked to
their account.

### Students

Students do not get their own ERP login. Every student is a record linked to
their guardian's account, and parents review attendance, results, fees, and
notices for their own children. The ERP therefore has exactly three portal
roles: `ADMIN`, `TEACHER`, and `PARENT`.

## Access and privacy rules

The system is role-based, but role checks are only the first layer:

- Administrators can manage school-wide data according to their assigned
  administrative permissions.
- Teachers are additionally checked against their assigned classes and subjects.
- Parents are additionally checked against guardian-to-student links.
- Financial activity, admission decisions, attendance changes, marks publication,
  and other sensitive changes should create audit records in the backend.
- Fee amounts have a privacy control in the current interface.

## Technology and workspace layout

```
ERP System/
  frontend/                 React 19 + TypeScript + Vite user interface
    src/
      pages/                Admin, teacher, and parent screens
      components/           Shared UI and application layout
      store/                Current local application state
      data/                 Current demo data
  backend/                  Node.js + Express API foundation
    src/
      common/               Roles, middleware, errors, shared helpers
      config/               Environment configuration
      database/             Future database connection, migrations, and seeds
      modules/              Feature modules and role-specific portal APIs
```

### Frontend

The frontend is built with React, TypeScript, React Router, and Vite. It currently
uses browser local storage and seeded data to demonstrate the full user flows.

### Backend

The backend uses Node.js and Express and follows a modular-monolith design: one
API service, a PostgreSQL database, and separate modules for each school domain.
Feature modules will contain their routes, controllers, services, validation, and
database repositories. Role portal modules will compose only the data appropriate
for admin, teacher, and parent dashboards.

See [backend/README.md](backend/README.md) for the backend folder structure and
implementation boundaries.

The complete architecture and product context is preserved in
[sources/project-context.md](sources/project-context.md). It is the reference to
consult before making future backend decisions.

## Run the frontend

```bash
cd frontend
npm install
npm run dev
```

To create a production build:

```bash
cd frontend
npm run build
```

## Backend status and next phases

The backend foundation and identity layer are implemented: Express, TypeScript,
versioned `/api/v1` routing, configuration validation, structured logging,
request IDs, CORS, Helmet, rate limiting, Prisma client generation, Supabase JWT
verification, ERP users/roles/permissions, and `GET /api/v1/auth/me`.
`GET /health` and `GET /api/v1` are available locally.

The database is live: all seven Prisma migrations have been applied to the
`erp` schema of the configured Supabase database (shared with another
application, whose tables stay untouched in `public`) and the catalogue is
seeded — The New Horizon Academy and Technology Center, the active 2026-27
academic year, 11 classes, 16 sections, 8 provisional subjects, and all 19
permissions. Secrets remain only in local environment files and are not stored
in this repository. Feature APIs cover academic setup, teacher records with
assignments, students with guardians and enrolments, daily attendance,
admissions, exams with published results, fees with invoices and partial
payments, and targeted notices with an in-app notification inbox; ERP users are
provisioned with `npm run provision` once `SUPABASE_SERVICE_ROLE_KEY` is set.

The recommended small implementation sequence is:

1. ~~Add protected admin APIs for the existing school setup~~ (done: `/api/v1/academics`), then
   provision the first ERP users and role assignments
   (`npm run provision` — needs `SUPABASE_SERVICE_ROLE_KEY` in `backend/.env`).
2. ~~Add teachers, class-teacher/subject-teacher assignments~~ (done:
   `/api/v1/teachers`, including `POST /:id/login` for teacher portal accounts);
   final class-wise subject mappings still wait on the school's confirmation.
3. ~~Add read-only student profiles with ownership checks for every role~~
   (done: `/api/v1/students`, `/api/v1/children`, `/api/v1/guardians`, with the
   `canViewStudent` scope rule and its authorization tests).
4. Move admissions, attendance, fees, and exams one feature at a time from mock
   data to API-backed data. All four are done on the backend
   (`/api/v1/attendance`, `/api/v1/admissions`, `/api/v1/exams` with
   `/api/v1/results/children`, and `/api/v1/fees` with `/api/v1/fees/children`);
   what remains is wiring the frontend to them.
5. ~~Add audit logging, file storage, notifications, reporting exports, and payment
   provider integration only when their earlier dependencies are stable~~
   (audit logging, in-app notifications — `/api/v1/notices` with
   `ALL`/`ROLE`/`CLASS`/`SECTION` targeting plus `/api/v1/notifications` — and
   CSV exports (`/api/v1/reports/{students,attendance,fees,results}`,
   admin-only, formula-injection-safe, with a defaulters view) are done; file
   storage and payment providers remain).
6. ~~Security hardening: audit, authorization tests, rate limits, privacy
   review~~ (done: audit events and per-role authorization tests landed with
   the feature slices; the identity surface now has its own 20/15min rate
   limit beside the general 300/15min one, malformed JSON answers `400`
   without echoing parser detail, and `tests/integration/security.test.ts`
   proves no response leaks stack traces or token internals). Backups remain
   an infrastructure task rather than a code one.

## Current limitations

- Frontend records are demo data, persisted locally in the browser — the
  feature APIs exist but the screens are not wired to them yet.
- Supabase credentials remain local and are never committed. The database
  schema and school catalogue are live in the `erp` schema, but no ERP user
  accounts exist yet: `backend/.env` still needs this project's publishable
  key and `SUPABASE_SERVICE_ROLE_KEY`, and `npm run provision` must run before
  live sign-in works.
- File storage, reporting exports, and real payment-provider integration are not
  implemented yet.
