# acheva-management-WEB-UI — Management Portal

Angular 20 · standalone · signals · zoneless · SCSS · `npm start` → http://localhost:4400
Deployed at **management.acheva.app**. API base: `src/environments/environment.ts` → `BASE_URL`.

Where a university's **DVC** (one unique login) and **Exams & Records** (a
team) sign in — the user's design of 2026-11-13; "any other important staff"
will join later. Scaffolded from `acheva-admin-WEB-UI`'s shell; shares no code
with it at runtime.

## Who signs in, and how

- Accounts are **invite-only**. Acheva invites the DVC and the head of Exams &
  Records from the admin console (`/management` there); the head invites the
  rest of the team from **Team** here. `/register?token=&email=` shows what the
  invite is for, asks for a name and password, and signs them straight in.
- Session in localStorage: `acheva-mgmt-token`, `acheva-mgmt-refresh`,
  `acheva-mgmt-account`. **The refresh token is kept and used**
  (`AuthService.renew`, one renewal at a time; `error.interceptor` retries
  once on 401, then signs out). The admin console throws its refresh token
  away; this app must not, or the DVC is signed out every day.
- `AuthService.refreshAccount()` re-reads `/auth/management/me` when the shell
  loads, so a changed office or head flag shows without signing out.
- The server re-reads the account on every request: a deactivated member is
  signed out on their next click.

## Pages

| Path | Who | What |
|---|---|---|
| `/dashboard` | all | Counts per box, the sheets waiting longest |
| `/results` | DVC: **In progress · Approved** (the user, 2026-12-08). Exams & Records: To file · Filed · All | In progress holds what waits on the DVC (marked "Waiting on you", listed first, ticked to approve several together) and what went back to the Deans. Filters (faculty, department, session, semester, kind) and search (reg. no., name, department) live in the address bar |
| `/results/:id` | all | The sheet as the paper lays it out, Download PDF, the trail; a banner when it waits on you, another when it is the official record. DVC: Approve (optional note; the Dean, the HOD, the Course Advisor and Exams & Records are told) / Return to the Dean (reason required); Exams & Records: Mark as filed (optional note: where it is kept) |
| `/messages` | all | **Messages** (2026-12-09): chats and, for the DVC, **New announcement** (the whole university, one faculty or one department; everyone, staff or students — every dropdown a `mat-select`). The DVC chats with any member of staff (Heads and Deans listed, a search reaches the rest) and with Exams & Records; Exams & Records chat with the DVC. Live over the SSE stream, which `Layout` starts for the session; the menu item and the phone tab carry the unread count. On a phone an open chat hides the bars (`ViewportService.hideChrome`). `features/messages/` holds hand-kept copies of the admin console's chat files (`messaging.service`, `chat-thread`, `inbox-sync`, `message-day`, `message-ticks`, `readable-text`); a message notice on the bell opens its chat (`?c=`) |
| `/team` | head of Exams & Records only | Invite a member (link to copy), switch members off and on, withdraw pending invites |
| `/profile` | all | Name with titles, office, "In office since", the name sheets carry, recent activity (`/auth/management/me/activity`), the office before you (DVC); Edit name, Change password. Opened from the name in the header, or Account → My profile on a phone |
| `/complete-profile` | public | A held sign-in (a new DVC Acheva recorded): titles, name and a new password, then signed in |

**Names** (2026-12-08). Register asks for titles (the DVC must give one),
first, middle and surname through `shared/name-fields.ts`. That component has
title chips, a datalist of suggestions and a signing preview. It listens to
each control's `events` as well as the group's, because a group that is
already touched does not emit for a child's `markAllAsTouched`.
`core/official-name.ts` is a hand-kept copy of the staff app's. Show names
with `displayName`, which includes every title. A held sign-in is kept in
sessionStorage (`AuthService.held`) and `complete-profile` is public in both
interceptors.

Notifications: the header bell polls `/notifications`; a notice with
`meta.submissionId` opens that sheet.

