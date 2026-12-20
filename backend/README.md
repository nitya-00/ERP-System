# School ERP API

This workspace is the future source of truth for the School ERP. It uses a
TypeScript modular monolith: Express handles HTTP, Zod validates inputs, Prisma
accesses PostgreSQL, and each business domain owns its routes, controller,
service, schema, repository, and types.

## Structure

```text
src/
  app.ts, server.ts
  config/                    environment, database, structured logger
  common/                    constants, errors, types, utilities, validators
  middleware/                auth, authorization, errors, rate limits, request IDs
  modules/
    auth, users
    students, guardians, teachers
    academics, admissions, attendance
    exams, results, fees
    notices, notifications, reports, audit
  database/
    prisma/                  Prisma schema, migrations, seeds
    repositories/            shared persistence helpers only
tests/
  unit/ integration/ authorization/
```

Each module follows this pattern when implemented:

```text
module/
  module.routes.ts
  module.controller.ts
  module.service.ts
  module.schema.ts
  module.repository.ts
  module.types.ts
```

The API is domain-based (`/api/v1/students`, `/api/v1/attendance`,
`/api/v1/fees`), not a duplicated admin-only API. Dashboard endpoints can be
role-oriented, but data access remains scoped by domain and relationship.

## Role and scope requirements

- **Admin:** school-wide actions allowed by its permissions.
- **Teacher:** only assigned class/section/subject records via
  `TeacherAssignment`.
- **Parent:** only students joined through `GuardianStudent`.

Every request must pass authentication, role/permission checks, relationship
scope checks, and the relevant business rules. Controllers must never put Prisma
queries or authorization decisions directly in HTTP handlers.

## Commands

```bash
npm install
cp .env.example .env
npm run dev
```

## Database

The Supabase project's `postgres` database is **shared with another
application** whose tables live in `public`. The ERP therefore keeps all of its
tables in a dedicated **`erp`** schema:

- `DATABASE_URL` must keep `?schema=erp` — Prisma turns that into a session
  `search_path`, which is what routes every query (and every migration's
  unqualified DDL) into `erp` instead of `public`. Removing it would send the
  ERP's queries at the other application's tables.
- The Prisma schema uses the `multiSchema` preview: every model and enum is
  tagged `@@schema("erp")`, so generated SQL is schema-qualified and safe even
  if a connection ever comes up without the URL parameter.
- All seven migrations have been applied and the catalogue seeded
  (`npm run prisma:migrate:deploy && npm run prisma:seed`). The ERP's
  `_prisma_migrations` history lives in `erp` alongside the tables; the other
  application's history in `public` is untouched.

## Foundation and identity status

Phase 1 is complete locally:

- TypeScript Express bootstrap, versioned `/api/v1` routing, CORS, Helmet,
  request IDs, rate limiting, structured logging, standard responses, and
  centralized error handling are in place.
- Phase 2 adds Supabase JWT verification, ERP user/role/permission models,
  `GET /api/v1/auth/me`, authorization middleware, login-session audit events,
  and a Supabase-backed frontend sign-in flow. The frontend does not access
  school tables directly.
- `npm run build`, `npm test`, and `npm run prisma:generate` pass.

All seven migrations are applied and the catalogue is seeded: the school,
2026-27 academic year, 11 classes, 16 sections, 8 provisional subjects, and
all 19 permissions. No Supabase Auth users, ERP user records, teachers, or
teacher assignments exist yet — configure both `backend/.env` and
`frontend/.env` (Supabase URL, publishable key, service-role key) and run
`npm run provision` before using the live login flow. Read the complete product context in
[`../sources/project-context.md`](../sources/project-context.md).

## Provisioning ERP users

Authentication is useless until real accounts exist. `npm run provision`
creates the Supabase Auth user, the ERP `User` row, and the role assignment in
one step, and writes a `USER_PROVISIONED` audit event.

```bash
# first account (principal / administrator)
npm run provision -- create --email principal@school.edu --role ADMIN --name "Vandana Rao"

# inspect everything that has been provisioned
npm run provision -- list
```

| Option | Meaning |
| --- | --- |
| `--email` | required login address |
| `--role` | `ADMIN`, `TEACHER`, or `PARENT` (there is no student login role) |
| `--name` | display name shown in the portal |
| `--password` | initial password, minimum 8 characters; generated and printed when omitted |
| `--school` | school code, defaults to `NHATC` |

