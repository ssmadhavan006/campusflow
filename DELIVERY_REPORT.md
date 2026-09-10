# Delivery Report — 2026-09-06

End-to-end pass over CampusFlow: fixing the defects that broke the core flow, filling the
gaps that made it a shelf project, and rebuilding the interface on `design-template.md`.

**Verification status:** `tsc --noEmit` and `npm run build` clean on both sides; `npm run
lint` 0 errors on both (73/85 pre-existing `no-explicit-any` warnings unchanged);
`prisma validate` passes; 12 DB-free Jest tests pass, 11 of them new. **Docker was not
running on this machine, so nothing here was exercised against a live Postgres.** That is
the one real gap in this pass — see "What still needs a human" at the end.

---

## 1. The three blockers

### QR tickets expired before the event they were for

`verifyQRToken` rejected any token older than 24 hours. Tokens are minted **once, at
registration**, and stored on the `Registration` row — so a student registering three days
early arrived at the gate with a ticket the scanner rejected as an invalid signature. Only
same-day registrations could ever check in. This was the single most important path in the
product and it did not work in the normal case.

**Fixed** by moving validity from the token's mint time to the *event's* clock:

- `backend/src/utils/qr.ts` — the mint-time expiry is gone. Signature verification now also
  uses a constant-time compare, so a forged signature can't be brute-forced byte by byte.
- New `isWithinScanWindow(eventDate, durationMinutes)` — a ticket is scannable from 12 hours
  before the event starts until 12 hours after it ends.
- `attendance.service.ts` enforces that window on every scan, with a message that says when
  check-in opens or closed rather than a generic rejection.

Covered by `backend/src/tests/qr.test.ts` (11 tests, no database needed), including the
exact regression: a token minted 60 days ago still verifies today.

### Paid registration was a dead end

Two frontend surfaces posted to `POST /registrations/:id/submit-reference`. **That route did
not exist anywhere in the backend.** So the student's transaction reference never reached the
database, and `RegistrantsDialog` only renders Approve/Reject when `payment.reference` is
set — which it never was. The entire paid-ticketing pillar was non-functional end to end.

**Fixed** by building the missing half:

- `RegistrationsService.submitPaymentReference()` — records what the student claims to have
  paid and hands it to an organiser. It deliberately does **not** mark the payment PAID;
  students can never self-verify, which is the whole point of the manual design.
- Rejects a reference already used on another registration with a clear message rather than
  a raw unique-constraint error.
- Notifies the organiser that something is waiting in the queue.
- `POST /registrations/:id/submit-reference`, student-scoped, rate-limited, Zod-validated.

### The sweep would have cancelled students who did pay

The stale-hold sweep expired any `PENDING` registration older than the threshold, with no
regard for whether a reference had been submitted. Once the flow above worked, a student
paying at 9:00 and an organiser checking the queue at 9:45 would have produced a cancelled
seat and a failed payment for someone who actually paid.

**Fixed**, and two further problems in the same code surfaced while doing it:

- The sweep now excludes registrations whose payment carries a reference — those are not
  abandoned, they are waiting on a human.
- It measures the hold from `updatedAt`, not `createdAt`. A student promoted off the
  waitlist registered long ago but only started holding a seat at promotion; measuring from
  `createdAt` would have expired them on the very next sweep.
- The threshold is now **15 minutes**, matching the specification (it was 30).
- The student is told when their hold is released, instead of the seat silently vanishing.

---

## 2. Routes the frontend called that returned 404

Six of them, beyond `submit-reference`. The entire club-management UI was frontend-only.

| Route | Now backed by |
|---|---|
| `PUT /clubs/:id` | `ClubsService.updateClub` |
| `DELETE /clubs/:id` | `ClubsService.deleteClub` |
| `DELETE /clubs/:id/leave` | `ClubsService.leaveClub` |
| `DELETE /clubs/:id/members/:userId` | `ClubsService.removeMember` |
| `PUT /clubs/:id/members/:userId` | `ClubsService.updateMemberRole` |
| `PUT /users/notifications/read-all` | `UsersService.markAllNotificationsAsRead` |

The club methods share a `getClubManagementContext` helper (mirroring `utils/eventAuthz.ts`)
with the escalation rules the existing join flow already implied: only the coordinator or an
admin can grant or remove HOD/FACULTY, the coordinator cannot be removed from or leave their
own club, and a club with events refuses to delete rather than letting the database throw.

`read-all` is registered **before** `/notifications/:id/read` so it is never captured as an id.

---

## 3. Authorization and lifecycle defects

**HOD was blocked from scanning.** `POST /attendance/scan` gated on
`[STUDENT, FACULTY, ADMIN]` while the service beneath it explicitly granted HOD, and the
frontend routed HOD to the scanner page. A department head scanning a ticket got a
guaranteed 403. `Role.HOD` added to all three affected routes (scan, assign volunteers,
attendance stats) — this also closes the previously deferred NEW-003.

