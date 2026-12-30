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
  rest of the team from **Team** here. A **Department Office** member
  ("Mathematics Office", 2026-12-13) is invited by their department's Head
  from the staff portal. `/register?token=&email=` shows what the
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
| `/old-results` | Department Office; **Exams & Records** (2026-12-21) | The department office's home (2026-12-13): their **alumni sets** (one per admission year), with **New set**. A department office account is sent here from every DVC page (`sheetOfficesGuard`), and `homeRoute()` picks it at sign-in; the sheets badge and the message stream never start for them. **Exams & Records** reach it from the menu too, for ANY department: a **Department** picker (grouped by faculty) comes first, New set waits on it, and the choice stays in the address (`?department=`), which the set and sheet pages carry on |
| `/old-results/sets/:id` | Department Office, Exams & Records | One set: each level with its session, both semesters and the sheets uploaded for each, **Upload a sheet** (or Upload on a semester), **Edit levels** (sessions, extra years; a level with sheets cannot go) |
| `/old-results/sheets/:id` | Department Office, Exams & Records | One uploaded sheet as a grid: every row editable while it is a draft or returned, each problem on its row (**To fix** stops the send, **To check** does not), Save and check, **Send to the Head**, Delete (a draft only: a sheet the Head returned is corrected, not deleted, 2026-12-26), the original file, the trail. Read-only once it is with the Head or approved |
| `/profile` | all | Name with titles, office, "In office since", the name sheets carry, recent activity (`/auth/management/me/activity`), the office before you (DVC); Edit name, Change password. Opened from the name in the header, or Account → My profile on a phone |
| `/complete-profile` | public | A held sign-in (a new DVC Acheva recorded): titles, name and a new password, then signed in. A new holder who already chose a password from a reset link is asked for titles and name only (`passwordRequired: false`, `needsPassword`) |
| `/forgot-password` | public | **Forgot password?** on the sign-in page (2026-12-24): the email address, then the same answer whatever it is ("If that address has a management account, a link…"). Any member: the DVC, Exams & Records, a Department Office |
| `/reset-password` | public | The emailed link (`#token=…`: the fragment never reaches a server). The link is checked first (whose password, until when; a used, newer or expired link says so, with a way to ask for another), then the new password twice, the rules listed under the box. A reset signs out every browser; this one signs in with no device code. `npm run test:management-reset-ui` in `Acheva-WEB-UI` (54) drives both pages, a phone, a partner's address and a new DVC holder |

**Old results** (2026-12-13, `features/old-results/`; the rules are in
the root `CLAUDE.md`, "Department Office and old results").