The script needs `SUPABASE_SERVICE_ROLE_KEY` in `backend/.env` next to the
existing `SUPABASE_URL`. It is server-only, never shipped to the browser, and
like every other secret it is not committed. If the auth user already exists it
is reused rather than duplicated, and re-running with a new password resets the
ERP row safely.

## Academic setup API

The first Phase 3 API slice is mounted at `/api/v1/academics`. Every route
requires a valid ERP session and the `ACADEMICS_MANAGE` permission, which is
currently assigned only to `ADMIN`.

- `GET /setup` — the school catalogue: academic years, classes with sections,
  subjects, and class-subject mappings.
- `POST` / `PATCH` academic years, classes, sections, and subjects — create or
  edit setup records. Set a class, section, or subject `status` to `INACTIVE`,
  or an academic year `status` to `CLOSED`, instead of deleting history.
- `PUT /class-subjects` — create or update a subject mapping for one class and
  academic year.

Teacher and parent catalogue routes are intentionally not exposed yet: they
must be scoped to actual teacher assignments and guardian-child enrolments.

## Teacher records and assignments API

Mounted at `/api/v1/teachers`. All routes require a valid ERP session; teacher
management additionally requires `TEACHERS_MANAGE`, and assignment changes
require `TEACHER_ASSIGNMENTS_MANAGE`. Both are currently `ADMIN` only, which the
authorization tests assert.

| Route | Purpose |
| --- | --- |
| `GET /` | list teachers, optional `?status=` and `?q=` search over name, employee number, and email |
| `POST /` | create a teacher; a duplicate employee number is a `409` |
| `GET /:id` | one teacher with their active assignments |
| `PATCH /:id` | update contact details, designation, status; duplicate employee number still rejected |
| `POST /:id/login` | create the teacher's portal login: Supabase Auth account, ERP user with the `TEACHER` role, and the `Teacher.userId` link |
| `POST /:id/assignments` | assign a teacher to a class, section, and subject for an academic year |
| `PATCH /assignments/:assignmentId` | change or deactivate an assignment |

Business rules enforced in the service layer:

- The academic year must exist and must not be `CLOSED`.
- The section must belong to the selected class.
- The subject must be mapped to that class for that academic year through
  `ClassSubject`, so nobody can teach a subject the class does not offer.
- One teacher can hold only one assignment for the same year/class/section/
  subject (`409` otherwise).
- A section has exactly one active class teacher per academic year: appointing
  another demotes the previous holder and audits the replacement.
- `POST /:id/login` is idempotent — repeating it for the same address returns
  the existing login instead of creating a second account, and it refuses to
  relink a teacher to a different address (`409`).

Assignment history is never deleted: use `status: "INACTIVE"` on the assignment
or `INACTIVE`/`ON_LEAVE` on the teacher.

## Students, guardians and enrolments API

The schema adds `Student`, `Guardian`, `GuardianStudent`, and `Enrollment`, with
the migration `20261220000000_students_guardians_enrollments`. It is applied,
and the permissions it needs (`ADMIN_STUDENT_VIEW`, `CHILDREN_VIEW_SELF`,
`ADMIN_ADMISSIONS_MANAGE`) are seeded, before calling these routes.

### `/api/v1/students`

| Route | Permission | Purpose |
| --- | --- | --- |
| `GET /` | `ADMIN_STUDENT_VIEW` | paginated search (`q`, `classId`, `sectionId`, `academicYearId`, `status`, `page`, `limit`); class and year filters match the *current* placement |
| `POST /` | `ADMIN_STUDENT_CREATE` | create a student, optionally with an enrolment and guardians in one transaction |
| `GET /:id` | scoped per student | see below |
| `PATCH /:id` | `ADMIN_STUDENT_UPDATE` | edit records; duplicate admission number is `409` |
| `POST /:id/enrollments` | `ADMIN_STUDENT_UPDATE` | place the student in a class/section for a year |
| `POST /:id/guardians` | `ADMIN_STUDENT_UPDATE` | link an existing guardian, or create and link a new one |
| `DELETE /:id/guardians/:guardianId` | `ADMIN_STUDENT_UPDATE` | unlink (audited; the guardian record itself is kept) |

### `/api/v1/children`

`GET /` with `CHILDREN_VIEW_SELF` returns a parent's own children, resolved only
through `GuardianStudent`.

### `/api/v1/guardians`