**Students could register for events in the past.** Nothing checked `event.date`, and status
stays `APPROVED` indefinitely. `registerForEvent` now refuses once the event has started.

**Events never left `APPROVED`, silently stalling the OD pipeline.** Since OD generation
requires `COMPLETED`/`ATTENDANCE_VERIFIED`, the whole pipeline waited forever on someone
remembering to click through statuses. `EventsService.advanceLifecycle()` now advances
`APPROVED`/`REGISTRATION_CLOSED → ONGOING → COMPLETED` on the clock. It deliberately stops
at `COMPLETED`: everything past that point is a human signing off on who actually attended,
and must never happen automatically.

**Email was dead code.** `notifyUser` only sends mail when passed `{ email: true }`, and no
call site did — nodemailer had never sent anything. Email is now on for the things a student
must not miss: registration confirmed, payment approved or rejected, waitlist promotion,
hold expired, OD ready, OD revoked, and the day-before reminder. In-app announcements stay
in-app, to avoid turning every organiser post into an email blast.

**Organiser revenue and waitlist counts were always zero** (the deferred NEW-002).
`getEvents` now returns `waitlistCount`, `activeCount`, `revenueCollected` and
`revenuePending`, via grouped queries scoped to the page's event ids.

---

## 4. What was added to make it deployable, not demonstrable

### Public OD verification — `/verify/:verificationId`

Certificates printed a verification ID that **nothing could check**. That made the
"verifiable" letter unverifiable, which is most of the point.

- `GET /od/verify/:verificationId` — public, unauthenticated, rate-limited. Returns the
  minimum needed to corroborate the printed page (student name, department, event, check-in
  time, approver, revoked status) — no emails, no ids, no roll number, since anyone holding
  a verification ID can call it.
- Every certificate now carries a **scannable QR** pointing at that page, plus the URL in
  text as a fallback. A failed QR render never blocks issuing the letter.
- `frontend/src/pages/VerifyOD.tsx` — a public page outside the authenticated shell that
  leads with the verdict, because the audience is a professor holding a piece of paper who
  is not signed in and never will be.
- Revoking a letter now notifies the student, and the public page reports it immediately, so
  a withdrawn letter cannot keep circulating.

### The gate scanner, rebuilt for a queue

It stopped after every scan and required a tap to continue — at a gate with a queue, the
volunteer becomes the bottleneck.

- Successful scans clear themselves after ~2 seconds and the camera resumes; failures hold
  longer, because those are the ones a volunteer must read and act on.
- The student's **name is shown at display size** — the volunteer's actual job is matching it
  to the face in front of them.
- An in-flight guard fixes a real bug: the QR library fires on every decoded frame, so a
  ticket held steady posted several times and the student saw a spurious "duplicate scan"
  error for their own check-in.
- A session log of recent scans, and an explicit offline state, because venue wifi is bad.

### Payment details are no longer fabricated

The payment dialog was titled "Simulated Payment Gateway", carried a **"Simulate Reference"
button**, and displayed a hardcoded fake UPI ID and account number. Shipping that to
students would have collected real money into a made-up account.

The simulate button is gone. Collection details are now read from deploy-time environment
(`VITE_PAYMENT_UPI_ID`, bank name/account/IFSC — see `frontend/.env.example`), with
copy-to-clipboard on each, a real `upi://` deep link, and an honest warning when nothing is
configured rather than a plausible-looking fake.

### Background jobs, and a mobile-sized bundle

- `backend/src/jobs/scheduler.ts` gathers the three sweeps (hold expiry, lifecycle, day-before
  reminders) in one readable place, each idempotent, each running once at boot so a restart
  reconciles anything missed while down. Reminder dedupe uses the audit log as its marker,
  avoiding a migration for a scheduling detail.
- Route-level code splitting: the entry bundle went **1.5 MB → 548 KB (179 KB gzipped)**. The
  QR library (372 KB) and the charting library (356 KB) now load only for the people who
  need them. This matters when a thousand students open the site on phones at a venue.
- Notifications endpoint is genuinely paginated and returns an unread count — the bell's
  "load more" was comparing against a `total` the server never sent.

---

## 5. The interface, rebuilt on `design-template.md`

The tokens are transcribed into `frontend/src/theme/tokens.ts`; the MUI theme is built from
them in `frontend/src/theme/createAppTheme.ts`. Nothing should inline a hex, a radius or a
font size outside those two files.

Two template rules drove most of it, and both are easy to break by accident later, so both
are enforced structurally rather than by convention:

- **One accent.** Action Blue on light, Sky Link Blue on dark, carrying every interactive
  element. MUI's `secondary` is deliberately a neutral, so a component reaching for it lands
  on something quiet instead of inventing a second accent.
