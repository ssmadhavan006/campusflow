# CampusFlow Production Hardening & UI Consolidation

* **Author**: Madhavan
* **Status**: Implemented & E2E Verified (Phase 1)
* **Date**: 2026-12-05
* **Last Updated**: 2026-12-06

--------------------------------------------------------------------------------

## Overview

CampusFlow is a campus event registration, ticketing, QR gate check-in, and On-Duty (OD, excused academic attendance for event participants) certificate application built on React and Express/Prisma/PostgreSQL. Core booking, seat-locking, manual payment-reference approval, and HMAC-signed QR pipelines are implemented on top of an uncommitted 86-file working-tree refactor, but the current UI retains marketing-template defaults and omits operational controls needed for college deployment.

This specification defines two coordinated tracks to prepare CampusFlow for production campus deployment:

1. **UI consolidation within the existing MUI v5 token system**: Keep React 18, Vite, React Router, `@mui/material` v5, `@emotion/*`, and `frontend/src/theme/createAppTheme.ts` / `tokens.ts`. Replace marketing-template chrome, split visual styles, raw database enum strings, partial Tamil localization, and nested-dialog organizer tables with unified MUI layouts, clear visual hierarchy, and plain-English copy.
2. **Production backend hardening on the existing stack**: Keep Express 4, Prisma 5, PostgreSQL, Socket.IO, Zod, and PDFKit, and close operational gaps—self-service password change and reset, optional Google OAuth in production, offline-capable QR retry queuing with online manual lookup, department-scoped HOD (Head of Department) authorization, on-demand numbered OD PDFs, `registrationDeadline`, and `.ics` calendar export. Payment system enhancements remain paused for a later phase.

--------------------------------------------------------------------------------

## The Problem

### UI and UX inconsistencies
* **Marketing facade over an internal tool**: `frontend/src/pages/LandingPage.tsx` renders alternating light, dark, and parchment hero tiles, promotional copy, a placeholder CSS `repeating-conic-gradient` checkerboard in place of a ticket QR, and footer links sending signed-out visitors to protected routes (`/organizer-dashboard`, `/create-event`, `/volunteer-scanner`, `/profile`).
* **Conflicting visual styles and prebuilt widget clutter**: `frontend/src/theme/tokens.ts` and `frontend/src/theme/createAppTheme.ts` define a single-accent, zero-elevation token system, yet dashboards (`StudentDashboard.tsx`, `OrganizerDashboard.tsx`, `AdminDashboard.tsx`) bypass it with inline bold `h4` headers, `"Welcome back, <name>!"` banners, multi-color `IconButton` rows (`warning`, `info`, `secondary`), and raw enum strings (`PENDING_APPROVAL`, `ATTENDANCE_VERIFIED`, `REGISTRATION_CLOSED`). `Html5QrcodeScanner` also injects an unstyled prebuilt camera widget with fixed controls.
* **Nested-dialog organizer workflows**: `OrganizerDashboard.tsx` packs up to 10 action triggers into a 9-column table and routes management tasks through 7 separate dialogs (`RegistrantsDialog`, `AttendanceDialog`, `EventPeopleDialog` x2, `AnalyticsDialog`, `AnnouncementsDialog`, `ConfirmationDialog`).
* **Partial localization**: `frontend/src/context/LanguageContext.tsx` translates 37 navigation and filter labels between English and Tamil while leaving forms, dashboards, status badges, and error messages hardcoded in English.

### Operational gaps in campus deployment
* **Account dead ends**: `backend/src/modules/auth/auth.router.ts` exposes registration, login, Google login, logout, refresh, and `/me`, with no password change and no forgot/reset password flow. `backend/src/config/env.ts` also aborts production startup if `GOOGLE_CLIENT_ID` is unset, blocking email/password-only deployments, and `backend/src/utils/googleAuth.ts` hardcodes `'SRM Student'` as a fallback display name.
* **Gate check-in lacks offline retry and manual fallback**: `frontend/src/pages/volunteer/VolunteerScanner.tsx` fails whenever a request lacks network (`"No connection. Check-in needs network access"`), offers no manual roll-number or email lookup when a student's screen is unreadable, and provides no active event selector.
* **Unscoped HOD access and missing OD metadata**: `EventsService` and `backend/src/domain/authz.ts` grant `Role.HOD` global access across all clubs and departments, and `EventsService.getEvents` exposes `revenueCollected` and `revenuePending` to non-manager roles. `ODLetter` records in `backend/prisma/schema.prisma` also lack sequential institutional reference numbers, academic term metadata, and explicit revocation reasons, and individual OD PDFs are stored eagerly on disk (`ODLetter.filePath`) instead of rendering on demand like consolidated OD PDFs.
* **Missing scheduling controls**: `Event` records lack a registration cutoff timestamp (`registrationDeadline`) separate from event start time (`date`), event categories, and `.ics` calendar downloads.

--------------------------------------------------------------------------------

## Goals