`GET /`, `POST /`, `PATCH /:id` for administrator management, plus
`POST /:id/login` (ADMIN only) which creates the parent-portal account: Supabase
Auth user, ERP user with the `PARENT` role, and the `Guardian.userId` link.

### Access rules

- A student read goes through one path: `canViewStudent`. Admins see their
  school, guardians see only linked children, and teachers see only students
  whose current section appears in their own active assignments.
- Anyone else receives the same `404` as a missing record, so ids cannot be
  probed, and the required authorization test proves teacher A cannot reach
  student B while parent A cannot reach child B.
- Responses are projected per role: a teacher receives the academic placement
  only — no address, phone, blood group, email, guardian or enrolment history —
  while a guardian receives the full record of their own child.
- A student holds at most one enrolment per academic year (database unique
  constraint). Moving to a later year adds a row and marks the old one
  `PROMOTED`; a class or section change inside the same year rewrites that
  year's row and writes an audit event with the previous values.

## Attendance API

Migration `20261220010000_attendance_sessions_records` adds `AttendanceSession`
(one register per section per day, enforced by a unique constraint) and
`AttendanceRecord` (one row per student per session).

| Route | Permission | Purpose |
| --- | --- | --- |
| `GET /api/v1/attendance/sessions` | scoped | registers, filtered by class/section/year/date range; teachers receive only their own sections |
| `GET /api/v1/attendance/sessions/:id` | scoped | one register with a calculated summary |
| `POST /api/v1/attendance/sessions` | `ATTENDANCE_CREATE` | take a register for a section and day |
| `PATCH /api/v1/attendance/sessions/:id` | `ATTENDANCE_UPDATE` | correct a register; its rows are replaced |
| `GET /api/v1/attendance/roster` | scoped | the section's students for a date, with anything already marked — the teacher's take-attendance screen |
| `GET /api/v1/attendance/children` | `ATTENDANCE_VIEW_SELF` | a parent's linked children with summaries and recent registers |

Rules enforced in the service:

- The actor must be an admin, or a teacher with an active assignment in that
  section (`403` otherwise).
- Every student in the register must have an active placement in that section
  for that academic year, and may appear only once.
- The date must fall inside the selected academic year; the section must belong
  to the class.
- Saving is transactional: the register and all of its rows commit together or
  roll back together, and each save writes an audit event with the summary.
- Summaries are always calculated from records (`PRESENT` + `LATE` over total,
  one decimal) — never read from a stored percentage.

## Admissions API

Migration `20261220020000_admission_applications` adds `AdmissionApplication`.
Every route needs the `ADMIN_ADMISSIONS_MANAGE` permission (admin only).

| Route | Purpose |
| --- | --- |
| `GET /api/v1/admissions` | paginated list with `status`, `academicYearId`, and `q` (applicant, application number, guardian) |
| `POST /api/v1/admissions` | open an enquiry or application; the number `ADM-YYYY-0001` is generated per school |
| `GET /api/v1/admissions/:id` | one application plus its `availableTransitions` |
| `PATCH /:id` | edit applicant, class, year, or guardian — refused once decided |
| `POST /:id/transition` | move along the lifecycle; only forward steps are allowed |
| `POST /:id/enrol` | approve → enrol: creates the student, guardian, links, and placement in one transaction |

The lifecycle lives in `admissions.lifecycle.ts` so it can be tested directly:
`ENQUIRY → APPLICATION → DOCUMENT_REVIEW → INTERVIEW → APPROVED | REJECTED`,
with rejection allowed at every stage before a decision. Skipping or reversing a
step is a `400` that lists the allowed next statuses. `ENROLLED` is reachable
only through the enrol endpoint, which requires a section of the applied-for
class and:

- creates the `Student` using the application number as the admission number;
- reuses an existing guardian with the same contact details instead of
  duplicating the person, links them as primary, and links any extra guardians
  supplied;
- creates the `Enrollment` for the application's academic year and class;
- sets the application to `ENROLLED` with the student id and a decision time.

Student, guardian, links, placement, and the application status commit together
or roll back together, and the enrolment writes an `ADMISSION_ENROLLED` audit
event.

## Exams and results API

Migration `20261220030000_exams_sheets_marks` adds `Exam`, `ExamSheet` (one
per exam per section per subject — exactly the shape a teacher assignment
covers), and `ExamMark`.

### `/api/v1/exams`