- `SetDialog` fills the levels from the admission year
  (`defaultLevels`: the department's level count, one session each);
  every session can be edited and extra years added. `UploadDialog` picks
  the kind (Official Grade Report or Semester Result), the level, the
  semester and, for a grade report, the course; it offers both CSV
  templates (`downloadTemplate`). The file goes as `FormData`, so the
  payload interceptor leaves it as it is.
- **Photos of a grade report** (2026-12-23): `UploadDialog` offers
  Spreadsheet or **Photo of the paper** for an Official Grade Report (never
  a Semester Result). **One photo per page, up to 6**, in page order (choose
  several at once, or take them one by one; ↑ and Remove reorder them).
  They are read (`OldResultsService.scan`) and **never stored, by the API or
  anywhere** (the user, 2026-12-23). Then `ScanReviewDialog` shows each row
  beside its own page: page tabs over the photo, the row's "p. N" under its
  number, and focusing a row's cell turns to its page; each page's printed
  maximums judge its own rows. Every
  cell the reader was unsure of is highlighted; an unsure score or grade
  starts EMPTY and needs typing, the reader's guess ("Use 5"), or "Blank on
  paper"; an unsure reg. no. or name needs "It’s right" or a correction.
  Clearing a cell is not "blank on paper". **Make the draft** sends only
  the checked rows, as JSON (`createFromPhoto`): a `PHOTO` draft with no
  original file, then the grid as usual. **Take a photo**: a phone or
  tablet opens its camera app (hidden `capture="environment"` input,
  sharper than a video frame); a computer opens `CameraDialog` with its
  webcam (Capture, Retake, Use this photo). A photo over 8 MB is redrawn
  smaller (`fitPhoto`, 4,000 px long edge) rather than refused. The table is
  `.scan-table`, never `.grid`. Spec: `scan-review-dialog.spec.ts` (10,
  built from the real FUTO sheet's row 35, a stray "S" read as 5). The API
  side is in `acheva-ocr/README.md`.
- **The grid** (`old-results-sheet`): cells carry the API's issues by
  `field` (`cellClass`). A Fix outlines the box in solid `#2793ff`, a
  Check tints it `#77BBFF`; the cell itself is marked only when it holds
  no input (`:has(.in)`), or the mark stretches to the row's height. The
  legend beside the count is dots, not squares, which read as tick boxes.
  Edits fire on `(change)` and mark the sheet unsaved; **Send** saves
  first. The grid fits 1440 px; on a phone it scrolls sideways under a
  "Swipe the sheet sideways" hint.
- **`mg-keep`** on a page heading keeps it on a phone (`styles.scss`
  hides `.mg-page-head h1` there, since the top bar names the page). The
  set and sheet pages use it, because their heading says WHICH set or
  sheet.
- The bell opens a notice with `meta.type === 'old-result'` at
  `/old-results/sheets/:sheetId`. The back arrow on a set or sheet goes
  back in history when there is any.
- The grid keeps unsaved edits when the window crosses 999 px (see
  "Phones": one shell, one outlet). `test:old-results-ui` checks it.
- **Exams & Records** (the user, 2026-12-21: "exams and record units can
  also upload results"): `departmentOfficeGuard` admits them, the menu
  shows Old Results beside their sheets, and the page text says "for any
  department". The API wants the department on every call
  (`context(department)`, `sets(department)`); a department that is not
  theirs to open sends them back to the picker. The Head of that
  department approves, and the bell's notice names the department ("The
  Head of Mathematics approved…"). `npm run test:old-results-records-ui`
  in `Acheva-WEB-UI` (21) drives it with the staff portal.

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
tab (white on the active item). Every save refreshes it at once ("Live
updates"). The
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

**One shell, one `<router-outlet>`, at every width** (the user,
2026-12-13: "management app is not a mobile app, but it should still be
mobile responsive"). The outlet sits in one `<main class="shell__content">`
outside every `@if`; the sidebar and top bar, or the phone's bar and tabs,
come and go around it, and `.shell--phone` switches the CSS. It used to
have two shells, one outlet each, so crossing 999 px destroyed the page and
lost anything unsaved. **Never put the outlet inside a viewport `@if`.**
The phone's Account sheet closes when the window widens.

≤ 999 px (`core/services/viewport.ts`) the shell is an app: a top bar (page
name, back arrow on a sheet, the bell — its panel goes full width), tabs
(Home · Results · Team for the head · Account sheet). Sheet lists and
the team tables become cards (`mg-table--rows` / `--cards`, `mg-aside`,
`data-label`); the DVC's bulk approve and a sheet's Approve / Return / File
ride above the tabs; filters fold behind a Filters button; the paper sheet
scrolls sideways with a hint saying so.

The sign-in, forgot-password and reset-password pages share
`features/auth/login/login.scss` (the forgot and reset pages point their
`styleUrl` at it). On a phone their inputs are 16 px (iOS zooms the page
otherwise), and the password eye and "Forgot password?" are 44 px tall.

## House rules

Brand blue only (`#2793FF`, `#77BBFF` and tints — no green), nothing heavier
than weight 500. **Write them as the brand variables, never as hex**
(`var(--brand-primary)`, `rgba(var(--brand-primary-rgb), 0.N)`, a
`color-mix(…)` tint): on a partner's address they are the partner's
colours (see "A partner's brand" below). Material's font is `Rubik, sans-serif` (with the fallback: a
select whose font had not loaded drew in serif). Global building blocks are `mg-` classes in `src/styles.scss`.
Dates are day first (`formatDate`), never the runtime's locale.

**Buttons and dropdowns (the user, 2026-12-09).** Every button has a border
and a 0.875rem, weight-400 label (`.mg-btn`, the sign-in submit, Material's
label tokens in `_button.scss`). A text action is `.mg-link`, a small
outline button (`1px solid #2793ff`, radius 8 px). Every dropdown is a
`mat-select` inside `mat-form-field appearance="outline"` wrapped in
`.mg-field.mg-field--select`, never a native `<select>` (the Results page's
five filters, which now include **Corrected** as a kind).
Show / hide password is the icon-only eye (`.login-field__eye`, with an
`aria-label`), as on the sign-in page; a text "Show" would be a button
and need a border. The complete-profile page's **Not you? Back to sign
in** (`.cp-cancel`) is an outline button for the same reason.
The one exception is the sign-in page's **Forgot password?**
(`.login-forgot`): a plain underlined link at the right, as on the staff
portal (the user, 2026-12-26).

## Live updates (the user, 2026-12-29)

Whatever is created, changed or deleted shows at once on the page that is
open, on the Results badge and on the bell, with no reload.

- `core/live-data.ts` + `core/interceptors/live.interceptor.ts`: every save
  that goes through is announced, and each open page reads its own data
  again. Coming back to the tab does the same, at most every 10 seconds.
- Someone else's change arrives as `data:changed` on the message stream.
  It carries nothing; the open page reads again, after a short random wait.
- A refresh that fails is tried again. If a save made here would stay unseen,
  one message says it was saved and the page needs a reload.
- When the stream is refused with a 401, an ordinary request renews the
  session (or signs out) and the stream connects again.
- **A new page calls `keepFresh(() => this.load(true))` in its constructor.**
  Its quiet load shows no skeleton and no error message, and leaves what is
  on screen when it fails. The newest request wins: cancel the one before.
- **Don't call `load()` after a save.** The announcement does it, and only
  after the server said yes: nothing is guessed on screen.
- **What is being typed is never written over.** An old result sheet is left
  alone while it has changes not yet saved. The DVC's ticks stay on the
  sheets that still wait on them.
- A write that changes nothing a page shows (signing in, a message, a read
  mark, a download's serial) belongs in the interceptor's skip list. A dry
  run is skipped already.
- Nothing is stored, so sign-out has nothing to clear.
- It is a hand-kept copy per portal. **Change one, change all.**

## Commands

```
npm start                                        # ng serve, port 4400
npx ng build                                     # production build (budgets)
npx ng test --watch=false --browsers=ChromeHeadless   # 41 specs
```

End to end: `npm run test:dvc-chain-ui` in `Acheva-WEB-UI` drives this app with
the admin console and the staff portal against the test API.

## Security: what may be typed, and encrypted bodies (2026-12-13)

The rules are in the root `CLAUDE.md` ("Security hardening").

- `core/security/input-policy.ts` is a hand-kept copy of the API's (and of
  the other four apps', the partner console's included): change one,
  change all six.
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

## A code on new devices (2026-12-20)

The rules are in the root `CLAUDE.md`. `core/security/device-sign-in.ts`
is the hand-kept copy; the login page swaps its form for
`features/auth/device-code-step`; an invite's sign-up trusts its browser,
so the first sign-in asks nothing (if the API asks anyway, register sends
them to sign in). The Devices card is on `/profile`. Covered by
`npm run test:device-code-ui` in `Acheva-WEB-UI`.

## A university's features (white-label §7, 2026-12-22)

A partner, or Acheva, can switch features off for one university (the
rules are in the root `CLAUDE.md`, "White-label partners").

- **The management portal is itself a feature** (`management`; a
  Department Office's is `old-results`). Off: the DVC and Exams & Records
  are refused at sign-in with the API's sentence ("Management portal is
  not available at your university."), and an open session ends on its
  next request with a 401 `FEATURE_OFF`. The interceptor treats that, and
  `UNIVERSITY_CLOSED`, as final (`FINAL_SESSION_CODES`): it signs out once
  and shows the reason, without trying to renew.
- `core/features/` holds the hand-kept catalogue (as in the staff and
  student apps: change one, change all four) and `FeaturesService`
  (`GET /features/me`: when the shell starts, when the account changes, on
  a page change once a minute old, after any 403 `FEATURE_OFF`; everything
  allowed until it answers). The menu items name their feature, and the
  routes carry `data: { feature }` with `featureGuard`: Messages
  (`messaging`) and Old Results, its sets and sheets (`old-results`).
- **A 403 `FEATURE_OFF`** refreshes the features, toasts the reason when
  it is the open page's feature or an action (not a GET; never on
  `/auth/` calls, whose pages show their own message), and on the
  feature's own page goes home (`/profile` for a Department Office, else
  `/dashboard`) and returns `NEVER`.
- Covered by `npm run test:feature-switches-ui` in `Acheva-WEB-UI`.

## A partner's brand (white-label §3, 2026-12-22)

On a partner's address this portal wears the partner's brand; on Acheva's
addresses nothing changed.
- The rules are in the root `CLAUDE.md` ("White-label partners" →
  Theming).
- The design as built is in
  `acheva-nestjs/docs/technical-design/white-label.md` §3.
- The full notes, with **the rules for new code** (no literal brand
  colour, no "Acheva" in copy a university's staff read), are in
  `Acheva-WEB-UI/CLAUDE.md` ("A partner's brand").

What is particular to this app:

- **`core/brand/` is the hand-kept copy.**
  - `brand-rules.ts`, `brand-now.ts` and `svg-brand-colours.ts` are
    byte-identical with the student portal's; the staff copies differ only
    in formatting.
  - `brand.service.ts` differs only in `APP`: the tab reads "<name>
    Management", the home screen "Management", and the manifest is the
    `management` one.
  - `public/brand-boot.js` is identical in the three apps. The loading
    screen stays blank on Acheva's addresses here
    (`data-acheva-mark="none"`), as it always was.
- **Icons**: an `<img>` of one of Acheva's SVG drawings takes
  `appBrandSvg` (`shared/brand-svg.ts`). On a partner's address it stays
  hidden until it is re-coloured (`brandedSvgSrc`), so Acheva's blues never
  show first. Add it to any new icon drawn in Acheva's blues.
- **`shared/brand-logo.ts`** (`app-brand-logo`) sits in the partner's
  branch of the side bar and the sign-in, register and complete-profile
  pages. **`shared/brand-footer.ts`** ends them.
- **Copy** reads `brand.name()`: the welcome toast, "Could not reach …",
  Old Results' intro, the profile.
- **The sheet PDF** (`shared/sheet-pdf.ts`, the staff portal's copy) names
  the brand, and its APPROVED / DRAFT watermark is the brand's colour
  (`brandHex`).
- **Email boxes** take their example from `shared/email-placeholder.ts`
  (a hand-kept copy of the staff portal's, specced): the team invite uses
  the head's own domain, and the sign-in, where nobody is known yet,
  `you@university.edu.ng`. Both said `futo.edu.ng` until 2026-12-22.
- Try it locally: `http://<slug>.localhost:4400`.
- Specs: 24 pass.
- Covered by `npm run test:white-label-ui` in `Acheva-WEB-UI`.