**The Results badge** (the user, 2026-12-08: "so that the involved staff will
know to open it immediately"). `core/services/sheet-badge.service.ts` asks
`GET /management/submissions/waiting` every minute and on every page change;
the layout shows the count on the Results menu item and the phone's Results
tab (white on the active item). Acting on a sheet refreshes it at once. The
DVC's menu item reads "Results"; Exams & Records' "Approved results".

## The sheet — shared with the staff portal

`core/models/sheet.model.ts`, `core/sheet-format.ts` (+ spec),
`shared/sheet-view.ts`, `shared/sheet-pdf.ts` (+ spec) and
`shared/sheet-export.service.ts` have **hand-kept copies in
`Acheva-WEB-UI/src/app/@features/dvc-results/`. Change one, change both.**

- Every figure comes from the server (`acheva-nestjs/src/result-submissions`)
  and was frozen when the Course Advisor sent the sheet. Nothing is computed
  here. Read `row.grades?.[id]`: a row with nothing published may carry no
  `grades` (see `minimize: false` in `acheva-nestjs/CLAUDE.md`).
- The PDF is A4 landscape (A3 once 19+ courses would not fit), laid out like FUTO's paper: IG n top right, the
  header, DEPT/YEAR and SEMESTER/SESSION, course codes standing on end over
  their units, CURRENT/PREVIOUS/CUMMULATIVE, REMARK, then the sign lines filled
  with who signed and when — HOD, Dean, **DVC (Acad)** (the user, 2026-12-09:
  every person-read "DVC" says "DVC (Acad)"; dotted where nobody has; the
  Course Advisor's line came off 2026-12-09, the user's supervisor) —
  and a faint APPROVED watermark on the official record. **pdfmake cannot rotate
  text**: `SheetExportService.codeImage` draws each code on a canvas.
- **Download PDF is an issued document** (2026-12-09): it first calls
  `POST /management/submissions/:id/issue` (`issueSheet` in the results
  service), then prints the returned QR and `ACV-…` serial on every page and
  the sheet's standing in the header. verify.acheva.app shows that copy
  (kind `DVC_SHEET`). **No page holds more than 20 students** (`pagesOf`);
  each page repeats the heading, the table head and the sign lines.
- **Never give a table the class `grid`** — Tailwind's `.grid` makes it
  `display: grid` and the body stops lining up with the header.
- **A CORRECTED RESULT** (2026-12-09) carries scores corrected after the
  class's sheet went. It is `kind: 'CORRECTED'` with `correctionRows`
  instead of `rows`. The view and the PDF draw one table: SN, REG. NO.,
  NAMES, COURSE, UNITS; SCORE, GRADE, GPA, CGPA (and CGPA TODAY when it is
  set), each as WAS / NOW; then REASON. It prints on A4.
- **No `*` here**: the API sends the DVC and Exams & Records the rows
  without `missingMarks` (the user, 2026-12-09), so the grade prints plain
  and the footnote never shows.

## Phones (2026-11-30)

≤ 999 px (`core/services/viewport.ts`) the shell is an app: a top bar (page
name, back arrow on a sheet, the bell — its panel goes full width), tabs
(Home · Results · Team for the head · Account sheet). Sheet lists and
the team tables become cards (`mg-table--rows` / `--cards`, `mg-aside`,
`data-label`); the DVC's bulk approve and a sheet's Approve / Return / File
ride above the tabs; filters fold behind a Filters button; the paper sheet
scrolls sideways with a hint saying so.

## House rules

Brand blue only (`#2793FF`, `#77BBFF` and tints — no green), nothing heavier
than weight 500. Material's font is `Rubik, sans-serif` (with the fallback: a
select whose font had not loaded drew in serif). Global building blocks are `mg-` classes in `src/styles.scss`.
Dates are day first (`formatDate`), never the runtime's locale.

**Buttons and dropdowns (the user, 2026-12-09).** Every button has a border
and a 0.875rem, weight-400 label (`.mg-btn`, the sign-in submit, Material's
label tokens in `_button.scss`). A text action is `.mg-link`, a small
outline button (`1px solid #2793ff`, radius 8 px). Every dropdown is a
`mat-select` inside `mat-form-field appearance="outline"` wrapped in
`.mg-field.mg-field--select`, never a native `<select>` (the Results page's
five filters, which now include **Corrected** as a kind).

## Commands

```
npm start                                        # ng serve, port 4400
npx ng build                                     # production build (budgets)
npx ng test --watch=false --browsers=ChromeHeadless   # 22 specs
```

End to end: `npm run test:dvc-chain-ui` in `Acheva-WEB-UI` drives this app with
the admin console and the staff portal against the test API.

## Security: what may be typed, and encrypted bodies (2026-12-13)

The rules are in the root `CLAUDE.md` ("Security hardening").

- `core/security/input-policy.ts` is a hand-kept copy of the API's (and of
  the other three apps'): change one, change all five.
  `installInputGuard()` in `main.ts` applies it to every input, textarea
  and contenteditable as you type: a 500 limit (1000 in a textarea), a
  refused character dropped, a one-line hint under the field. The API
  judges by the key it receives (`fieldKind`), so a letter-length field
  must reach it under a long key name (`reason`, `note`, `description`,
  `body`…).
- `core/security/payload.interceptor.ts` (last in `app.config.ts`) seals
  every JSON body to the API with `X-Acheva-Payload: v1` and opens sealed
  answers and errors; `FormData` uploads go as they are. The message
  stream (`features/messages/messaging.service.ts`) sends the header and opens each frame with
  `openSseFrame`.
- The key: `ACHEVA_PAYLOAD_KEY` in `.env` (see `.env.example`) and on
  Vercel, the same value as the API's `PAYLOAD_ENCRYPTION_KEY`.
  `scripts/payload-key.mjs` writes it into the git-ignored
  `src/environments/payload-key.ts` before start, build and test; a
  Vercel/CI build without it fails on purpose.