| Route | Permission | Purpose |
| --- | --- | --- |
| `GET /` | session | paginated exams; sheets are filtered to each viewer |
| `POST /`, `PATCH /:id` | `ADMIN_EXAMS_MANAGE` | exam setup; name unique per academic year (`409`) |
| `GET /:id`, `GET /:id/sheets` | session, scoped | a teacher only receives sheets they could mark |
| `POST /:id/sheets` | `ADMIN_EXAMS_MANAGE` | add a section+subject sheet; the subject must be taught in that class for the exam's year |
| `GET /sheets/:sheetId` | scoped | marks with grades, plus `pending` students not yet entered |
| `PUT /sheets/:sheetId/marks` | `MARKS_UPDATE` + scope | enter marks — `DRAFT` only, roster only, within `0…maxMarks` |
| `POST /sheets/:sheetId/transition` | workflow | move the sheet's status |

### `/api/v1/results/children`

`GET /` with `RESULT_VIEW_SELF`: a parent's published marks for their linked
children. Only sheets whose status reached `PUBLISHED` are ever collected.

### Workflow and grading

`exams.scope.ts` keeps both rules pure and unit tested:

- `DRAFT → SUBMITTED` (teacher or admin) `→ VERIFIED → PUBLISHED` (admin), with
  one step back `SUBMITTED → DRAFT` for corrections. Published sheets are
  final; each step stamps its own timestamp and writes an audit event.
- A teacher may only submit, and only sheets where their active assignment
  matches the sheet's section, subject, **and** academic year — anyone else
  gets the same `404` as a missing sheet.
- Grades derive from the mark and the sheet's own thresholds (`passMarks`
  decides pass/fail; percentage picks the `A+…E/F` band), so a threshold change
  cannot leave stale grades behind. Sheet summaries (entered, passed, failed,
  average) are always recomputed from marks, never stored.
- Marks entry replaces the sheet's rows transactionally: every student must be
  in the section's active roster for the exam's year, appear once, and stay
  within `0…maxMarks`.

## Fees API

Migration `20261220040000_fee_structures_invoices_payments` adds
`FeeStructure`/`FeeItem`, `Invoice`/`InvoiceItem`, and `Payment`.

Fees are never stored on a student. A structure holds labelled amounts per
academic year and class; generating invoices *copies* those amounts into
invoice items at that moment, so a later structure edit never rewrites
invoices already issued.

| Route | Permission | Purpose |
| --- | --- | --- |
| `GET/POST /api/v1/fees/structures`, `GET/PATCH /:id` | `ADMIN_FEES_MANAGE` | structures with labelled items; unique per year+class+name |
| `POST /:id/invoices` | `ADMIN_FEES_MANAGE` | invoice every actively-enrolled student in the class (or one `sectionId`); students already invoiced from this structure are skipped, so regenerating is safe |
| `GET /api/v1/fees/invoices` | session, scoped | list; a parent's request is always intersected with their linked children, whatever they pass in the query |
| `GET /api/v1/fees/invoices/:id` | scoped | invoice with derived `total`, `paid`, `balance`, `state` |
| `POST /:id/payments` | `ADMIN_FEES_MANAGE` | record a partial or full payment |
| `GET /api/v1/fees/children` | `FEE_VIEW_SELF` | a parent's own children's invoices |

### Money rules (`fees.scope.ts`, unit tested)

- `total`, `paid`, `balance`, and `state` are **always calculated** from items
  and payments — never stored, so an invoice cannot drift from its receipts.
- `state` is `UNPAID` → `PARTIALLY_PAID` → `PAID`, or `OVERDUE` once the due
  date has passed with anything outstanding; a paid invoice is never overdue.
- Payments must be positive and cannot exceed the balance: installments are
  fine, overpayment is a `400`, and a settled invoice accepts nothing more.
- The balance is re-read **inside** the payment transaction, so two clerks
  cannot both take the last installment.
- Receipt numbers (`RCP-YYYY-NNNN`) and invoice numbers (`INV-YYYY-NNNNN`) are
  derived from the highest existing number per school, not a count, so
  concurrent generation cannot mint duplicates; a caller-supplied receipt
  number that already exists is `409`.
- Reading an invoice follows the student rule: admins see the school,
  guardians only their linked children (`404` otherwise), teachers nothing.

## Notices and notifications API

Migration `20261220050000_notices_audiences_notifications` adds `Notice`,
`NoticeAudience`, and `Notification`.