* **Consistent English UI inside MUI v5**: Enforce `frontend/src/theme/createAppTheme.ts` and `tokens.ts` across all dashboards, replace `LandingPage.tsx` with an auth-first campus portal, map all status enums to human-readable labels, replace the prebuilt `Html5QrcodeScanner` box with a custom `Html5Qrcode` view, and remove `LanguageContext.tsx`.
* **Single-workspace event management**: Replace nested organizer table dialogs with a dedicated `/organizer/events/:id/*` workspace for lifecycle actions, registrants, existing payment-reference review, live attendance, volunteers, co-hosts, announcements, and CSV exports.
* **Self-service account recovery and flexible auth**: Support authenticated password change (rotating the caller's active refresh cookie safely), time-limited email password reset (including for Google-created accounts with no prior password), non-fatal `GOOGLE_CLIENT_ID` configuration in production, and removal of hardcoded institution fallback strings.
* **Resilient gate check-in**: Allow authorized scanners to choose their active event, use a custom `Html5Qrcode` camera stream, perform online manual roll-number/email check-ins, and queue offline `qrToken` scans locally for idempotent batch sync before OD issuance.
* **Department-scoped HOD authorization and on-demand numbered ODs**: Enforce department/club boundaries for `Role.HOD` across reads and mutations in `domain/authz.ts`, allocate sequential institutional OD reference numbers transactionally, render individual OD PDFs on demand from `ODLetter` records, record bounded revocation reasons, add `registrationDeadline` + `.ics` export, and lock background sweeps with PostgreSQL advisory locks.

--------------------------------------------------------------------------------

## Non-Goals

* **Payment system changes (paused)**: Payment gateway integration, per-club UPI/bank configuration, receipt uploads, and refund workflows are deferred to a later phase. Existing manual reference submission and organizer approval stay unchanged.
* **Backend framework rewrite**: Migrating away from Express 4, Prisma 5, PostgreSQL, or Socket.IO is out of scope.
* **Multi-instance Redis / external broker clustering**: Introducing Redis or BullMQ into `docker-compose.yml` is out of scope for this single-campus release; PostgreSQL advisory locks cover replica-safe sweep coordination.
* **S3 / object storage migration**: Single-instance `docker-compose.yml` mounts `shared_uploads:/app/uploads`; adding an S3 provider is deferred, and removing eager OD PDF storage leaves only uploaded event posters on `DiskStorageService`.
* **Email verification gating**: `User.isVerified` remains non-blocking and unused; adding `verify-email` / `resend-verification` endpoints is deferred until an explicit requirement defines what verification gates.
* **Frontend UI library rewrite**: Replacing `@mui/material` v5, `@emotion/*`, or `recharts` with Tailwind CSS + Radix primitives is out of scope; `createAppTheme.ts` already implements `tokens.ts` and the UI flaws are information-architecture, layout, and copy issues.
* **Native mobile apps and automated OD sign-off**: Native wrappers are out of scope, and advancing events past `COMPLETED` into `ATTENDANCE_VERIFIED` or `OD_GENERATED` remains a manual HOD/Admin action.

--------------------------------------------------------------------------------

## Critical User Journeys (CUJs)

### CUJ 1: Guest previews events or verifies an OD letter from `/`
* **Given**: An unauthenticated visitor opens `/`.
* **When**: The visitor inspects the upcoming public event feed, enters a certificate verification ID into the lookup field, or signs in via email/password (or Google when configured).
* **Then**: Public event summaries (`GET /api/events/public`) render without exposing private drafts or revenue metrics, verification lookups route to `/verify/:verificationId`, and signed-in users redirect via `getDefaultDashboardPath(user.role)`.

### CUJ 2: Student registers and exports an event to calendar
* **Given**: An authenticated student is browsing upcoming department events.
* **When**: The student registers before `registrationDeadline`, submits a manual payment reference if the event is paid, and clicks "Add to Calendar".
* **Then**: The registration transitions to `ACTIVE` (or `PENDING` awaiting reference verification), the browser downloads an `.ics` calendar file with venue and start/end timing (`date` + `duration` in minutes), and the signed QR ticket appears under `My Registrations`.

### CUJ 3: Organizer manages an event in a single workspace
* **Given**: A club leader, co-host, or faculty organizer opens an event from `/organizer-dashboard`.
* **When**: They navigate to `/organizer/events/:id/*` and switch across `overview`, `registrants`, `attendance`, `people`, `announcements`, and `settings`.
* **Then**: Lifecycle actions (including submitting the attendance report to transition `COMPLETED -> ATTENDANCE_VERIFIED`), existing payment-reference approvals/rejections, volunteer/co-host updates, and CSV exports execute inside URL-synced tabs with human-readable status labels.

### CUJ 4: Gate volunteer checks in attendees during intermittent connectivity
* **Given**: An assigned volunteer opens `/volunteer-scanner` on a phone at a venue entrance.
* **When**: They select the active event, scan a student's QR ticket while offline, reconnect later, or check in a second student online via roll-number lookup.
* **Then**: Offline QR scans queue locally in IndexedDB and sync idempotently via `POST /api/attendance/scan-batch` (validating `scannedAt` inside the scan window before `ATTENDANCE_VERIFIED`/`OD_GENERATED` without replaying revoked scans), while manual online lookup records `volunteerId` in `Attendance`.

### CUJ 5: Department HOD reviews department events and issues numbered, revocable OD letters
* **Given**: An HOD opens `/faculty-dashboard` after an event in their department reaches `COMPLETED` or `ATTENDANCE_VERIFIED`.
* **When**: They review only events belonging to their department/clubs, trigger batch OD approval, download the consolidated OD summary PDF, or revoke an erroneously issued letter with a reason.
* **Then**: Sequential institutional reference numbers and `academicTerm` persist on `ODLetter` records, individual OD PDFs render on demand on download, and `/verify/:verificationId` displays revoked status, timestamp, and sanitized revocation reason.

### CUJ 6: User resets a forgotten password
* **Given**: An unauthenticated user (with either a password-based or Google-created account) clicks "Forgot password" on `/` or `/login`.
* **When**: They submit their email, receive a 30-minute reset link via SMTP, and submit a new password.
* **Then**: The hashed `AuthToken` is marked used, `passwordHash` updates, all existing `RefreshToken` sessions are revoked, and the user can sign in with the new password.

### CUJ 7: Authenticated user changes their password
* **Given**: A signed-in password-based user opens `/profile`.
* **When**: They submit their current password and a new password.
* **Then**: `passwordHash` updates, all *other* active `RefreshToken` rows are revoked, and the caller receives a rotated refresh cookie so their current session stays logged in without triggering refresh-token theft detection.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### 1. High-Level System Architecture

```text
+-----------------------------------------------------------------------+
| Frontend (React 18 + Vite + React Router + MUI v5 + tokens.ts)        |
|                                                                       |
|  - Auth-first Portal (/) -> role dashboard or guest sign-in + feed    |
|  - Organizer Workspace (/organizer-dashboard -> /organizer/events/:id)|
|  - Volunteer Gate Scanner (Html5Qrcode + Online Lookup + Offline Q)   |
|  - API types in frontend/src/types/domain.ts                          |
+-------------------------------+---------------------------------------+
                                | HTTPS / REST + Socket.IO
                                v
+-----------------------------------------------------------------------+
| Backend (Express 4 + Prisma 5 + Zod + Socket.IO + PDFKit)             |
|                                                                       |
|  - Route validation via Zod schemas in module controllers             |
|  - Authz boundaries in backend/src/domain/authz.ts                    |
|  - DiskStorageService (UPLOAD_DIR posters) + on-demand OD PDFKit      |
|  - scheduler.ts sweeps + pg_try_advisory_lock                         |
+------------------+-----------------------------+----------------------+
                   |                             |
                   v                             v
        +--------------------+       +-----------------------+
        | PostgreSQL         |       | External Services     |
        | - Domain tables    |       | - SMTP / Email        |
        | - AuthToken        |       | - Google TokenInfo    |
        +--------------------+       +-----------------------+
```

### 2. MUI v5 UI Consolidation & Copy Cleanup

* **Preserve baseline before feature edits**: Keep `@mui/material` v5, `@emotion/*`, `recharts`, and `frontend/src/theme/createAppTheme.ts` / `tokens.ts` intact, avoiding any dual-styling migration overhead.
* **Enforce single-accent visual hierarchy**:
  * Remove ad-hoc inline `fontWeight: 'bold'`, `"Welcome back, <name>!"` banners, and multi-color action `IconButton` rows across `StudentDashboard`, `OrganizerDashboard`, `FacultyDashboard`, and `AdminDashboard`, relying on `createAppTheme.ts` typography variants and single-accent interactive controls.
  * Add a centralized `STATUS_LABELS` formatter in `frontend/src/utils/format.ts` so every `EventStatus`, `RegistrationStatus`, and `PaymentStatus` chip displays plain English (`PENDING_APPROVAL` -> `"Pending Approval"`, `ATTENDANCE_VERIFIED` -> `"Attendance Verified"`, `REGISTRATION_CLOSED` -> `"Registration Closed"`).
  * Improve empty states, responsive spacing, keyboard focus order, and form validation feedback across auth, profile, clubs, and event management screens.
* **Remove partial localization**: Delete `frontend/src/context/LanguageContext.tsx` and its 37-key Tamil dictionary across `Layout.tsx`, `EventsList.tsx`, `EventDetail.tsx`, and `App.tsx`, standardizing all UI copy in plain English. (Full bilingual support via `react-i18next` remains deferred until complete institutional copy is provided.)

### 3. Root Auth-First Portal (`/`) & Public Event Preview

* **Role routing (`frontend/src/App.tsx`, `frontend/src/utils/permissions.ts`)**:
  * Authenticated users visiting `/` redirect immediately via `getDefaultDashboardPath(user.role)` (`STUDENT -> /student-dashboard`, `FACULTY -> /organizer-dashboard`, `HOD -> /faculty-dashboard`, `ADMIN -> /admin-dashboard`).
  * `/login` remains active as a direct route (and target of `/forgot-password` / `ProtectedRoute` redirects) alongside the `/` guest sign-in panel.
  * Unauthenticated visitors on `/` see an institutional sign-in panel (email/password, optional Google Sign-In when `VITE_GOOGLE_CLIENT_ID` is set, `/register` and `/forgot-password` links), a read-only feed of upcoming public events, and an OD verification ID form routing to `/verify/:verificationId`. Footer links to protected routes are removed from public views.
* **Backend support (`backend/src/modules/events/events.router.ts`, `events.service.ts`)**:
  * Mount `GET /api/events/public` **before** `GET /api/events/:id` in `events.router.ts` (rate-limited, unauthenticated), returning up to 6 upcoming `APPROVED` or `ONGOING` events with public fields only (`id`, `title`, `date`, `duration`, `location`, `category`, `remainingSeats`, `capacity`, `isPaid`, `price`, `club.name`).
  * Restrict `revenueCollected` and `revenuePending` enrichment in `EventsService.getEvents` exclusively to authorized managers, `HOD`, and `ADMIN`; omit financial totals for `STUDENT` callers.

### 4. Dedicated Organizer Workspace (`/organizer-dashboard` -> `/organizer/events/:id/*`)

* **Dashboard Index (`/organizer-dashboard`)**: Displays summary counts and a filterable table of managed events with status badges, seat fill, check-in progress, and a `"Manage"` link to `/organizer/events/:id`.
* **Event Management Workspace (`/organizer/events/:id/*`)**: URL-synced tabs replacing the 7 organizer modals:
  * `overview`: Lifecycle actions (`Submit`, `Start`, `Complete`, `"Submit Attendance Report"` transitioning `COMPLETED -> ATTENDANCE_VERIFIED`), summary event metrics, edit link, and `"Download Consolidated OD"` (`GET /api/od/event/:eventId/consolidated`).
  * `registrants`: Searchable/filterable table of registrations with inline payment-reference approve/reject controls and CSV export.
  * `attendance`: Live Socket.IO `attendance:new` feed, timestamps, volunteer attribution, scan revocation with confirmation, and CSV export.
  * `people`: Assign/remove gate volunteers and event co-hosts.
  * `announcements`: Announcement composer and history feed.
  * `settings`: Edit form integration and approval/status history.

### 5. Lightweight Job Locking & Shared Contracts

* **Background sweeps (`backend/src/jobs/scheduler.ts`)**:
  * Keep the existing `scheduler.ts` interval runner (`expire-unpaid-holds`, `advance-event-lifecycle`, `event-reminders`) rather than introducing a `ScheduledJob` queue table.
  * Wrap each sweep tick with a non-blocking PostgreSQL session/transaction advisory lock (`pg_try_advisory_lock(<jobKey>)`) so overlapping replicas or rolling deploys never run the same sweep concurrently.
  * Keep existing `AuditLog` (`EVENT_REMINDER_SENT`) reminder deduplication (or add `reminderSentAt DateTime?` on `Event`) and add an hourly sweep deleting expired `AuthToken` rows (`expiresAt < NOW()`).
  * Send password-reset emails directly via `backend/src/utils/email.ts` (logging explicit errors and failing cleanly with `503` if SMTP delivery fails in production without configured `SMTP_HOST`).
* **API types without duplicated contract files**:
  * Keep Zod request validation schemas in backend module controllers and TypeScript response/DTO interfaces in `frontend/src/types/domain.ts`, avoiding duplicated `frontend/src/contracts/` copies and extra frontend `zod` bundle weight.

### 6. Account Lifecycle & Production Auth Hardening

* **Data model (`AuthToken` in `backend/prisma/schema.prisma`)**:
  * Add `AuthToken` (`id`, `userId`, `tokenHash` unique, `expiresAt`, `usedAt`, `createdAt`) storing only SHA-256 hashes of 30-minute password-reset tokens.
* **API endpoints (`backend/src/modules/auth/`)**:
  * `POST /api/auth/change-password` (authenticated): verifies current bcrypt hash, updates `passwordHash`, revokes all *other* `RefreshToken` rows for `userId`, and issues + sets a rotated refresh cookie for the current session so the next token refresh does not trigger `REFRESH_TOKEN_THEFT_DETECTED`.
  * `POST /api/auth/forgot-password` (rate-limited): invalidates prior unused `AuthToken` rows for the user, creates a new 30-minute `AuthToken` if the email exists (including Google-created accounts, allowing them to establish a password), sends the reset link via `email.ts`, and returns `200 OK` with a uniform message.
  * `POST /api/auth/reset-password` (rate-limited): verifies token hash, expiry, and `usedAt == null` inside a transaction, updates `passwordHash`, marks `usedAt`, and revokes all active `RefreshToken` rows for the user.
* **Production env & Google fallback cleanup (`backend/src/config/env.ts`, `backend/src/utils/googleAuth.ts`)**:
  * Remove the fatal startup throw when `GOOGLE_CLIENT_ID` is unset in production; return `503 Service Unavailable` from `POST /api/auth/google-login` when unconfigured.
  * Replace the hardcoded `'SRM Student'` fallback in `googleAuth.ts` with the email local-part or `'Campus User'`.

### 7. Offline-Capable QR Retry Queue & Online Manual Gate Check-In

* **Scanner UI (`frontend/src/pages/volunteer/VolunteerScanner.tsx`)**:
  * **Event selector**: Fetch scannable events via `GET /api/attendance/my-scannable-events` and bind scanning/caching to the selected `eventId`.
  * **Custom camera UI**: Replace `Html5QrcodeScanner` with low-level `Html5Qrcode` (`start`, `stop`, camera switch, torch toggle where supported).
  * **Online manual lookup tab**: Allow authorized scanners to search active event registrants by roll number, name, or email and check them in via `POST /api/attendance/manual` (online-required, recording `volunteerId` in `Attendance`).
* **Minimal IndexedDB QR retry queue & batch sync (`POST /api/attendance/scan-batch`)**:
  * Do not cache student PII rosters or `tokenHash` manifests in IndexedDB.
  * When a camera scan fails due to network outage (`!navigator.onLine` or network error), queue `{ clientScanId, eventId, volunteerId, qrToken, scannedAt, deviceId }` in IndexedDB (`campusflow_gate_queue` scoped by `volunteerId`, cleared on logout).
  * On `online` recovery or manual `"Sync pending scans"` tap, `POST /api/attendance/scan-batch` validates each item server-side:
    * Verifies HMAC signature (`verifyQRToken`) and authorization (`canScanEvent`).
    * Checks `item.scannedAt` (must not exceed server `now + 5m` skew) against `isWithinScanWindow(event.date, event.duration, new Date(item.scannedAt))`.
    * Rejects syncs if current server time is past `closesAt + 48h` or if `event.status` has already advanced to `ATTENDANCE_VERIFIED` or `OD_GENERATED`.
    * Guards idempotency and revocation replay via `clientScanId` (stored on `Attendance` and a lightweight `RevokedAttendance` / tombstone check, or rejecting offline replay when an organizer already revoked that `registrationId` online).

### 8. Department-Scoped HOD Authz, On-Demand Numbered ODs, Scheduling & Poster Storage

* **Structural department scoping (`backend/src/domain/authz.ts`, `events.service.ts`, `schema.prisma`)**:
  * Add `department String?` to `Club` in `schema.prisma`.
  * Enforce department/club scoping directly inside `domain/authz.ts` (`getEvents`, `getEventById`, `getAnnouncements`, `reviewEvent`, `assertCanManageODs`, `canScanEvent`) rather than an opt-in query parameter:
    * `Role.ADMIN` retains global access.
    * `Role.HOD` can access/approve/manage ODs/scan for events where `Club.department` matches `User.department` (both non-null, case-insensitive trimmed match) OR where they are an explicit club creator/privileged member/co-host. Clubs with `Club.department == null` (campus-wide clubs) require `Role.ADMIN` or an assigned club coordinator/co-host.
    * Keep `FacultyDashboard` aligned with backend router guards (`Role.HOD` and `Role.ADMIN` only per `App.tsx`, `events.router.ts`, `od.router.ts`; `Role.FACULTY` manages only events they organize/co-host/coordinate).
* **On-demand numbered & revocable OD letters (`backend/src/modules/od/od.service.ts`, `schema.prisma`, `pdf.ts`)**:
  * Add `referenceNumber String? @unique`, `academicTerm String?`, `revocationReason String?`, and `revokedAt DateTime?` to `ODLetter`.
  * During `ODService.approveEventAndGenerateODs`, run a fast atomic PostgreSQL transaction creating `ODLetter` rows with `verificationId`, `academicTerm` (derived from `event.date`, e.g., `2026-ODD` / `2026-EVEN`), and sequential `referenceNumber` (`OD/<YEAR>/<DEPT_CODE>/<SEQ>` using a PostgreSQL `SEQUENCE` `nextval` and normalized `student.department` or `Club.department`, falling back to `GEN`).
  * Render individual OD PDFs on demand in `GET /api/od/download/:verificationId` directly from the authoritative `ODLetter` row (matching `getConsolidatedODPDF`), retiring eager `od_letters/*.pdf` writes and `regenerateEventODs` / `regenerateSingleOD` repair paths.
  * Require a bounded, sanitized `reason` (max 200 characters, plain text) on `POST /api/od/revoke/:verificationId` and return `revocationReason` + `revokedAt` on `/verify/:verificationId`.
* **Scheduling & `.ics` export (`schema.prisma`, `registrations.service.ts`, `events.router.ts`)**:
  * Add `registrationDeadline DateTime?` and `category String?` to `Event`; enforce `registrationDeadline` in `RegistrationsService.registerForEvent`.
  * Add `GET /api/events/:id/ics` (authenticated) returning `text/calendar` (`VCALENDAR`/`VEVENT`).
* **Poster storage (`backend/src/utils/storage.ts`, `app.ts`)**:
  * Keep `DiskStorageService` (`UPLOAD_DIR` mounted to `shared_uploads:/app/uploads`) solely for event posters served via `/uploads/posters` in `app.ts`.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Migrate Frontend from MUI v5 to Tailwind CSS + Radix Primitives
* **Pros**: Removes MUI/Emotion bundle overhead and gives raw CSS utility control over dense tables and custom layouts.
* **Cons**: Requires rewriting ~25 pages and dialog components across an already refactored codebase, introduces dual-CSS specificity/Preflight conflicts during incremental migration, and misdiagnoses layout/copy bugs (`LandingPage.tsx`, nested dialogs, raw enum strings) as a component-library limitation when `createAppTheme.ts` already implements `tokens.ts`.
* **Reason for Rejection**: Rejected by author: retaining MUI v5 + `createAppTheme.ts` eliminates rewrite risk and focuses effort directly on information architecture, visual hierarchy, navigation, accessibility, and operational workflows.

### Alternative B: Custom PostgreSQL `ScheduledJob` Queue (`FOR UPDATE SKIP LOCKED`)
* **Pros**: Durable database persistence for email retries and sweep states without Redis.
* **Cons**: Reinvents job locking, exponential backoff, stale-lock recovery, and `dedupeKey` re-enqueue chains for 3 low-frequency sweeps in a single-container `docker-compose.yml` deployment.
* **Reason for Rejection**: Replaced with `pg_try_advisory_lock` around existing `scheduler.ts` sweeps and direct SMTP sends via `email.ts`.

### Alternative C: Committed Duplicated `contracts/` Sync Scripts (`sync-contracts` / `check-contracts`)
* **Pros**: Enables runtime Zod validation on frontend forms without adding npm workspaces to `docker-compose.yml` build contexts.
* **Cons**: Doubles git diffs on every schema change, requires adding `zod` to `frontend/package.json`, and risks drift edits in mirrored files.
* **Reason for Rejection**: Kept canonical Zod validation in backend controllers and plain TypeScript DTOs in `frontend/src/types/domain.ts`.

### Alternative D: S3 `StorageProvider` + Eager Batch OD PDF Generation
* **Pros**: Supports stateless multi-replica container filesystems without a shared volume.
* **Cons**: Premature for single-instance `docker-compose.yml` (`shared_uploads`), breaks static `/uploads/posters` serving unless proxied, and forces disk/S3 drift repair (`regenerate*`) for PDFs that are deterministic projections of `ODLetter`.
* **Reason for Rejection**: Rendered individual OD PDFs on demand like consolidated PDFs and kept `DiskStorageService` for poster uploads.

### Alternative E: Full Offline IndexedDB Roster Manifest (`gate-manifest` + `tokenHash` Cache)
* **Pros**: Allows offline rejection of forged/non-registered QRs and offline manual lookup.
* **Cons**: Stores student PII and permanent `qrToken` hashes in volunteer browsers, rejects students registered after manifest fetch, and still cannot stop cross-device duplicate scans while offline.
* **Reason for Rejection**: Simplified to a `volunteerId`-scoped IndexedDB queue of raw `{ qrToken, scannedAt }` payloads synced via `scan-batch`, paired with online manual lookup.

--------------------------------------------------------------------------------

## Risks & Mitigations

* **Residual MUI style overrides on dashboards**: Ad-hoc `sx` overrides in existing pages can silently bypass `createAppTheme.ts`. Mitigated by removing inline color/weight/radius overrides during the dashboard and workspace redesign and enforcing `STATUS_LABELS` and `tokens.ts` semantics across every view.
* **Offline check-in conflicts, revocation replay, and clock skew**: Volunteers offline cannot detect duplicate scans on another gate device or online organizer revocations. Mitigated by capping `scannedAt` skew (`<= server now + 5m`), blocking sync once an event reaches `ATTENDANCE_VERIFIED` or `OD_GENERATED` (or past `closesAt + 48h`), and keying `Attendance` idempotently with revocation checks so replayed batches never resurrect revoked check-ins.
* **Null-department clubs under strict HOD scoping**: Backfilling `Club.department` with mismatched or `null` strings could hide legitimate clubs from HODs. Mitigated by normalizing department codes, excluding `null === null` matches, and routing campus-wide (`null`) clubs through `ADMIN` or explicit club coordinator/co-host assignments.
* **CPU bursts during on-demand OD PDF downloads**: Rendering PDFKit + QR codes at download time shifts CPU from approval time to download time when a whole batch of students clicks download simultaneously. Mitigated by setting immutable `ETag` / `Cache-Control` headers on non-revoked `/api/od/download/:verificationId` responses and keeping `generalRateLimiter` active.
* **Unconfigured SMTP in production**: Password reset (`forgot-password`) depends on outbound email (`SMTP_HOST`). Mitigated by logging a startup warning when `SMTP_HOST` is empty in production and returning a clear `503` if mail transport is unavailable.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### 1. `backend/prisma/schema.prisma` (Modify)
* **Type / Scope**: Prisma Data Model
* **Proposed Changes**:
  * Add `AuthToken` model (`id`, `userId`, `tokenHash String @unique`, `expiresAt DateTime`, `usedAt DateTime?`, `createdAt DateTime`, index on `[userId]`).
  * Add `department String?` to `Club`.
  * Add `registrationDeadline DateTime?` and `category String?` to `Event`.
  * Add `clientScanId String? @unique` to `Attendance`, and add `RevokedAttendance` model (`id`, `registrationId`, `eventId`, `clientScanId String? @unique`, `revokedAt DateTime @default(now())`, indexed on `[registrationId]`) to block offline batch replay after online revocation.
  * Add `referenceNumber String? @unique`, `academicTerm String?`, `revocationReason String?`, and `revokedAt DateTime?` to `ODLetter`; keep `filePath String?` nullable for backward compatibility with existing rows while new rows leave it null.

#### 2. `backend/prisma/migrations/<timestamp>_production_hardening/migration.sql` (Create)
* **Type / Scope**: PostgreSQL Migration
* **Proposed Changes**: Generate schema migration for the `schema.prisma` additions above and include `CREATE SEQUENCE IF NOT EXISTS od_reference_seq START 1;` for collision-free sequential OD numbering.

#### 3. `backend/src/config/env.ts` & `backend/.env.example` (Modify)
* **Type / Scope**: Backend Configuration
* **Proposed Changes**: Remove the production boot error when `GOOGLE_CLIENT_ID` is empty (`env.ts`). Log an explicit startup warning in production when `SMTP_HOST` is empty so password-reset failure causes are visible at boot. Document optionality in `.env.example`.

#### 4. `backend/src/utils/googleAuth.ts` (Modify)
* **Type / Scope**: Auth Utility
* **Proposed Changes**: Guard `verifyGoogleIdToken` when `env.GOOGLE_CLIENT_ID` is unset and replace the hardcoded `'SRM Student'` name fallback with the email local-part or `'Campus User'`.

#### 5. `backend/src/utils/email.ts` (Modify)
* **Type / Scope**: Mailer Utility
* **Proposed Changes**: In `NODE_ENV === 'production'`, reject email sends with an explicit error when `SMTP_HOST`, `SMTP_USER`, or `SMTP_PASS` are unconfigured rather than silently falling back to a mock console logger, while keeping Ethereal/mock fallback for development and tests. Add a `sendPasswordResetEmail(to, resetUrl)` helper.

#### 6. `backend/src/utils/qr.ts` (Modify)
* **Type / Scope**: QR & Scan-Window Utility
* **Proposed Changes**: Extract `getScanWindowBounds(eventDate, durationMinutes)` returning `{ opensAt, endsAt, closesAt }` so `AttendanceService.scanBatch` can verify both `item.scannedAt` within `[opensAt, closesAt]` and the `closesAt + 48h` batch sync cutoff.

#### 7. `backend/src/utils/pdf.ts` (Modify)
* **Type / Scope**: PDF Generator
* **Proposed Changes**: Extend `ODLetterData` with optional `referenceNumber` and `academicTerm` and render both prominently in the certificate header/metadata block inside `generateODPDFBuffer`.

#### 8. `backend/src/jobs/scheduler.ts` (Modify)
* **Type / Scope**: Scheduled Sweeps
* **Proposed Changes**: Wrap each sweep callback (`expire-unpaid-holds`, `advance-event-lifecycle`, `event-reminders`, plus a new hourly `cleanup-expired-auth-tokens` sweep deleting `AuthToken` where `expiresAt < NOW()`) in a non-blocking `pg_try_advisory_lock(lockId)` helper so multiple backend containers never run the same sweep concurrently.

#### 9. `backend/src/domain/authz.ts` (Modify)
* **Type / Scope**: Domain Authorization
* **Proposed Changes**: Add `isSameDepartment(a?: string | null, b?: string | null)` returning `false` whenever either value is null/blank and comparing normalized uppercase trimmed strings otherwise. Add `canHodAccessEvent(eventWithClub, user)` (`ADMIN` always true; `HOD` true when `isSameDepartment(club.department, user.department)` or explicit manager/co-host; `FACULTY` only when explicit manager/co-host). Update `assertCanManageODs` and `canScanEvent` to require `canHodAccessEvent` instead of unconditionally granting access to `Role.HOD`.

#### 10. `backend/src/modules/auth/auth.router.ts`, `auth.controller.ts`, `auth.service.ts` (Modify)
* **Type / Scope**: Authentication Module
* **Proposed Changes**:
  * Add Zod schemas and endpoints: `POST /api/auth/change-password` (`authenticate`, `authRateLimiter`), `POST /api/auth/forgot-password` (`authRateLimiter`), `POST /api/auth/reset-password` (`authRateLimiter`).
  * In `AuthService.changePassword`, verify current bcrypt hash, update `passwordHash`, revoke all *other* `RefreshToken` rows for `userId` (`token != currentRefreshToken`), and issue + set a fresh rotated refresh cookie so the caller's session does not trigger `REFRESH_TOKEN_THEFT_DETECTED`.
  * In `AuthService.forgotPassword`, invalidate unused `AuthToken` rows for the user, insert a 30-minute SHA-256 `tokenHash`, send the reset link via `sendPasswordResetEmail` (returning `503` if production mail fails), and return uniform `200 OK` when email is unknown.
  * In `AuthService.resetPassword`, validate token hash, expiry, and `usedAt == null` in a transaction, update `passwordHash`, mark `usedAt`, and revoke all `RefreshToken` rows for that user.
  * In `AuthController.googleLogin`, return `503` if `env.GOOGLE_CLIENT_ID` is empty.

#### 11. `backend/src/modules/clubs/clubs.controller.ts` & `clubs.service.ts` (Modify)
* **Type / Scope**: Clubs Module
* **Proposed Changes**: Accept optional `department` string in `CreateClubSchema` and `UpdateClubSchema` and persist normalized uppercase department codes on `Club`.

#### 12. `backend/src/modules/events/events.router.ts`, `events.controller.ts`, `events.service.ts` (Modify)
* **Type / Scope**: Events Module
* **Proposed Changes**:
  * Mount `GET /api/events/public` (rate-limited, unauthenticated) **before** `GET /api/events/:id` in `events.router.ts`, returning up to 6 upcoming `APPROVED`/`ONGOING` public event summaries without financial or organizer PII fields.
  * Add `GET /api/events/:id/ics` (`authenticate`) returning `text/calendar` (`VCALENDAR`/`VEVENT`).
  * Add `registrationDeadline` and `category` to `CreateEventSchema`, `UpdateEventSchema`, and `EventsService.createEvent` / `updateEvent` (validating `registrationDeadline <= date`).
  * Enforce `canHodAccessEvent` inside `EventsService.reviewEvent`, `getEventById`, `getAnnouncements`, and scope `EventsService.getEvents` for `Role.HOD` by `club.department == user.department` or explicit manager/co-host membership.
  * Gate `revenueCollected` and `revenuePending` enrichment in `EventsService.getEvents` to `ADMIN`, `HOD` (within scope), and event managers; omit those fields for `STUDENT` callers.

#### 13. `backend/src/modules/registrations/registrations.service.ts` (Modify)
* **Type / Scope**: Registrations Module
* **Proposed Changes**: In `registerForEvent`, reject new registrations when `event.registrationDeadline` is set and `now > event.registrationDeadline`.

#### 14. `backend/src/modules/attendance/attendance.router.ts`, `attendance.controller.ts`, `attendance.service.ts` (Modify)
* **Type / Scope**: Attendance Module
* **Proposed Changes**:
  * Add `GET /api/attendance/my-scannable-events` returning events currently scannable by the authenticated user.
  * Add `POST /api/attendance/manual` (`eventId`, `identifier` matching roll number or email) for online manual check-in by authorized scanners (`canScanEvent`).
  * Add `POST /api/attendance/scan-batch` accepting `{ eventId, scans: [{ clientScanId, qrToken, scannedAt, deviceId? }] }`. For each item, verify HMAC signature and `canScanEvent`, enforce `scannedAt <= now + 5m`, validate `isWithinScanWindow` at `scannedAt`, reject if current server time `> closesAt + 48h` or if `event.status` is `ATTENDANCE_VERIFIED` or `OD_GENERATED`, check `RevokedAttendance` to block replaying revoked check-ins, and upsert/dedupe by `clientScanId` and `registrationId`, returning per-item `{ clientScanId, status: 'RECORDED' | 'ALREADY_SCANNED' | 'REJECTED', reason? }`.
  * In `revokeAttendance`, write a `RevokedAttendance` tombstone when deleting an `Attendance` row carrying `clientScanId` or `registrationId`.

#### 15. `backend/src/modules/od/od.router.ts`, `od.controller.ts`, `od.service.ts` (Modify)
* **Type / Scope**: On-Duty Module
* **Proposed Changes**:
  * In `ODService.approveEventAndGenerateODs`, run a single transaction creating `ODLetter` records with `verificationId`, derived `academicTerm` (`<YEAR>-ODD` / `<YEAR>-EVEN`), and sequential `referenceNumber` (`OD/<YEAR>/<DEPT_CODE>/<SEQ>` allocated via `nextval('od_reference_seq')`), without writing PDFs to disk.
  * Replace `getODLetterFilePath` + `res.download` in `ODController.download` with on-demand `ODService.renderODLetterPdf(verificationId, userId, role)` streaming the PDFKit buffer with `ETag` and `Cache-Control: private, max-age=3600` headers; retire `regenerateEvent` and `regenerateSingle` endpoints or make them no-op metadata refreshes.
  * Add `RevokeODSchema` (`reason` required, 3–200 chars, stripped of control characters) on `POST /api/od/revoke/:verificationId`, store `revocationReason` and `revokedAt`, and include both in `ODService.verifyODLetter`.

#### 16. `backend/src/tests/` (`authRecovery.test.ts` Create, `authz.test.ts`, `qr.test.ts`, `events.utils.test.ts` Modify)
* **Type / Scope**: Backend Unit & Integration Tests
* **Proposed Changes**:
  * Add `authRecovery.test.ts` testing `change-password` refresh rotation (verifying old refresh token is revoked while new rotated token succeeds without theft alert), expired/used `AuthToken` rejection on `reset-password`, and `503` when `GOOGLE_CLIENT_ID` is unset.
  * Extend `authz.test.ts` covering cross-department HOD 403s on `reviewEvent`, `assertCanManageODs`, `canScanEvent`, and `null` department non-matching.
  * Add `attendanceSync.test.ts` testing `scan-batch` with valid overnight offline `scannedAt`, rejection past `closesAt + 48h` or `OD_GENERATED`, future clock-skew rejection, and revocation replay prevention.
  * Extend `events.utils.test.ts` / `events` route tests for `GET /api/events/public` ordering and revenue field omission for students.

#### 17. `frontend/src/types/domain.ts`, `frontend/src/utils/format.ts`, `frontend/src/utils/permissions.ts` (Modify)
* **Type / Scope**: Frontend Types & Helpers
* **Proposed Changes**:
  * Update TypeScript DTO interfaces in `domain.ts` (`Club.department`, `EventSummary.registrationDeadline`, `category`, `PublicEventSummary`, `ODLetterItem` metadata fields).
  * Add `STATUS_LABELS` and `formatStatus(status)` in `format.ts` mapping all enum values to human-readable text.
  * Verify `ROLE_GROUPS.approverPages` (`['HOD', 'ADMIN']`) and `getDefaultDashboardPath` mappings in `permissions.ts`.

#### 18. `frontend/src/utils/gateQueue.ts` (Create)
* **Type / Scope**: IndexedDB Offline Queue Helper
* **Proposed Changes**: Wrap browser `indexedDB` (`campusflow_gate_queue`) with methods `enqueueScan(volunteerId, item)`, `listPendingScans(volunteerId)`, `removeScans(volunteerId, clientScanIds)`, and `clearAllOnLogout()`.

#### 19. `frontend/src/context/LanguageContext.tsx` (Delete) & `frontend/src/context/AuthContext.tsx` (Modify)
* **Type / Scope**: Frontend Contexts
* **Proposed Changes**: Delete `LanguageContext.tsx` and remove `LanguageProvider` / `useLanguage` across `App.tsx`, `Layout.tsx`, `EventsList.tsx`, and `EventDetail.tsx`. Update `AuthContext.tsx` to call `clearAllOnLogout()` from `gateQueue.ts` on logout and expose `changePassword`.

#### 20. `frontend/src/App.tsx`, `frontend/src/components/common/Layout.tsx`, `GlobalNavBar.tsx` (Modify)
* **Type / Scope**: Routing & Navigation Shell
* **Proposed Changes**: Remove `LanguageProvider`, add routes `/forgot-password`, `/reset-password`, and `/organizer/events/:id/*` (nested under `organizerPages`), and strip language toggle / `t()` calls from `Layout.tsx` and `GlobalNavBar.tsx`.

#### 21. `frontend/src/pages/LandingPage.tsx`, `frontend/src/pages/auth/Login.tsx`, `ForgotPassword.tsx` (Create), `ResetPassword.tsx` (Create), `Profile.tsx` (Modify)
* **Type / Scope**: Auth Portal & Account Recovery UI
* **Proposed Changes**:
  * Replace `LandingPage.tsx` marketing tiles and checkerboard QR with an auth-first portal (auto-redirect signed-in users; compact sign-in panel + `GET /api/events/public` feed + OD verification lookup form for guests; remove protected footer links).
  * Add "Forgot password" link in `Login.tsx`, create `ForgotPassword.tsx` and `ResetPassword.tsx`, and add a Change Password form card to `Profile.tsx`.

#### 22. `frontend/src/pages/organizer/OrganizerDashboard.tsx` (Modify), `EventWorkspace.tsx` (Create), `EventForm.tsx` (Modify), obsolete `*Dialog.tsx` (Delete)
* **Type / Scope**: Organizer Workspace UI
* **Proposed Changes**:
  * Simplify `OrganizerDashboard.tsx` to a clean event summary + index table linking each event to `/organizer/events/:id`.
  * Create `EventWorkspace.tsx` rendering URL-synced MUI `Tabs` (`overview`, `registrants`, `attendance`, `people`, `announcements`, `settings`), embedding the content of `RegistrantsDialog`, `AttendanceDialog`, `EventPeopleDialog`, `AnalyticsDialog`, and `AnnouncementsDialog` inline instead of nested modals, using `formatStatus` and single-accent action buttons, and delete those 5 obsolete dialog files.
  * Add `registrationDeadline` and `category` inputs to `EventForm.tsx`.

#### 23. `frontend/src/pages/volunteer/VolunteerScanner.tsx` (Modify)
* **Type / Scope**: Gate Check-In UI
* **Proposed Changes**: Add active event selector (`GET /api/attendance/my-scannable-events`), replace `Html5QrcodeScanner` widget with a custom MUI camera frame powered by `Html5Qrcode`, add an online manual roll-number/email check-in tab (`POST /api/attendance/manual`), and connect offline network errors to `gateQueue.ts` + auto/manual sync via `POST /api/attendance/scan-batch`.

#### 24. `frontend/src/pages/student/*`, `EventsList.tsx`, `EventDetail.tsx`, `Clubs.tsx`, `faculty/FacultyDashboard.tsx`, `admin/AdminDashboard.tsx`, `VerifyOD.tsx` (Modify)
* **Type / Scope**: Remaining Role & Public Pages
* **Proposed Changes**:
  * Standardize headings, cards, spacing, and status chips via `createAppTheme.ts` and `formatStatus` across all dashboards (removing inline `fontWeight: 'bold'` / `"Welcome back, ...!"` / multi-color `IconButton` clutter).
  * Add `.ics` calendar download button on `EventDetail.tsx` and `StudentRegistrations.tsx`.
  * Add club `department` selector in `Clubs.tsx`.
  * Add required revocation reason input dialog in `FacultyDashboard.tsx` and display `referenceNumber`, `academicTerm`, `revocationReason`, and `revokedAt` in `StudentODs.tsx` and `VerifyOD.tsx`.

#### 25. `README.md` (Modify)
* **Type / Scope**: Documentation
* **Proposed Changes**: Document password-reset SMTP requirements, optional `GOOGLE_CLIENT_ID` behavior, offline gate queue behavior, removal of partial Tamil localization, and the `/organizer/events/:id` workspace route.

---

### Verification Plan

* **Compilation & Type Checking**:
  * Backend: `cd backend && npx prisma validate && npx prisma generate && npm run build`
  * Frontend: `cd frontend && npm run build` (`tsc && vite build`)
* **Static Analysis & Linting**:
  * Backend: `cd backend && npm run lint` (0 errors)
  * Frontend: `cd frontend && npm run lint` (0 errors, `--max-warnings 0` or matching baseline)
* **Automated Unit & Integration Tests**:
  * Backend Jest suite: `cd backend && npm test` (all existing suites plus new `authRecovery.test.ts`, `attendanceSync.test.ts`, and updated `authz.test.ts` / `qr.test.ts` / `events.utils.test.ts` passing with 0 skipped assertions).
* **End-to-End Integration Checks (against Docker PostgreSQL)**:
  * Run `docker compose up -d postgres`, `cd backend && npx prisma migrate dev && npx prisma db seed`, start backend + frontend dev servers, and verify:
    1. Guest visit to `/` loads `GET /api/events/public` (200) and redirects signed-in users cleanly.
    2. `POST /api/auth/forgot-password` -> `reset-password` -> `login` -> `change-password` -> `refresh` succeeds without triggering `REFRESH_TOKEN_THEFT_DETECTED`.
    3. Cross-department `Role.HOD` request to `approve` or `od/approve-event` returns `403 Forbidden`.
    4. Offline queued `qrToken` scans sync via `POST /api/attendance/scan-batch` and reject replay after online revocation.
    5. `GET /api/od/download/:verificationId` streams a PDF carrying `referenceNumber` and `academicTerm`, and `/verify/:verificationId` displays `revocationReason` after revocation.

---

## Implementation Status & E2E Hardening Summary (Phase 1)

Phase 1 (items 1–25 above) is implemented and verified against `http://localhost:5173` and PostgreSQL (`12/12` backend Jest suites / `52` tests passing, clean `tsc` + `eslint` across backend and frontend, and 4 rounds of multi-role browser E2E testing). Live E2E testing surfaced and closed 14 additional defects:

* **Session & Rate-Limit Hardening**: Added `explicitLogout` tracking (`AuthContext.tsx`, `ProtectedRoute.tsx`) so explicit logout never passes the prior user's route to the next user's login; split `sessionRateLimiter` (`30/min`) from strict `authRateLimiter` (`5/min`) on `/logout` and `/refresh` (`rateLimit.middleware.ts`, `auth.router.ts`).
* **Auth & Error Noise Cleanup**: Filtered placeholder `your_` values and gated `/` Google sign-in copy/links on GSI readiness (`LandingPage.tsx`, `Login.tsx`); awaited `/events/:id` before `/announcements` in `EventDetail.tsx` to avoid secondary `403` console noise.
* **Responsive & Layout Fixes**: Fixed HOD OD Management horizontal table overflow (`FacultyDashboard.tsx`), mobile drawer auto-close on navigation and `sectionTitle` mapping (`Layout.tsx`), mobile `375x812` card collapse and role selector width (`Clubs.tsx`), equal-height metric cards (`AdminDashboard.tsx`, `EventWorkspace.tsx`), `AuditLog` human-readable action chips (`format.ts`, `AdminDashboard.tsx`), bottom-right `Snackbar` placement, single-line scanner `Check in` pill button (`VolunteerScanner.tsx`), and consistent `Active` registration badge (`StudentDashboard.tsx`).

---

## Next Phase Roadmap (Priority Remaining Work)

### P0 — Production Launch & Core Functional Gaps
1. **Payment System Completion (Currently Paused — Manual Reference Only)**
   * Replace single-campus `VITE_PAYMENT_*` env config with per-club / per-department payment details stored in DB (`Club` / organizer settings) and surfaced dynamically in `PaymentDialog.tsx`.
   * Support payment screenshot / receipt image uploads alongside transaction references (with organizer inline preview).
   * Implement an organizer refund workflow backing `PaymentStatus.REFUNDED` (currently unused enum value in `schema.prisma`) with cancellation/audit tracking.
   * Integrate a live payment gateway (e.g., Razorpay / Cashfree / Stripe) with webhook signature verification so paid registrations confirm automatically without manual approval bottlenecks.
2. **Email Verification Flow (`User.isVerified`)**
   * `User.isVerified` already exists in `schema.prisma`, but email signup leaves it `false` with no verification endpoints or policy. Add verification token generation (reusing `AuthToken`), `POST /api/auth/verify-email` + `resend-verification`, and explicit gating rules for event registration or OD issuance.
3. **Production Environment & External Providers**
   * Replace placeholder `GOOGLE_CLIENT_ID` (`your_google_client_id...` in `backend/.env`) and configure `VITE_GOOGLE_CLIENT_ID` if Google Sign-In will be enabled.
   * Provision real `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS` credentials (required for production password resets and email notifications; `email.ts` rejects mock fallback in `NODE_ENV=production`) and rotate `JWT_SECRET` / `QR_SECRET`.

### P1 — Operational Completeness & Real-Device QA
4. **Hardware Webcam QR & Offline Queue Field Testing**
   * Verify `Html5Qrcode` camera selection, torch toggle, live QR decode, and IndexedDB `scan-batch` offline disconnect/reconnect sync on actual mobile/laptop camera hardware (`Manual Lookup` and unit tests are already verified).
5. **Admin Bulk CSV Import & Profile Submit Guard**
   * Execute end-to-end tests of Admin CSV bulk account import and user deletion, plus add a small submit lock/debounce check on `CompleteProfile.tsx` (observed firing duplicate `PUT /api/users/profile` in dev testing).

### P2 — Multi-Node Scale (Deferred Until Needed)
6. **External Object Storage & Distributed Workers**
   * Migrate event poster (and future payment receipt) uploads off local disk (`DiskStorageService` / `shared_uploads`) to S3/R2 when moving beyond a single backend instance.
   * Add Redis for distributed rate limiting, Socket.IO room adapter, and persistent background job retries if scaling horizontally past single-container Postgres advisory locks.

--------------------------------------------------------------------------------

<!-- Provenance: Indicates initial structural drafting via EGM. -->

*Drafted with EGM*