- **Chrome casts no shadow.** The entire MUI shadow scale is flattened to `none`, so no
  component can quietly reintroduce one. Elevation comes from a surface changing colour or a
  backdrop blur on something that genuinely floats. The one drop shadow in the system is
  under the ticket mock on the landing page — imagery resting on a tile.

What changed on screen:

- **App shell** — replaced the 260px permanent sidebar with the template's two strips: an
  always-black 44px global nav over a frosted parchment 52px sub-nav, content full width
  beneath. The sidebar permanently stole a third of a phone viewport, and this is an app
  students use on their phones at a gate.
- **Landing page** — rewritten as alternating full-bleed tiles (light → dark → parchment →
  light → dark), the colour change acting as the only divider. Copy now describes what the
  system actually does rather than generic marketing.
- **Sign in / register** — no card. The template's light tile puts the headline directly on
  the canvas; a bordered box floating in an empty page is exactly the decorative chrome it
  tells us to remove. Fixed a real bug on the way: a missing `VITE_GOOGLE_CLIENT_ID` showed
  an error banner even though password sign-in worked fine. Google is now optional and
  degrades silently.
- **Type ladder** applied throughout: 17px body (not 16), weights 300/400/600 only, negative
  tracking at display sizes.
- Removed the hardcoded `#0a0d16` body background in `index.html` that was fighting the
  theme, and the four card drop-shadows in the admin dashboard.
- Fixed a React key collision: admins saw several nav links all labelled "Dashboard", keyed
  on the label. They now carry stable keys and distinct labels (Organizer / Approvals /
  Scanner).

Verified in the browser at desktop and mobile widths, in both light and dark.

---

## 6. What still needs a human

1. **No live-database run.** Docker was not running on this machine, so every change touching
   Prisma was verified by type-checking, contract tracing and reading — not by executing.
   Before shipping, run `docker compose up postgres`, `npx prisma migrate dev`, and walk one
   full flow: register → pay → approve → scan → approve attendance → generate OD → verify the
   printed QR. That is the single biggest confidence gap in this pass.
2. **Three of four pre-existing test suites still need Postgres**, so DB-backed coverage of
   the new logic (`submitPaymentReference`, `expireStalePending`, `advanceLifecycle`,
   `promoteNextWaitlisted`) does not exist yet. The QR tests are the model to follow: pure
   functions, no database, meaningful assertions.
3. **Forgot password** is still unbuilt, and now genuinely urgent — password sign-in is live
   and reachable, so a student who forgets has no recourse. This is a real feature (mail
   templates, reset-token endpoint, a page), not a fix.
4. **Payment details are per-deployment, not per-event.** A college collecting into one
   account is served; a department wanting its own account is not. That needs a schema
   change and belongs in its own pass.
5. **Offline check-in.** The scanner now *reports* being offline but still cannot record a
   scan without the network. Queueing scans in IndexedDB and syncing on reconnect is the
   right next step for real venue conditions.
6. **Single-instance assumptions remain**: the rate limiter, the socket connection cap, and
   the new job sweeps all assume one server process. The sweeps are idempotent, so
   multi-instance would duplicate work rather than corrupt data — but at that point they
   belong behind a real scheduler with leader election.

---

## Files changed

**Backend — added:** `src/jobs/scheduler.ts`, `src/tests/qr.test.ts`

**Backend — modified:** `src/utils/qr.ts`, `src/utils/pdf.ts`, `src/index.ts`,
`src/modules/attendance/{attendance.service,attendance.router}.ts`,
`src/modules/registrations/{registrations.service,registrations.controller,registrations.router}.ts`,
`src/modules/clubs/{clubs.service,clubs.controller,clubs.router}.ts`,
`src/modules/users/{users.service,users.controller,users.router}.ts`,
`src/modules/events/events.service.ts`, `src/modules/od/{od.service,od.controller,od.router}.ts`,
`package.json` (+lockfile — added `qrcode`), `.env.example`

**Frontend — added:** `src/theme/tokens.ts`, `src/theme/createAppTheme.ts`,
`src/pages/VerifyOD.tsx`, `src/pages/auth/AuthShell.tsx`, `.env.example`

**Frontend — modified:** `src/context/ThemeModeContext.tsx`, `src/context/LanguageContext.tsx`,
`src/components/common/{Layout,PaymentDialog}.tsx`, `src/pages/LandingPage.tsx`,
`src/pages/auth/{Login,Register}.tsx`, `src/pages/volunteer/VolunteerScanner.tsx`,
`src/pages/EventsList.tsx`, `src/pages/student/StudentRegistrations.tsx`,
`src/pages/admin/AdminDashboard.tsx`, `src/App.tsx`, `index.html`, `src/index.css`

**Root:** `README.md`, `feature_analysis.md`, `.claude/launch.json`

No commits were made — everything is left in the working tree for review.