| Route | Permission | Purpose |
| --- | --- | --- |
| `GET /api/v1/notices` | session, scoped | non-admins only receive `PUBLISHED` notices inside their window whose audience matches them |
| `GET /:id` | session, scoped | a notice outside your audiences is the usual `404` |
| `POST /`, `PATCH /:id` | `ADMIN_NOTICES_CREATE` | drafts; edits are refused once published |
| `POST /:id/publish` | `ADMIN_NOTICES_CREATE` | publish and fan out notifications |
| `POST /:id/archive` | `ADMIN_NOTICES_CREATE` | withdraw a published notice |
| `GET /api/v1/notifications` | session | own inbox, `?unread=true`, with `unreadCount` |
| `POST /api/v1/notifications/:id/read`, `/read-all` | session | mark read (own rows only) |

### Targeting (`notices.scope.ts`, unit tested)

A notice carries one or more audiences: `ALL`, `ROLE`, `CLASS`, or `SECTION`.
The same rule runs in two places — as a pure function for reads, and as its
SQL twin (`audienceWhere`) so list pagination stays exact:

- `ALL` reaches everyone; `ROLE` reaches holders of that role;
- `CLASS`/`SECTION` reaches the **teachers assigned** to it and the
  **guardians of students actively placed** in it — nobody else.
- Class and section ids are verified against the school at creation, so a
  typo'd audience cannot silently never match.
- A `DRAFT` or expired notice is invisible to non-admins; only staff see
  their own drafts.

### Publishing and the inbox

Publishing resolves every audience to concrete user ids (active users for
`ALL`, role members for `ROLE`, assigned teachers + linked guardians for
class/section) and creates one `Notification` per user with
`skipDuplicates`, so re-publishing never doubles an inbox. Notifications are
in-app read/unread records only for now — email, SMS, WhatsApp, and push are
later channels on the same rows.

## Reports API (CSV exports)

`/api/v1/reports` is admin-only (`authenticate` + `authorizeRoles("ADMIN")`)
because every export is school-wide data. Each route answers `text/csv` with a
`Content-Disposition` filename dated to the run (`students-2026-12-20.csv`)
instead of a JSON envelope.

| Route | Purpose |
| --- | --- |
| `GET /students` | roster with class, section, roll number, year, status; filter `classId`, `sectionId`, `academicYearId`, `status` |
| `GET /attendance` | per-student present/late/absent/excused counts and attendance % over `from`…`to` (required), for a year, optionally a class/section |
| `GET /fees` | every invoice with calculated total/paid/balance/state; `?view=defaulters` reports only overdue balances, worst-first with `Days Overdue` |
| `GET /results?examId=` | published marks with percentage, grade, PASS/FAIL; unpublished sheets are never exported |

`reports.scope.ts` holds the pure parts, unit tested:

- `toCsv`/`csvCell` implement RFC 4180 quoting (commas, quotes, newlines) and
  neutralize spreadsheet **formula injection** (`=`, `+`, `-`, `@` prefixes).
- `defaulters` derives days-overdue from the due date and balance from items
  minus payments — only invoices past due *with* a balance qualify, sorted
  most-overdue first.
- Attendance percentages recompute from records with the same `LATE counts`
  rule as the summaries.
- An attendance window ending before it starts is a `400`.

## Security hardening

- **Rate limits**: every `/api/v1` route allows 300 requests per 15 minutes,
  and the identity surface (`/api/v1/auth`) has its own much tighter budget of
  **20 per 15 minutes** — the general budget would still permit thousands of
  sign-in guesses an hour. Both answer the standard draft-8 `RateLimit`
  headers so a proxy can enforce them too.
- **Error privacy**: the handler answers unknown failures with a fixed
  `INTERNAL_ERROR` message and logs the real error server-side; stack traces
  never reach a response. Malformed JSON bodies (body-parser `SyntaxError`)
  are now a `400 VALIDATION_ERROR` instead of a `500`, and the parser's
  message — which can echo request bytes — is never echoed back.
- **Headers**: `helmet` on every response; CORS restricted to
  `FRONTEND_ORIGIN`.
- **Tests** (`tests/integration/security.test.ts`): proves the 21st identity
  request is `429` with the expected envelope, that malformed JSON returns
  `400` without echoing the payload, and that 404s and bad-token `401`s carry
  no `stack` or `jwt` internals.
