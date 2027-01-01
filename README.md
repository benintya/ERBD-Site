# ERBD Site

AIESEC in UI's ER/BD document generator. It makes **Letters of Agreement** (Monetary / Non-Monetary) and **Minutes of Meeting** from FGL's official templates. Users fill in only the required details. Every document is kept in a searchable **History** and can be downloaded again, and partners live in a shared **Partners** database that everyone signed in sees.

**Live preview:** beside the LoA and MoM forms, the browser fills the same FGL template the server uses (`shared/docx.js`, docxtemplater) and draws it with docx-preview, so fonts, headings, tables and numbering are the real ones. Empty fields show as grey placeholders; the card being edited is outlined in amber and the field being typed in, in blue. Automatic page breaks can differ slightly from Word. On screens under 1100 px the preview opens from a button.

**Packages:** three sets (ER · Media partner, BD · Annual partnership, BD · Media partnership), defined in `shared/packages.js` and editable by developers in Settings → Package templates (stored in `app_setting.packages`). The signer's set opens first; any signer can use any set. Picking a tier fills its First Party points; monetary sets (BD) also switch the LoA to Monetary and fill the fee. Editing or adding a point switches to Personalized; the package numbers keep their colour in the form and preview only, never in the .docx. Example points use blanks (`# (angka)`, `[bulan tahun]`), and downloading is blocked until they're replaced. **Same as package** gives the Second Party the same Instagram Story and broadcast numbers (through the partner's own internal channels, no logo point) and follows the First Party's numbers until one of those points is edited by hand.

**Partner Database:** partners are Media partners, Sponsors or Exclusive partners (with their own type, e.g. Exclusive Booth Partner). Each can have three logo versions (main, dark-mode, black & white) in `partner_logo`, added by upload, drag & drop or an image link (the server fetches it once: http(s) only, no private addresses, 5 MB, images only; `LOGO_FETCH_ALLOW_PRIVATE=1` lifts the address check for tests). The logo wall ("Our {year} Partners") shows the partners of the year set by developers, minus "No obligation in LoA" ones, as a board of panels (Media Partners | Sponsors | one panel per exclusive type, stacked). It downloads as a PNG: the whole board (2400 px) or one panel only (1600 px). Each partner also has a stakeholder group and market-research date (both required in the editor), an outreach type (active: we reached them, passive: they reached us) and a contract period, filled from its LoA's agreement period. Partners whose contract has ended are Inactive and leave the wall until someone re-raises them with new dates (`POST /api/partners/:id/reraise { start, end }`). Visitors add and replace logos and partners; developers set years, remove logos, remove/restore/permanently delete partners and delete History documents.

**ERBD Visit:** the helper texts of the LoA and MoM forms live in `client/src/erbdVisit.js` (by page and section) for the coming visitor education cycle; the app doesn't show them yet.

The site is behind a **site password** (5 wrong tries per network → 15-minute lock). Developers also enter a **developer key** in Settings.

```
erbd-site/
├── client/                 Vue 3 + Vite front end
│   ├── src/views/          LoaView · MomView · PartnersView · HistoryView · SettingsView
│   ├── src/preview/        live preview data + highlight markers (DocPreview.vue, WithPreview.vue)
│   ├── src/fonts.css       Mont @font-face (add licensed files to client/public/fonts)
│   └── src/style.css       light + dark theme (CSS variables)
├── server/                 Node + Express API
│   ├── src/app.js          routes (also used by the Vercel function)
│   ├── src/index.js        long-running server: API + built client on one port
│   ├── src/generate.js     docxtemplater rendering + proof-photo insertion
│   ├── src/auth.js         site password, developer key, signed session cookie, lockout
│   ├── src/storage/        db.js (schema + queries) · index.js (Postgres or embedded PGlite) · legacy.js (v1.4 import)
│   └── templates/          fillable .docx made from FGL's templates
├── shared/logic.js         dates, durations, validation, LoA/MoM rules. Used by client AND server
├── shared/docx.js          template filling + proof photos, used by server AND browser preview
├── shared/partners.js      partner ⇄ LoA form conversion, partner validation
├── api/index.js            Vercel serverless entry
├── vercel.json · Dockerfile
└── tools/                  convert.py (rebuild templates), tests
```

## Run locally (Node 20+)

```bash
npm install
npm run dev                 # http://localhost:5173  (API on :3001, both auto-reload)

npm run build && npm start  # production: http://localhost:3001
```

## Access

| Who | How | Can |
|---|---|---|
| Visitor | Site password on the first screen | Make LoAs/MoMs, see and edit Partners, History (live mode: FGL links shown) |
| Developer | Visitor + developer key in Settings (lasts 3 h) | Also: development mode for their own session, signatories & links, change passwords, remove/restore partners, activity log, see `dev` documents |

- Passwords are stored as scrypt hashes in `app_setting.auth`. The defaults are the ones the LC chose in Dec 2026; set `VISITOR_PASSWORD` / `DEVELOPER_KEY` **before the first start** to use others, or change them later in Settings (developers). Both need 12+ characters.
- Changing the site password signs everyone else out. Changing the developer key ends other developer sessions.
- Sessions are HttpOnly signed cookies (30 days). The signing secret is `SESSION_SECRET`, or one generated once and kept in the database.
- Wrong tries are counted per IP **in the database** (so it works across serverless instances): 5 tries, then 15 minutes locked. Everyone behind one campus Wi-Fi shares an IP, so one person's wrong guesses can lock others for 15 minutes.
- **Development mode** is per developer session. While it's on, that developer's FGL links are hidden, their documents are marked `dev` (hidden from visitors' History) and their LoAs don't update the partner database. Any future integration must check `integrationsEnabled(req)` in `server/src/app.js` first.

## Settings

| Env var | What it does |
|---|---|
| `DATABASE_URL` | Postgres for everything. **Required on Vercel.** |
| `DATA_DIR` | Without a database: embedded Postgres (PGlite) in `DATA_DIR/pg` (default `server/data/pg`). |
| `SESSION_SECRET` | Optional. Signs session cookies. |
| `VISITOR_PASSWORD`, `DEVELOPER_KEY` | Optional. Initial passwords, read only on the very first start. |
| `DEV_MODE` | `true`/`false` forces development mode for everyone (e.g. preview deployments). Unset = per developer session. |
| `TRUST_PROXY` | Proxy hops to trust for the client IP (default `1`, right for Vercel). |
| `PORT` | Port for `npm start` (default 3001). |

## Database

Tables are created automatically on first request. Data from v1.4 (`server/data/db.json` or the old `erbd_*` tables) is imported once, while the new tables are empty.

| Table | Holds |
|---|---|
| `app_user` | One row per nickname (no accounts yet); `email` is ready for @aiesec.net sign-in later |
| `partner` | Partner organisations: address, postal code, sectors, bank details, notes. Unique name (case-insensitive), soft delete, `version` for edit conflicts |
| `partner_contact` | Representative / coordinator / other contacts of a partner |
| `document` | Every generated LoA/MoM: status, letter number, purpose, PIC, the exact form inputs, the .docx, `is_dev` |
| `mom_meeting`, `mom_attendee` | Meeting name/date and attendance of each MoM |
| `app_setting` | `config` (signatories, links), `auth` (password hashes), `session_secret` |
| `audit_log` | Who changed what (nickname + role) |
| `login_attempt` | Wrong-password counts and locks per IP |

Two people editing the same partner: the second save is refused with "X changed this after you opened it" and a button to reload the latest version.

## Deploying on Vercel

1. Import the repo in Vercel. `vercel.json` already sets the build, output folder and API function.
2. In the project, open **Storage** (Marketplace) and add a Postgres database (e.g. Neon). It sets `DATABASE_URL` for you.
3. Optional: add `SESSION_SECRET` (any long random string). Redeploy.

Without `DATABASE_URL`, Vercel keeps data in memory only: it is lost and not shared between instances, and sign-ins may randomly fail. The app shows a warning.

**Railway / Render / Fly / a VPS:** `npm install && npm run build && npm start`, or the `Dockerfile`. Attach a persistent disk at `/data` (the Dockerfile sets `DATA_DIR=/data`) or set `DATABASE_URL`.

Storage size: each LoA is about 1 MB (the template embeds its fonts and logo) and each MoM about 0.5–2 MB with photos. A 0.5 GB free database holds roughly 400–500 documents; partners and the log are tiny by comparison.

## Fonts

Headings use **Mont** at −0.08em letter spacing (= tracking −80). Body text uses **Lato** (bundled). Mont is a commercial font, so put licensed `Mont-SemiBold.woff2`, `Mont-Bold.woff2` and `Mont-Heavy.woff2` in `client/public/fonts/`. Until then, headings fall back to Montserrat.

## API

All routes except `/api/health` and `/api/auth/login` need the session cookie. Send `X-User-Nickname` so the server can record the PIC/editor.

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/health` | anyone | `{ ok, version }` |
| POST | `/api/auth/login` · `/logout` | anyone | `{ password }` |
| GET | `/api/auth/me` | visitor | role, devMode |
| POST | `/api/auth/developer` · `/developer/exit` | visitor | `{ key }` |
| PUT | `/api/auth/devmode` · `/api/auth/password` | developer | `{ on }` · `{ target: 'visitor'|'developer', password }` |
| GET / PUT | `/api/config` | visitor / developer | signatories, links |
| GET / POST | `/api/partners?q=` | visitor | list (with contacts) / create `{ partner }` |
| GET / PUT | `/api/partners/:id` | visitor | read / update `{ partner, version }` (409 on conflict) |
| DELETE, POST `…/restore` | `/api/partners/:id` | developer | soft delete / restore |
| GET | `/api/documents?q=` · `/api/documents/:id/file` | visitor | history (dev documents only for developers) / download again |
| GET | `/api/audit` | developer | activity log |
| GET | `/api/templates/:name` | visitor | the fillable template, for the live preview |
| GET / PUT · DELETE | `/api/partners/:id/logo/:variant` | visitor · developer | `color` / `dark` / `mono` logo (PUT multipart `file`) |
| POST | `/api/logo-fetch` | visitor | `{ url }` → the image, for logos added by link |
| DELETE | `/api/partners/:id?permanent=1` · `/api/documents/:id` | developer | permanent deletes |
| PUT | `/api/packages` · `/api/wall` | developer | package templates (`{ packages }` or `{ reset: true }`) · logo wall `{ title, year }` |
| POST | `/api/loa` | visitor | JSON `{ form, final, user }` → .docx |
| POST | `/api/mom` | visitor | multipart `payload` (JSON) + `photos` (JPG/PNG, ≤6) → .docx |

## When FGL updates a template

```bash
pip install python-docx
python3 tools/convert.py tools/tpl_src server/templates   # put the new .docx in tools/tpl_src first
node tools/render-test.js /tmp/check                    # optional: render samples to check
```

## Tests

`node tools/storage-test.js` (database) · `node tools/auth-test.js` (password, developer key, permissions) · `node tools/e2e.js http://localhost:3001` `node tools/e2e-preview.js http://localhost:3001` `node tools/e2e-partners.js http://localhost:3001`, `node tools/e2e-occasions.js …` and `node tools/e2e-google.js …` (start the server with `LOGO_FETCH_ALLOW_PRIVATE=1 SHEET_SYNC_ALLOW_ANY=1`; e2e-google runs the real Apps Script code against pretend sheets from `tools/gas-mock.js`) (browser flows on a fresh DATA_DIR; need Playwright + Chrome).

⚠️ No login: anyone with the URL can use the site and change shared settings.

## v1.9.0: greetings, occasions and the Google Sheet backup
- **Greetings & occasions** (Settings, developers): one greeting per visit, picked for the time of day (Jakarta time);
  during an occasion its greeting, top-bar colours and images take over. Uploaded images are stored in the database (`app_asset`).
- **Google Sheet backup** (Settings, developers): copy the script shown there into the sheet's Apps Script, deploy it as a
  web app (execute as Me, access Anyone) and paste the web app URL. After every partner change the server rewrites the
  sheet's "Partners" and "Contacts" tabs (site → sheet only). `tools/sheet-sync.gs` is the same script without the secret.

## v1.10.0: ESSM, IG content requests, FGL form, templates and added fields
- **Google connection** (Settings, developers): one Apps Script (version 2, `tools/sheet-sync.gs` without the secret) does the
  backup, feedback emails, Drive files, and reading/writing ESSM and the marketing synergy tracker. "Test connection" checks it.
  The Google account running it needs edit access to every sheet it writes.
- **ESSM**: each partner goes into the month its contract starts (Feb–Jan term), on the first empty row of that month.
  Names are matched loosely (`shared/match.js`: "pt php" = "PT Pertamina Hall Prime"); unsure matches are asked in Settings → ESSM.
  Modes: Off / Prepare only / Automatic. Locked sheet (1st–3rd) → nothing written, the queue waits. Formula columns are left alone.
- **Daily job**: `vercel.json` runs `/api/cron/daily` at 01:00 UTC (08:00 WIB). Set `CRON_SECRET` in Vercel's environment variables.
- **IG content request** (LoA step 5, or a partner's ESSM details): Content Brief (.docx, saved in Drive) + rows in MKT's tracker.
  Stories need ≥3 days; a Feed under 14 days needs "coordinated with MKT" ticked.
- **FGL number request**: "Save draft to Drive" (view-and-comment link), "Open pre-filled request form" (answers in the URL, no sign-in),
  and the latest 5 numbers from the Letter Tracker. Second Party/Recipient = the partner's legal name.
- **Templates** (Settings, developers): drop a new .docx per document; it must keep every blank the built-in one has.
  Up to 15 versions are kept; one click goes back to any of them or the built-in one.
- **Added fields** (developer mode, in any LoA/MoM section, or a whole new section): each gets a blank like `{x_npwp}`
  (dates also `{x_tag_en}`) to put in the template.

## v1.10.1
- ESSM: edits on the site now update the partner's existing ESSM row (only the cells that changed, so what people typed
  elsewhere stays). If rows were inserted, the row is found again by name; if it can't be found, Settings → ESSM says so
  ("Find it again").
- Google connection: the script now comes with a manifest (`tools/appsscript.json`) listing its permissions, and the
  `authorize` function checks Sheets, Drive and email in one run.

## v1.10.2
- Protected sheets: only cells the site actually writes are checked, warning-only protections and "except certain cells"
  are respected, and the error names the protection and the account to add.
- ESSM rows written by v1.10.0 are updated by row number even after a rename; a row that can't be found can be pointed
  to ("Which row is it now?") instead of being added again.

## v1.11.0
- Stakeholder groups: NGO / Communities, BEM/HIMA inside UI, BEM/HIMA outside UI (all three go to ESSM as
  "NGO/Community/Student Organization"), plus FMCG & FnB, Tech Company, Financial (Bank & Insurance), Consulting,
  Energy, Materials & Industrials, Health Care, Communication Services, E-Commerce and Retail, Education, Others
  (written to ESSM under the same names). Existing student-organization partners became NGO / Communities.
- Settings → ESSM → "Partners only in ESSM": bring ESSM rows into the site (developers). ESSM's contacts are never read;
  contract dates stay blank ("Dates unknown"); Inactive rows count as ended. Imported partners stay linked to their
  row, so site edits update it. Apps Script version 3 (reads the links behind "Here" cells and the sheet's date locale).

## v1.12.0
- LoAs in Drive: every downloaded draft (Word) and numbered LoA (PDF, converted by Google) goes into the LoA folder
  (Settings → Google connection), sorted into Q1 (Feb-Apr) … Q4 (Nov-Jan); anyone with the link can view. Needs Apps
  Script version 4 with the Drive service (paste the manifest again, run authorize, deploy a new version).
- ESSM in two tabs: ER groups → "[ER] 1.1 …", BD groups → "[BD] 1.1 … Partners" (BD's own layout: prospected support,
  sales checklist, invoice link, final project support). Groups now list [ER] Other and [BD] Others separately.
- Re-raise count from ESSM (rows marked Re-raise, or one partner in several rows) as a corner ribbon on partner cards.
- PIC from AIESEC = the nickname of whoever added the partner; visitors can't change it or their nickname.
- MKT Request is its own tab: IG Story and IG Feed are separate requests; several Instagram accounts, "@" added automatically.
- Smaller things: dark = chosen package set, "Bahasa Indonesia"/"English" in normal case, "Same as package" includes the
  logo point, red × in search, clearer back button, re-raise needs new dates, "Passive approach" on cards.

## v1.13.0
- MKT Request: IG Story (tab 7 only; a date and time per story, "same day" / "same time", times typed as 19:30) and IG Feed
  (a Content Brief made with a live side-by-side preview, saved as a Google Doc in the brief folder, added to
  "6 | content request" with D-7, plus its post in tab 7). Each ends with an editable, ready LINE message; developers
  set MKT's team leader and the message templates (Settings → MKT messages). Apps Script version 5.
- LoAs and MoMs go to the maker's department folder (EwA, iCX, BD; ER and everyone else in ER's), Q1–Q4.
- Settings: developer cards in a new order, "You" and "Leave developer mode" hidden for developers, ESSM list folds after 10,
  site logo upload. Feedback pops up after an hour of use and asks for a 1–10 rating.
- Partners: a change log (who changed what) in each partner; smaller black re-raise ribbon.
- Narrow screens: short tab names (LoA, MoM, Pardat, MKT Req) instead of wrapping.

## v1.14.0
- BC Book (new tab): the Infoblasting Tracker as a calendar. Everyone sees what's booked, coloured by department
  (FGL red, TM light blue, ER green, BD purple, MKT deep blue, EwA yellow, iCX blue, oGTa cyan, oGV orange; iGV/iGTa count
  as iCX). Clicking an empty, upcoming hour books it as "Dept - Event (Name)" and colours that cell; filled cells are
  never changed. Long events show 20 words. Developers add the tracker's link in Settings → Google connection
  (tabs are named like "DECEMBER 26"). Apps Script version 6 (cell colours).
- IG Feed: one posting date ("How many posts" above it), no link sticker or details, Content Information above the pages
  (in the form and the document), title / product / type / pillar / copywriting / visual guide required, different grey
  examples per page, type and pillar start empty. Under 7 days needs MKT's permission key (Settings → MKT messages;
  starts as "nunuasik", never sent to visitors).
- IG Story keeps the normal width; the page only widens for the IG Feed preview. Date boxes are as tall as the others.

## v1.15.0
- ESSM: re-raised (and new) partners whose contract starts later this term are written right away, in the month they
  start (they used to wait until the start date). Ones starting in the next term show as waiting, with the reason. Rows of a
  partner's earlier periods aren't offered for import again.
- MKT Request opens on IG Story. IG Story mentions accounts ("@"), and each story has its own content link, link sticker
  and details (one tracker row per story; identical stories share a row).
- BC Book: department chips in the site's style; weeks fold ("Show week 2 · 6–12 Dec · 7 booked"), this week starts
  open; the booking box opens in the middle of the window.

## v1.16.0
- Draft tabs for LoA, MoM and MKT requests, like browser tabs: each visitor keeps several drafts in their browser, named
  after the partner / meeting, with "+" for a new one and × to close (closing deletes that draft). The forms sit on the
  tab's panel. The first tab keeps the draft from before.
- File names: "[LoA] AIESEC in UI x Partner", "[MoM] AIESEC in UI x …" (the meeting name) and
  "[Content Brief] AIESEC in UI x Partner", for the Word files, PDFs and Google Docs.
- The download unzips into a folder named after the version (erbd-site-vX.Y.Z).

## v1.17.0
- Logo wall → Edit wall (anyone): show only some kinds (media / sponsors / exclusive) or stakeholder groups, click logos to
  hide them, and set the space beside and above/under logos in cm (on an A3 poster of the wall). Kept in that browser; the
  download follows it. Logo tools: remove a logo's background (from the edges, or also inside letters), make it all
  white, trim, download as PNG; all in the browser.
- Settings → Information (everyone): when changes and trackers update, who has the developer key, who can delete partners…
- Partner changes sit quietly under Save / Cancel, fading out and scrollable. Project support buttons use the ESSM colours.
- IG Story: content link, sticker and details on one line per story. Draft tab panel a touch darker than the page.
  Logo upload boxes stay side by side until the window is really narrow.

## v1.18.0
- MoM: a Partner field (examples and the meeting-name example follow it; "[Partner]" must be replaced), date | start | end on
  one line, "Presenter" (was Chair) and the note taker can't be the same person, every attendee needs a role, presenter
  and note taker required. MoM roles are editable (Settings → MoM roles).
- MoM next steps: download → saved in Drive (Google Doc FGL can comment on + PDF in the partner's folder, links to copy)
  → pre-filled FGL QC form → live MoM Tracker (last 5, pick the department; starts on yours).
- Drive by functional: PR, NM, OR, SBG, Partnership iCX/EwA → TEMPLATE (drafts as Google Docs) and
  FEB-JUL|AUG-JAN / Q1|Q2 Signed X / AIESEC in UI x Partner (PDFs). Projects (Join AIESEC, LeadSeries, Global Village
  summer/winter): one folder each. Everyone else: as before.
- IG Story: the story's title on top, fields in columns. IG Feed: posts and pages stay in step. Preview rail fades into
  the page. Settings: links, FGL links, passwords and templates laid out in order.

## v1.55.0

- **Member access: ERBD member or Non-ERBD member.** Making a key (Settings → Members & access) first asks what the member can see.
  - **Non-ERBD members** never receive contact details. The server leaves them out of partners (contacts), partner history, speakers (WhatsApp, e-mail), saved replies and document history.
  - On the site, where contacts would be, they see a blurred box: "You don't have access to contact details" (partner form, speaker contact pop-up and form).
  - They can only download documents they made themselves. Saving a partner or speaker keeps its contacts as they were.
  - Market Research keeps working as before (contacts hidden until Show, every Show logged).
  - The member list shows ERBD / Non-ERBD; click it to change. New route `PUT /api/members/:id/access`; `POST /api/members/:id/key` takes `{ access }`.
  - Without member keys (site password + nickname), everyone sees contacts as before. Developers always do.
- **National leaderboard: no more 504.** The last step used to ask the server for all 26 LCs at once. Vercel's servers don't share their memory, so that request often read every tab again and ran past the 30-second limit. Now the page puts the ranking together from the one-LC-at-a-time requests, and an LC that times out is tried again. A 504 now says "The server took too long (Google Sheets can be slow). Press refresh to try again." instead of "504".
- **Newsletter quarter**: the quarter picked in Settings → Partners & messages → After the partnership is the one everyone uses (messages, reminders, SnD checklist) until it's changed again. "Follow the calendar" goes back to the current quarter.
- **Loader year**: another year is now set in Lato Bold in exactly the box of the logo's 2026 (before: Montserrat ExtraBold, stretched wider).
- **Developer settings tabs**: an icon on each tab.
- **Speaker rows**: details on the left (name, role, company, expertise: long text wraps onto the next line, never cut); PIC, event and date stacked on the right, fading at the edge; contact, profile and edit buttons under the details; NPS and Survey under the meta. In a narrow card, the meta goes under the details. Toolbar: search, filter, bell, refresh and "+ Add new" share one 40px height.
- **Links: the site and ESSM hold exactly the same links.** Pitch deck / proposal, MoM and LoA links (and BD's invoice), for every partner row the site wrote or matched in ESSM.
  - Pasted, revised or removed in ESSM: the site takes it on the next Refresh in the Partner Database (or the daily 08:00 job). Each partner updated shows a pop-up "<partner> is updated" with what changed. A cell counts as removed when it's empty, or when it still says "Here"/"Link" but its link was removed.
  - Added, revised or removed on the site: ESSM gets it right after saving (and on Refresh).
  - Changed on both sides since the last sync: the site's wins. A cell with other text and no link (e.g. "pending") is left alone.
  - An LoA link removed in ESSM also unticks "LoA signed", so the partner turns Inactive.
  - Logged in the activity log ("Updated from ESSM: …"). Contacts are still never read from ESSM.
- **Active / Inactive goes by month.** A partner is Active from its start month through its end month (with a signed LoA), and Inactive from the month after. This is the same on the site and in ESSM's 1.1 tabs.
- **SnD (1.2 During & Post-Experience): past the end month → Finish.** Rows set to Active or Break whose END month has passed are set to Finish in ESSM's STATUS column, by the daily job and the Partner Database's Refresh. Blank statuses stay blank.
- **Partner cards**: the approach (Passive / Active) is gone; a person icon and the PIC sit next to the score.
- **Speaker contact pop-up** stays on screen (it was cut off at the left edge, and could stretch when it opened upward).
- **Market Research canvas**: the Makara loader shows while a partner's canvas opens.
- **National leaderboard (MedApp, ExRep)**: Google's whole answer now counts towards the time limit, so the server always answers before Vercel's 60 s cut-off (no 504 page). Each LC's numbers are kept for 20 minutes (a day for earlier months) for every server copy, so a reload is instant. When Google is slow, the last numbers are shown with their time. An error has a Try again button.
- Tests: tools/e2e-v155.js; e2e-v141/143/145/153/154 updated.

## v1.54.0

- **Leaderboards: LC or National** (ExRep, MedApp): an LC | National switch on the leaderboard.
  - LC is as before (our members' podium).
  - National shows the podium of the top 3 LCs, AIESEC in UI's rank ("#5 of 26"), and one column per LC (valid and sent; AIESEC in UI in yellow). The data is read LC by LC, with a line saying which LC it's on.
  - Developers set which view opens first in Settings → Google & ESSM → Trackers → Leaderboard view. The default is LC. New route `PUT /api/leaderboard-view`.
- **Loading**:
  - MR, Database, SnD & FIN, Infoblasting, Support, ExRep, MedApp and Collabs show their loading screen the moment they open, with the Makara logo already drawn.
  - One animation per screen: the per-line spinners are gone (a soft dot, a tick when done). The small "Loading …" line under the greeting has animated dots instead of a spinner.
  - The opening loader is medium-sized.
- **Refresh buttons**: every refresh button is the round Makara button (Database, speakers, Support cards, MoM/LoA trackers, MR board, IG mentions, press release requests, Settings cards). Infoblasting's is icon-only, at the right end of its row.
- **Dark-mode logo**: Settings → Look → Site logo → "Logo in dark mode" (optional; without it, dark mode uses the normal logo). Served at `/api/site-logo?dark=1`.
- **Pop-ups at the top right, under the top bar**:
  - "Poor connection" now shows only when the server really doesn't answer: a failed or slow request triggers two quick checks of the server, and the pop-up appears only if those fail or are slow too. It has **Retry** (checks again and closes if fine) and **Refresh**.
  - **Notifications**: anyone can post one in Settings → Notifications with a deadline (up to 60 days). Everyone sees it as a pop-up with who sent it until the deadline, and can hide it for themselves. Developers can remove one for everyone. Routes `GET/POST /api/notices`, `DELETE /api/notices/:id` (developer, audited).
- **Phone layout**: no page is wider than the screen. Search boxes take their own row; section tabs scroll sideways; the Database stacks (partners, then speakers); speaker rows put PIC · event · date and the buttons under the name; MoM attendee fields, MKT story date/time and the letter trackers' controls fit.
- **Speaker rows**: names keep at least ~170px, and when the speakers card is narrow (smaller laptop screens, phones) the name gets the full width with PIC · event · date and the buttons under it, so names are no longer cut to a few letters.
- Tests: tools/e2e-v154.js; e2e-v150 and e2e-v152 updated.

## v1.53.0

- **Overall NPS** (Database): one "Avg. NPS" capsule. Pointing at it shows "ER 9.33 | BD 9.2" in a bubble that floats over the page. Before, the ER/BD capsules slid out and made the buttons next to them jump to a second line; that moved the capsule away from the mouse, so it flickered.
- **Infoblasting**: the current week has a small green dot instead of a "This week" pill.
- **Market Research**: the search box, filter, refresh (now the round Makara button) and "+ New research" share one height and centre line. "Do not approach" is a dark outlined chip with a no-entry icon and a count bubble ("Rejected" keeps its red, with a ✕ icon).
- **Makara loader**: opening the site fades out to the sign-in. The yellow curtain opens only once, after the T&C and key. The logo sits a little higher, so it and the status lines under it are centred together.
- **Database layout**: partners get about two thirds of the width, speakers one third. A speaker row is name (role, company, expertise) | "PIC · event · date" above the buttons. A long name ends with "…", and pointing at it shows the whole name.
- **Partners are Inactive without a signed LoA**: no contract (LoA) link and "LoA signed" not ticked → Inactive (on the site and in the Google Sheet backup). With either one, Active until the partnership's end date. New "LoA signed" tick under the contract link in the partner form. In ESSM: site-made partners get the same Active/Inactive; ESSM's "Contract signed" tick (AQ for ER, AZ for BD) is read on import and ticked from the site when it's signed, never unticked from the site; a partner that came from ESSM with no signed LoA on the site keeps ESSM's own Active/Inactive.
- **Terms & Conditions**: commitments only (no "I understand that…" explanations). New version `2026-12-31.1`, so everyone agrees once more.
- **Developer mode**: Development mode and Maintenance are switches in the floating panel, above the changes and Exit developer mode (the maintenance end time opens from "until…"). Developer settings come in tabs: Google & ESSM · Members & access · Partners & messages · Documents · Look · Activity log · All. The last tab is remembered.
- Tests: tools/e2e-v153.js. Older suites open developer settings on "All"; e2e-v140/143/145/146/147/partners/occasions/v151 updated.

## v1.52.0

- **Makara loading animation** (from the Makara 2026 loading set, `client/src/makara/makara-loading.js`):
  - **Page loader**: the logo builds, its line runs between the claws, and on finish the disc fills the screen and tears open. It shows while the site opens, while it checks the sign-in, and from "I agree" until the site is ready, with a status line under the logo ("Opening ERBD Site…", then what's loading).
  - **Tab loaders**: the same animation, small, beside the list of what the tab is loading.
  - **Refresh buttons**: the round logo button on the trackers (ExRep, MedApp, Collabs), the partner wall and SnD & Finished; the yellow pill on Infoblasting. They animate while loading, then show a tick.
  - Left out: the sliding pill. The plain "Refresh" text buttons in Settings cards stay as they are.
  - Colours follow the light/dark theme. Reduced-motion settings are respected.
- **Loading animation year** (Settings → Site logo, developers): the year under "makara". 2026 keeps the traced lettering; another year is set in Montserrat in the same place. It waits in the panel until Apply. The sign-in screen gets it from the server (and each device remembers it for the first frame). New route: `PUT /api/loader-year` (developer, audited, 4 digits).
- Tests: tools/e2e-v152.js; e2e-v151 and e2e-v146 updated.

## v1.51.0

- **Sign-in order**: key (or site password + nickname) first, then the Terms & Conditions.
  - With member keys, the server checks the key and sends back the member's nickname, so the T&C open already signed ("Hi Tata, your key is right…", "I, Tata, hereby agree…"). Nobody types a nickname.
  - On a device that already agreed to this terms version, the button says **Enter** and it signs straight in.
  - The T&C checkbox on the first screen is gone.
- **Terms & Conditions written in the first person** ("I understand that ERBD Site is…", "I will keep my key…"). New version `2026-12-30.1`, so everyone agrees once more at their next sign-in.
- **The wrong sign-in form no longer shows on a new device.** Before, if the server didn't answer the "which sign-in?" question (a sleeping server can fail its first request), the page fell back to the password form. Now it tries three times and, if it still can't tell, says "Can't reach the server" with **Try again** instead of guessing.
- **Loading screens that say what they load**:
  - After agreeing to the T&C: a **Signing you in** screen listing what's loading (site settings, the partner database, …) instead of a blank page.
  - The first time a tab loads: an animated panel with its name and each request ("Loading the Infoblasting tracker, December 2026…", "Loading ExRep sheet: AIESEC in UGM, February 2026…"), ticked off as each arrives.
  - Later reloads show a small "Loading …" line instead of hiding the tab.
- Tests: tools/e2e-v151.js (replaces e2e-v1502); every suite updated for the new sign-in order.

## v1.50.2

- **Sign-in**: the site password form no longer flashes for a few seconds before the member-key form.
  - **Why it happened:** the page showed the password form by default while it asked the server which kind of sign-in the site uses. On Vercel that answer can take a few seconds (longer when the server has been asleep).
  - **Now:** a plain "Loading…" card shows until the answer comes in. The answer is also remembered on each device, so after the first visit the right form shows straight away.
  - The logo keeps its space while it loads, so the card no longer jumps.

## v1.50.1

- **ESSM import ("Partners only in ESSM")**: no more 7 at a time.
  - **Why it happened:** each import request read both ESSM tabs and then created partners one by one, and Vercel stops a request after 30 s. About 7 partners fit before it was cut off.
  - **Now:** each request stops by itself after about 18 s and says which partners are left. The page keeps going batch after batch until every ticked partner is in ("Bringing in… 12 / 40"). The ESSM read is kept for 5 minutes, so it isn't repeated for every batch.
  - **No duplicates:** a partner that sits in several months of ESSM is brought in once, also across batches.
  - **Two cards:** **New partners** (ticked) and **Look like a partner already on the site** (unticked, check each one), each with Select all / None.
  - The page no longer jumps down after an import.
- **Feedback**: a feedback that wasn't e-mailed (e.g. sent before the Apps Script was set up) has **Send again**, and every feedback has **Remove**.

## v1.50.0

- **Fixed: tabs drawn blank or mixed up** (Settings showing under the Database, MKT Req or MedApp blank). In v1.49.0, Infoblasting's week strip watched the list of weeks before that list existed. The error stopped Vue part-way through drawing the site, so whatever was on screen stayed there and other tabs never drew. The watch now comes after the list. If a part of the page ever fails to draw again, a red notice says so and offers Refresh (`app.config.errorHandler`). A new check (e2e-v150) clicks through every tab as a visitor and as a developer, and fails on any drawing error.
- **Connection notice** under the top bar:
  - "You're offline: some functions won't work until you're back online." when the browser is offline.
  - "Poor connection: some functions may not work or may be slow." after a request fails on the network, a 502/503/504, or slow answers from quick routes.
  - The notice clears itself once the server answers quickly again (checked every 15 s).
  - A request that can't reach the server now says "No connection: check your internet and try again."
- **Settings → e-mails**: "Send today's post-partnership e-mails now" and "Send today's 3-day reminders now" sit side by side, in black.
- **SnD & Finished**: each part of a line (partner, supply & demand, mandatory, optional, ESSM) is its own floating card. The partner's name, stakeholder chip and details have more room from the edge.
- **Speakers**: each speaker is its own floating card.

## v1.49.0

- **E-mails** (Settings → Google connection, by "E-mails left today"):
  - **Send e-mails**: a switch, on by default (bookings, requests, approvals, reminders). Setting `mailOn`.
  - **Post-partnership e-mails**: each morning (the daily cron, 08:00 WIB), the PIC gets an e-mail with the survey and newsletter links when it's time. That's the day the contract ends in the Database, or the first morning of ESSM's end month. One e-mail per partner per month (setting `postRemindersSent`), with the setting `postMailOn` to switch it off. The PIC's address comes from the member list (by nickname), otherwise the developer e-mails. The **Send today's post-partnership e-mails now** button runs it by hand (`POST /api/postexp/reminders`).
  - **E-mail limit**: when Google's daily limit is hit (or e-mails are off), nothing is sent. Whoever booked or asked sees "ERBD Site just hit its e-mail limit for today, so no e-mail went out. Please contact the person directly (WhatsApp or LINE)." After a limit error the site stops trying for 6 hours.
- **SnD & Finished**:
  - Each partner is a floating card with lower rounding, with no grid lines, and the list fades at the bottom while there's more.
  - "Newsletter" and "Survey" are in Lato, upright and black.
  - SnD chips are raised pills with an icon for their kind (Instagram, broadcast, adlibs, logo/poster, press release, follow & like, booth, or a star).
- **NPS on hover**: a proper card with a score ring, which survey it was, a verdict (promoter / passive / detractor), the numbers (recommend, satisfaction, answers, date) and the two answers as quotes. Speaker scores get the same card.
- **Speakers**: the expertise is in a calm blue instead of black.
- **Infoblasting**: the week cards are skinny (week and dates only) and fade at the right when there are more than fit.

## v1.48.0

- **Terms & Conditions** (`TERMS_VERSION` 2026-12-27.1, so everyone agrees again at their next sign-in): a new "Blacklisted partners" section.
  - No screenshots or recordings of the "Do not approach" partners, the reasons given for them, or who wrote those reasons, and no showing them to anyone outside AIESEC.
  - Why the blacklist exists, and why keeping it secret protects the brand.
  - Failing to comply means accepting any consequence the Executive Board decides.
- **Market Research**: a partnered partner's "How was the experience?" is just a note now (the + / − buttons are gone).
- **SnD & Finished**:
  - The title is now "Supply and Demand Proof and Finishing a Partner".
  - The columns are Partner | Supply & demand | Mandatory | Optional | ESSM. The partner cell shows the name, the stakeholder chip, then the PIC with its icon and the end date. Mandatory holds "Newsletter *" and "Survey *", each a row of Send | tick | Attach proof.
  - The send-to-ESSM arrow points up-right.
  - The survey list also shows the PIC and the end date.
- **Speakers**:
  - Each row shows the name, the role, the company (italic) and the expertise (bold italic); the event is beside them with PIC · date.
  - "Save to ESSM" has room above it.

## v1.47.0

- **Newsletter and survey proofs**: each Newsletter and Survey cell has **Send** on top and, below it, the tick next to an **Attach proof** pill. Drop a screenshot on the pill to upload it straight away, or click it for a drop-or-link box. On a narrow card the pill shrinks to a 📎 icon. The file is saved in the partner's Drive folder under "Post-partnership". ESSM has no column for these proofs, so they're kept on the site (setting `postProofs`) and sent along with ↑. A yellow "Proof ✓" pill means a proof is attached.
- **A partner's Drive folder**: LoA & MoM, `SnD/` (every SnD proof) and `Post-partnership/` (the newsletter and survey screenshots). The Drive picture in Settings now also shows the partner's folder, the SnD folder and the speaker files folder.
- **Bell reminders** (copy-ready, grouped by PIC, for the department group):
  - SnD & Finished (between the month and refresh): who hasn't had the newsletter and/or the survey, with the newsletter and ER / BD survey links.
  - Speakers (between the filter and refresh): speakers whose event has passed and who haven't answered the speaker survey, with its link.
- **SnD & Finished**:
  - The stakeholder group chip sits under the partner's name.
  - Clicking an SnD chip with a proof opens it.
  - The lines between rows use the same light colour as the speaker list.
  - In the SnD editor, "+ Add SnD" has room above it and Done sits at the right.
- **Speakers**: names (and numbers) are in Montserrat, and the sort is behind a filter icon.
- **Overall NPS**: hovering shows "ER 9.33" and "BD 9.23", with the capsule borders closed at both ends. A refresh button sits to the right of Edit wall (it reloads partners and scores).

## v1.46.0

- **Pop-ups keep the top bar**: the survey and newsletter messages, the SnD editor and Infoblasting booking all open below the top bar, which stays sharp and clickable. Before, the page lock also locked `<body>`, which made the sticky bar scroll away under the pop-up. Now only `<html>` is locked.
- **Overall NPS**: only the average shows; the ER (green) and BD (purple) averages slide out when you point at it. It sits right next to Edit wall.
- **Partner cards**: "Active approach" / "Passive approach" sits on the same line as the score, and the score pill is grey.
- **Partner Database filter**: sorting starts on Latest added. Contract and Outreach share one line, and the categories fit on one line (the panel is up to 640px wide).
- **Market Research**: "Latest added" also orders older entries that have no added date, using their first contributor's date.
- **ExRep / MedApp / Collabs**: the numbers in the exchange and speaking pills sit on the same line as their words.
- **SnD & Finished**:
  - The refresh icon spins while a month loads.
  - SnD chips are yellow.
  - Partner names are in Montserrat bold.
  - The supplies button is a pencil.
  - In the editor, removing an SnD is a small red bin, and every link box (here, speakers and newsletters) has a button that opens the link.
- **Auto Partnered**: when a line is sent to ESSM with both the newsletter and the survey ticked, a Market Research partner for it that's still on "Drafting contract" becomes "Partnered". The partner is matched by its Database link, or by name. The change is noted in its history and the activity log, and the line shows "MR → Partnered".

## v1.45.0

- **Overall NPS**: shown as overlapping capsules, "Avg. NPS 10 | 9.33 | 9.23". The second capsule is the ER survey average (green) and the third the BD survey average (purple); speakers show the average only. The answer count is gone. The server adds `overall.partnerEr` and `overall.partnerBd`.
- **Database**: the partner and speaker panes fade out at the bottom while there's more to scroll. The wall's "Download PNG" button is now a download icon, so it fits on the line with Titles on a wide screen.
- **Speakers**: the role is in italic, and the PIC now comes before the date.
- **SnD & Finished**: the PIC column is narrower, which gives the partner and supply columns more room. The survey list is wider, and "Send now" stays on one line.
- **Infoblasting**: the month's weeks sit side by side as cards (week, dates, the departments booked fading out at the right, how many are booked). Click one to see its hours below. The department legend row is gone.

## v1.44.1

- **Tick boxes**: every tick box on the site now looks like the Google Forms one (grey outlined square, purple with a white tick). This covers Show earlier terms too, Archived, Titles, Proker, the Database form and the rest. The on/off switches are unchanged.
- **LoA**: the **Proker** tick now sits right under the partner's legal name.
- **SnD & Finished**: the heading row covers the lines scrolling under it out to the card's edges, and the table has room on both sides so button shadows aren't cut.
- **SnD&FIN icon**: the two hands with a plain tick above them (the box is gone).

## v1.44.0

Includes v1.43.1 (below).

- **SnD & Finished table**:
  - Columns are now Partner | PIC | Supply & demand | Newsletter | Optional | Survey | ESSM.
  - The contact column and the ER/BD tag are gone. The PIC from ESSM shows with a person icon. Survey and newsletter messages still go to the partner's contact in the Database.
  - Headings are in Montserrat italic, not all caps, and sit exactly above their columns. Lines run between every column and dashed lines between the optional ticks.
  - Supplies show as chips with a "+" button that opens the editor.
  - The tick boxes look like Google Forms (purple when ticked).
  - "Send to ESSM" is now a round ↑ button.
- **Survey scores**: if a survey tab can't be read, the reason now shows under the heading.
- **Styling fixes**: some v1.43 styles used a colour variable the site doesn't have, which made the column lines, the back-to-top button and the empty tick boxes invisible. They now use the site's own colours.

## v1.43.1

- **Survey scores now read ESSM's live rows.** An answer counts when it has a name or an institution and a 1–10 score, even when ESSM's Timestamp shows #N/A or is blank. The summary row under the header is skipped. When the institution is empty, the partner is matched by the name instead (this was why the scores and Overall NPS showed "–").
- **SnD & Finished**:
  - Lines between the columns, and dashed lines between the optional ticks.
  - The headings fit their columns.
  - "No contact" now has **+ Add contact**, which opens that partner in the Database. A partner that isn't in the Database gets **+ Add to Database** instead. Contacts still come only from the Database, never ESSM.
- **Speaker numbers**: "1.", "2."… now sit on the same line as the name.

## v1.43.0

- **Database tab**: "Partner Database" is now "Database". Partners (left) and speakers (right) are the same height and each scrolls on its own, with a back-to-top button. The speaker side is wider (at least 520px).
- **Speakers**: search, sort, refresh and "+ Add new" sit on one line at one height. The number column is narrower and uses the speakers' font. PIC is shown with a person icon, and LinkedIn or Instagram profiles get their logo. Every row has a score pill ("–" until the speaker answers), a contact button (WhatsApp and e-mail kept on the site only; ESSM's are never read) and **✎ Edit**.
- **Edit speaker**: `PUT /api/speakers/:id`. It writes the speaker's ESSM row, after checking the row still holds their name. A blank WhatsApp or e-mail leaves ESSM's as it is. The edit is logged.
- **Overall NPS**: always shown in both headings. If a survey tab can't be read, the score shows "–" and its tooltip says why.
- **SnD & Finished tab** (between Database and Infoblasting, with a handshake-and-checklist icon). The left side is one line per partner: partner | contact | supply & input (popup) | newsletter ✓ + Send | partner visit / invitation / greeting cards | survey ✓ + Send | Send to ESSM. The right side lists who is due the survey, at the same height, scrolling with a fade.

## v1.42.0

- **Speaker Database** (next to the Partner Database): "Our {year} Speakers" lists speakers from ESSM's 5.0 Speakers Database whose event falls in this term. Each row shows name and role, event and institution, date and PIC, contact, and their speaker-survey score. You can search, sort (latest event, A–Z, score) and refresh.
  - **+ Add new** opens a popup with ESSM's columns. **Send to ESSM** writes the row; no one needs to confirm.
  - The MoM speaker briefing and speaker LoA (PDF: drop or link) are saved in Drive only (the speaker files folder), because ESSM doesn't ask for them.
  - Contacts follow the ESSM rule: WhatsApp and e-mail are never read from ESSM, so only speakers added here show them.
- **Survey scores**: every partner card shows that partner's 1–10 "would you recommend" answer from ESSM's ER (7.0) and BD (6.0) Post-Partnership Surveys. Speakers get theirs from the Speaker Survey. Point at a score to see the two reasons.
  - "Our {year} Partners" shows the overall partner score, and the speakers card the overall speaker score. Both are plain averages.
  - A survey answer whose name clearly matches a partner or speaker joins by itself. A likely match is asked once ("Is this the same?"), and anyone can answer. A developer can change it later.
- **SnD & finished partners** (after the Partner Database): the month's partners from ESSM's ER and BD 1.2 "During & Post-Experience" tabs.
  - ER rows: up to 8 supplies (IG Story, Group Broadcast, Adlibs…) each with proof. BD rows: SnD implemented, event finished and proof.
  - A proof photo or PDF is saved in the partner's own Drive folder (the folder of their contract file, in an "SnD" subfolder), else in the SnD folder.
  - Post-experience checklist: the newsletter and post-partnership survey are mandatory; partner visit, invitation and greeting cards are optional. **Send to ESSM** writes the row.
  - **The survey is due** on the day the contract ends (Partner Database). Without a date, it's due during ESSM's end month. **Send now** drafts the message (Selamat pagi/siang/sore/malam …) with the right ER, BD or speaker survey link, and opens WhatsApp to the partner's coordinator.
- **Settings → After the partnership** (developers): survey links, the three ready messages, each quarter's newsletter (Feb–Apr, May–Jul, Aug–Oct, Nov–Jan; PDF or link), the Drive folders and ESSM's tab names.
- **Apps Script version 13**: copy it again from Settings and deploy a new version, so proofs can be saved next to a partner's contract.

## v1.41.2

- **Exchange / speaking counts**: under the valid count, ExRep shows exchange vs non-exchange and speaking vs non-speaking; MedApp shows exchange-based vs non-exchange-based. Both count valid entries only. Collabs shows exchange vs non-exchange for all initiatives.
- **Compare with other LCs** can rank by Valid, Exchange or Non-exchange (plus Speaking and Non-speaking for ExRep). Collabs has no comparison: it lives in our own ESSM, which other LCs' data isn't in.
- MedApp: the leaderboard and Submissions cards end level.
- MR list: "Archived" and the rejection counts sit on one even line, and the counts are small coloured pills.
- Certificate: the card is longer, so the download icon has its own space beside the text.

## v1.41.1

- **Popups lock the page behind them** (support request, physmar forms, ExRep/MedApp/Collabs forms, LC comparison, new research). It no longer scrolls or shows through the top bar while you scroll.
- **New physmar opportunity / booking** fits between the top bar and the bottom of the screen, with more room under the buttons.
- **LC comparison** has a gap under the top bar again.
- **Program pictures**: while adjusting a picture (double-click it), drag the bar on its bottom edge to make it taller or shorter. The card grows or shrinks with it, and the size is saved.

## v1.41.0

- **Member keys** replace the site password and personal PINs.
  - A developer adds each member and presses **Make key** (Settings → Members & keys). The key, like `7KQ4-M9XP-2HTW-R8VN`, is shown **once**: copy it and send it to them. The site keeps only a fingerprint of it.
  - When a developer turns member keys on, the site password stops working and everyone signs in with their own key (no nickname, no PIN). Chrome offers to save it.
  - A sign-in lasts 3 months. 3 wrong keys lock that device for 15 minutes.
  - **New key** replaces a key, and **Turn off** blocks one; either signs that person out at once.
  - Members can't register themselves any more.
  - The developer key also works on the sign-in screen.
- **Maintenance** (Settings → Maintenance): members see "Sorry! For your better experience, ERBD Site is under maintenance until …" and can't sign in (anyone signed in is signed out). Developers still get in with the developer key.
- **Occasion themes off for everyone**: a developer switch in Greetings & occasions. People who turn themes on for themselves in Settings keep them.
- **Fixed**: in the LoA number request, the department showed twice. The amount box from v1.40.4 had broken the chain of conditions.
- **Project details**:
  - The subtitle sits under the title, smaller and in italics.
  - There's more room above Save.
  - **Others…** adds a plan of any length from 1 to 16 weeks.
  - Anyone can upload a project logo (PNG, JPG or WebP).
- **Connect**: project cards are skinnier, and LeadSeries logos all have the same letter height.
- Event lines use "|": `Pre-event | 27 Jun 2026 | place TBA | 80+ participants`.
- **IG Story**: the link to the content is required, with a note to make it accessible, and it lines up with the boxes beside it.
- **Back to the confirmation →**: after "Back to what I sent", one click returns to the confirmation without sending again. This applies to ExRep, MedApp, Collabs, MKT, custom sections and support requests.
- **Certificate**: a small download icon instead of "PNG", so the award line isn't covered. The tie line is smaller, and its wording changes from day to day.
- **Popups** (support request, new physmar opportunity and booking, ExRep/MedApp/Collabs) darken only the page below the top bar. You can switch tabs, and the popup is still there when you come back.
- Terms updated (keys), so everyone opens them once more.

## v1.40.5

- **Fixed: program pictures stuck at the top.** The picture was as tall as its own image, so moving it up or down did nothing. It now fills its frame, and dragging moves it in any direction.
- **iGV portfolio updated** from the new GV portfolio sheet. Every project now has 4-, 6- and 8-week plans, and project cards and Connect offer the 4-week plan too. The sheet export has no links, so each activity keeps its old resource link where the wording matches. A project someone edited before still gets the new plans it didn't have. To redo it from a newer sheet, run `python3 tools/import-gv-portfolio.py "<file>.xlsx"`.
- **ExRep, MedApp and Collabs**: "+ Add new ExRep / MedApp / collab" sits in the corner of the list. The form opens as a small popup over a darkened page, like support requests.
- **Potential media appearances** are hidden. A developer can show them again under Settings → Instagram; they then sit below the leaderboard.
- **Satisfaction rating**: asked within the first 5 minutes of use. The clock button asks again 20 minutes later. Once someone has rated, it never asks them again on any device. Ratings go to the backup spreadsheet's new **Ratings** tab: nickname, full name, department, functional, rating and reason. **Update the Apps Script to version 12** (copy it from Settings and deploy a new version), or the Ratings tab can't be written.
- **Research canvas**:
  - The status fits on one line.
  - The heads-up button is now ⚠ +.
  - The header is skinnier, with a smaller, squarer name box.
  - The panel button sits at the panel's top-right when the panel is open, and at the board's top-left when it's folded.
  - New program cards are a lighter grey (#e7e9ed), and cards that still had the old default grey turn lighter too.
- **Who's online**: the list is centred under the pill, on a darker blurred background, with a pulsing live dot before each name.
- **Look**:
  - Tabs that aren't open are a lighter grey, and the "+" matches them.
  - The Partner Database filter panel is skinnier.
  - The IG Story box floats.
  - The Collabs Exchange / Non Exchange counts are raised.
  - Infoblasting has a tilted megaphone icon.
- **Nav**: "Market Research" and "Partner Database" show in full while they fit and shorten only when space runs out. The nav was also measuring itself mid-animation, which shortened them too early.

## v1.40.4

- **Research canvas header & panel**: the header shows just the partner name, lined up with the panel. The side panel button sits at the board's top-left. "Also known as" is at the top of the panel: Enter adds a name, and a long list stays on one line fading out at the panel's edge (click it to see all). The Partner Database picker just says "Choose ▾". Tighter spacing.
- **Statuses**: Never been approached, Approaching, No response, Rejected (a "why?" note is required, with examples), Drafting contract, Partnered (how was the experience? + / − and a note), Do not approach (black card with a warning sign, note required). Picking a status saves it straight away. The "Status" label is gone. Old "Intro meeting done" and "Contract ended" still show where they're set.
- **Heads-up**: a note at the top of the panel for problems we had with a partner, shown to everyone; marked on the list tile.
- **New research** shows the panel and the starting board straight away (the board's title follows the name as you type).
- **Program cards**: description and date only (date in italics). Double-click the picture to zoom and drag it into place, or choose another.
- **Fixed**: selecting everything and dragging left lines with hand-made bends behind.
- **Who's online**: "N online" in the top bar; point at it to see nicknames and functionals (20 show, the rest scroll).
- **Tabs** that aren't open are a little darker than the page. **LoA**: on a money letter the amount isn't filled in for you (an example is shown) and the request form won't open until it's typed.
- Terms updated (online list, notes on partners).

## v1.40.3

- **"+" lines follow the pointer**: click a "+" and the line's end follows your pointer (no button held). Click a card to join it, or click empty board to leave it there with + New idea / + Connect to AIESEC program. Escape takes it away. Dragging still works.
- **Lines bend anywhere**: a selected right-angle line has a handle on every part. Moving a part next to a card leaves a short stub on the card and adds a bend. Bends are saved; double-click a handle to put the line back.
- **AIESEC cards fit when resized**: narrow cards put the logo above the title, and taller cards keep the coloured edge all the way down.
- **Connected to AIESEC**: a card joined through an idea now names the program it leads back to (with "via" the idea). A card that leads to no program is listed on its own, without "Not joined to a program".
- **Also known as**: a small box under the name in the header. Enter adds a name; only developers can remove one.
- **New research** opens straight into a canvas: type the name at the top and press Enter. Nothing is saved until then.
- "Research Canvas" text and the "Every department" filter are removed. Tiles on the same row are the same height.
- **MKT / MedApp new section** popup now darkens the whole page. **New support request** opens as a popup, and each team card is now the button.

## v1.40.2

- **Research canvas "+"**: pointing at a card shows only a "+" on each side (with a preview of the line). Clicking it draws a short line with **+ New idea** and **+ Connect to AIESEC program** at its end; ignore them and it stays a line. Dragging a "+" onto anything joins them.
- **AIESEC cards stay as they were**: each card keeps a copy of its product, project, logo, SDG and activity. If the project or product is changed or removed later, the card keeps showing the old version.
- **Header bar**: the partner name and "Research Canvas" are in a bar along the top, with a side panel button (like Claude's), Edit/Done, refresh and close. Tabs are removed; anything put on a tab in v1.40.0 is laid out to the right of the board under the tab's name.
- **Status card**: a pulsing status dot and a progress bar (Researching → Approached → Intro meeting → Being secured → Partnered).
- **Program cards** have a floating shadow. **LeadSeries logos** were redrawn on one baseline and sit in same-size boxes; LeadConnect is just "LeadConnect".
- **GV portfolio**: repeated week numbers fixed in the Heartbeat, Equify and Explorer 8-week plans.
- **Partner Database**: one filter icon next to Refresh (Refresh stays last) holds Sort (A–Z, Z–A, Latest added), Contract, Category and Outreach. **Market Research** has the same icon with just the sort.
- **Members & personal PINs**: nickname, full name, Gmail, department and functional each have their own box (pasting many at once is still there). Members whose functional is Network Maintenance, Public Relations, Outreach or Strategic Business Growth appear in Support requests by themselves.
- LoA: the "consultation" Yes/No card is half width; more room between the draft buttons. Blog: Keywords and URL boxes line up; more room above "Our blog requests" and "Our requests at national".

## v1.40.1

- **Research canvas hover buttons on every side**: pointing at a program, idea or sticky shows **+** (joined idea), **→** (drag a line onto anything: a program, an AIESEC card, an idea) and **Connect to AIESEC program** on all four sides. Connecting from a side puts the AIESEC cards on that side.
- **Easier to reach**: moving the pointer across the next card on the way to a button no longer switches the buttons to that card.
- **Lines**: a selected right-angle line has a handle on its middle part; drag it to move that part (double-click puts it back). Fixed: line thickness wasn't saved.
- **Resize from any corner**: every selected item has four corner handles; program and AIESEC cards keep the height you chose (they still grow to fit the words). AIESEC cards' handle was hidden before.
- **Drag to select**: dragging on empty space draws a selection box (big background cards only when wholly inside). Pan with scroll, Space + drag or the middle mouse button; viewers still drag to pan.
- "research canvas" and "how we'd work together" without capitals; the subtitle lines up with the partner name. Escape now ends editing a program card.

## v1.40.0

- **Research canvas tabs**: Chrome-style tabs above the board. Anyone can add (while editing), rename (double-click) or close a tab; version history covers every tab. Up to 12 tabs.
- **Research canvas panel**: "Research canvas" subtitle under the partner name; the left panel folds away ("‹ Fold" / "› Details"). The "How we'd work together" note in Connected to AIESEC is highlighted.
- **Pardat logo wall**: Black & white removed (Colour / All white logos). Transparent shows a checkerboard. Logos can be dragged next to each other to reorder (saved per browser; Reset clears it).
- **Background remover**: samples several edge colours, picks a tolerance automatically ("Auto"), follows gradients, cleans halos on soft edges and drops tiny specks.
- **Blog preview**: real A4 pages with page numbers instead of one endless page.
- **LoA number**: the field is empty until FGL gives the number; the format hint follows the request's department.
- **Back to my draft**: after sending (ExRep, MedApp, Collab, MKT request, custom sections, Support) a button brings back what you sent; Physmar shows what you booked.
- **Terms**: you must open the terms once per terms update; after that the checkbox is enough. Terms updated (MR contact logging, uploaded files, sign-in and PINs).
- **Leaderboards**: download the podium certificate as PNG; ties go to whoever got there first, with a grey note.

## v1.39.2

- **Market Research arrows:** arrows draw above the background cards ("paper") again and stay behind ideas and programs. Select an arrow and press **Forward** to draw it above every card, or **Backward** to put it back.
- **Brand colours:** oGV #f85a40, oGTa #0db9c1, AFL #ffc705, Global Village #aa1e80, AIESEC Member (Join AIESEC) a gradient from #0283ff to #4548db. iGV stays dark blue and LeadSeries #e64e40. Boards saved with the old defaults follow by themselves.
- **Host Family removed** from the products.
- **Product chips:** the words now come before the logo ("Incoming", then the Global Volunteer logo).
- **LeadSeries:** LeadTalk is now **LeadSummit / LeadTalk**. LeadCompetition, LeadSummit / LeadTalk and LeadExpo use their own logos.

## v1.39.1

**Market Research**
- **Connect window:** smaller and simpler. Product chips are filled with the product's colour and show its logo. Pick one and you see only its projects, as small cards: the project's logo, its SDG icon (the official UN icons), the name and one sentence about it, with the key words in bold.
- **GV project logos:** the 18 GV projects use the logos from the GV portfolio file.
- **LeadSeries agendas:** LeadCompetition, LeadConnect × LeadOpportunity, LeadVisit, LeadTalk and LeadExpo are filled in from the 2026 deck: date, place, size, theme, how partners can join and, for LeadCompetition, the timeline. Agendas have sections instead of 6/8 weeks.
- **LeadSeries colour:** #E64E40 everywhere (chips, cards, arrows). A saved list still on the old orange follows by itself.
- **Activity cards:** they show the project's logo and SDG icon. Their button now edits the connection: how you'd work together and why it fits, shown on the card. The same window can remove the card. Project details are edited from the Connect window.
- **Connected to AIESEC:** in the side panel the list folds after two, with a fade and "Show all".
- **Arrows behind ideas:** arrows now run behind ideas, programs and other cards (still above the big background cards), so they never cross the text. The card you're editing sits on top.
- **Closer "+" ideas:** they land about half as far from their card, in the nearest free spot. The "Connect to AIESEC program" offer moved to the right of the card, so it doesn't cover ideas below it.
- **Zoom:** zooming is faster (about 1.7× with the trackpad or Ctrl + scroll, 1.3× per button press).

## v1.39.0

**Market Research: connecting to AIESEC, activity by activity**
- The Connect window shows every product's projects at once as coloured cards, with no dropdowns. iGV lists its 18 Global Volunteer projects, each in its SDG's colour (Heartbeat: green) with an SDG badge. Other products list their own projects, with **+ New project** in each.
- Click a project to see its weeks and tick the activities to connect (one or more). Each activity becomes its own card beside the program: "iGV: On The Map", the week, the activity, "aiming to…" and its objectives, in the project's colour with its SDG badge. Each card is joined to the program by a right-angle arrow. Cards that grow push the next one down, and they're placed beside the Programs card rather than over it.
- **Edit details** on a card (or **Edit project details** in the Connect window) changes the project for everyone, including a card colour (by default its SDG's or its product's).
- Ideas (shapes and sticky notes) can connect to AIESEC too: point at one and press **+ Connect to AIESEC program**. That button is now Mont, italic.
- Products are whole coloured chips (no colour dots); **Change colour** sits beside each product's name.
- Arrows have three line styles: straight, **right angles** (new, rounded corners, like a flowchart) and curved. New mind-map branches and "+" ideas use right angles.
- Older whole-project cards (v1.38) still show as they were.

**Page widths**
- The blog article request is as wide as press release, LoA and MoM while its preview shows. With the preview hidden, press release and blog pages go back to the Media appearance width.

## v1.38.0

**Market Research: AIESEC projects as cards**
- Connecting a program to AIESEC now puts a **project card** on the board, joined to the program by an arrow. The card's header is in the product's colour ("iGV: On The Map", "AFL: Sociopreneurs") and has a 6 / 8 weeks choice. Below it, the weeks and their activities scroll inside the card and fade at the bottom.
- Point at an activity to open its details: title, aim, objectives and resource link.
- **Edit project details** (on the card) changes the project for everyone: name, description, and the weeks and activities of both plans. iGV starts from the Global Volunteer portfolio. Anyone can add a project for any other product or initiative from the Connect window.
- Product colour changes reach the cards. The side panel's "Connected to AIESEC" lists the cards (older connections written on program cards still show).
- Lucidchart-style offers: point at an idea or a program to get a **+** on each side. Pointing at a **+** previews a dashed "+ new idea" box, and clicking adds a joined idea there, ready to type. Program cards also offer **+ Connect to AIESEC program**.
- Neater ideas: "Type…" sits in the middle, and the selection replaces the border instead of drawing a second outline.
- The research template keeps Organisation background & values and Programs side by side; Notes and Alignment are gone (new boards only).
- Contacts have a hierarchy. Staff are indented under their head. **+ Add staff** adds someone under a head, and **+ Add their head** adds a head above someone in one click. Removing a head moves their staff up.
- Tight screens: the editing bar stays clear of Done / refresh / ×, and nothing on the board draws over the side panel.

**MedApp: Blog article request**
- A new sub-page next to Media appearance and Press release request, with draft tabs, following national's SEO guideline. It has:
  - an interactive title, a meta description (1–2 sentences) and keywords (the first is the main one)
  - the URL slug (made from the main keyword)
  - an opening paragraph in the guideline's "City, date -" format
  - subheadings (H2/H3), paragraphs, bullet points, numbering, blockquotes, links (`[words](https://…)`) and photos with caption, source and alt text
  - 1–2 of the blog's categories, the local chapter, a cover photo, and status Draft
- A live preview shows the article. SEO tips check that the keyword is in the title, the opening, the meta description, a subheading and the URL, and that photos have captions and sources.
- **Request a blog article** saves a Google Doc (editor access on) with the photos in the same Drive folder, then gives a ready message to the blog PIC on duty that day, with **Open LINE** and **Open WhatsApp**. On a day nobody checks (Sunday), it goes to the next day's PIC. "Our blog requests" lists what was sent.
- Settings → **Blog PICs** (developers): name, LINE, WhatsApp, days and hours, and the message. It starts as Marcellino Lung (Mon, Wed, Fri) and Raisha Aulia Ghaisani (Tue, Thu, Sat), 10:00–17:00.

**Custom request sections**
- **+ New section** next to IG Story / IG Feed (MKT Request) and next to MedApp's buttons. Anyone can make a new kind of request with their own fields: short text, paragraph, bullet points, date, number, link, choice, image upload and file upload, each optional or required.
- Sending one makes a Google Doc (uploads saved to Drive and linked) and a line with the notes in the section's request list. It also gives a ready message with LINE and WhatsApp buttons, for the person the section names (or by default MKT's team leader / the press release contact).
- Anyone can edit a section; whoever made it or a developer can remove it.

**WhatsApp next to LINE**
- WhatsApp numbers can be set next to the LINE IDs: MKT team leader (Settings → MKT messages), the press release contact (Settings → Trackers), and a slot's PIC.
- MedApp press release: **Open WhatsApp** next to Open LINE. MKT Request (IG Story and IG Feed) "Request added ✓": **Open LINE** and **Open WhatsApp**. Physmar "Booked ✓": **Open in LINE** next to WhatsApp.

**Other fixes**
- Settings → E-mails left today: the number is coloured green / yellow / red by thirds, with a small "/100" after it. "Resets in about X h Y min" is an estimate from the first e-mail sent in the last 24 hours, because Google doesn't say when the allowance refills.
- Physmar opportunity and booking forms: sending with an empty field scrolls to it and puts the cursor there. The PIC field is no longer marked red when only the PIC's e-mail is missing.
- The feedback pop-up's × no longer covers its title.
- Settings: the tracker targets and press release contact could fail to load their values for editing; fixed.

## v1.37.0

**Connections, Lucidchart style (fixes from v1.36.0)**
- Every item has 8 connection dots: the middle of each side and the corners. With the arrow tool (or while dragging an arrow's end), hovering an item shows them, and the arrow snaps to the nearest one; dropping elsewhere on the item picks the facing side.
- Lines leave straight out of their side, so curves and mind maps are tidy (side by side: right → left; stacked: bottom → top).
- Fixed: a new arrow didn't follow the mouse while being dragged, and a click with the arrow tool could leave a stray arrowhead. A click now draws a short arrow out of the item's side.

**AIESEC products & initiatives**
- On a program card (while editing): **+ Connect to AIESEC**. Pick a product or initiative (iGV, oGV, oGTa, AFL, Host Family, LeadSeries, Join AIESEC, Global Village, or one you add) and write how they could work together.
- For iGV: pick a project from the Global Volunteer portfolio (18 projects, with their SDG target and description), its 6- or 8-week plan, a week and a specific activity (with the portfolio's resource links).
- The connection shows on the card in the product's colour, and the partner page lists all of them under "Connected to AIESEC". Search finds them too.
- Anyone can add a product / initiative and change any product's colour (for everyone); developers can remove one.

## v1.36.0

**Fixes from v1.35.2**
- Program cards grow taller to show everything written in them (long descriptions included), and the card they sit on grows with them.
- "+ Add new program" can be dragged anywhere; clicking it adds the program on that spot (and the card under it grows to fit).
- Contact Instagram handles stay hidden until Show, like phone, e-mail and LINE.
- The partner page's details panel is a little wider, with room around its scroll bar.

**Board**
- Arrows: drag from one thing to another (or anywhere). They stay attached and follow when things move. Arrowheads (end / both / none), curved, dashed, thickness and colour. Drag an arrow's end to reattach it.
- Mind maps: the Mind map tool places a main idea; Tab (or "+ Idea") branches a new idea from the selected one, joined by a curved line.
- Tables: paste one from Google Sheets / Docs / Excel, or use the Table tool. Double-click to type in the cells; + / − rows and columns.
- Download the whole board as a PNG picture (download button at the bottom right), with its fonts.

## v1.35.2

- MR contributors are grouped by term: someone who edited in 2026 stays under 2026; when a 2027 member makes a change, they appear under 2027. Developers set the current term in Settings → Handover checklist (it defaults to this year).
- No all-caps labels on the MR page.
- Menu bar: every tab keeps its name, with its icon to the left. When the tabs don't fit, they scroll sideways with faded edges (no icons-only mode). The blue and purple pills meet edge to edge.

## v1.35.1

- Fixed: the Market Research page showed on every other tab.
- MR tab: search first, with refresh and **+ New research** next to it (the form stays folded until pressed), then the department filter and archived switch, then partners as small cards (name and status only), as many per line as fit. The status filter is gone.
- Partner page: the status is a highlighted card at the top; Partner Database is a list to choose from (a likely match is suggested), with Copy to Partner Database set apart below it; contributors show only their name, coloured by department (with a legend); contacts show the name, the role under it, then the details; the timeline is a flow line that ends after Partnered / Contract ended / Rejected and starts again when the partner is approached again.
- Board editing bar, Canva style, on its own row under the tools: font, size (type it or − / +), text colour, bold, italic, underline, alignment, bullet points / numbers, line and letter spacing, fill colour, forward / backward, duplicate, delete, as icons. Nothing overlaps.
- New template, Canva style: the partner's name as a title, then clean cards (Organisation background & values, Programs / products, Alignment with AIESEC in UI, Notes) with bullet-point prompts.
- Program cards: picture on top (drop, paste or double-click), program name, description, date, agenda, possible alignment. **+ Add new program** sits next to the last one while editing; the Programs card grows to fit. Also a Program card tool.
- Menu bar: LoA · MoM · MR · Pardat · Infoblasting · MKT Request · Product Support · ExRep · MedApp · Collabs. MKT Request + Product Support share one lighter blue pill, ExRep + MedApp + Collabs one lighter purple pill; only the open tab is highlighted. Icons: Instagram (MKT Request), the AIESEC blue man (Product Support), a suit (ExRep), a website (MedApp), two circles (Collabs), a clock (History).

## v1.35.0

**Market Research (MR)**: a new tab between Minutes of Meeting and Partner Database.
- Dashboard: every partner someone has researched or approached, searchable (names, people, departments, reasons and everything written on the boards), with filters by status and department. Rejections are counted by reason.
- **+ New partner** needs only a name, so a blank "we're approaching them" entry takes seconds. A similar name already in MR is flagged first (with its status and PIC).
- Statuses (anyone can change them, each change logged): Researching, Approached, No response, Intro meeting done, Rejected (a reason from the list + a note, visible to everyone), Being secured, Partnered, Contract ended. Contract ended fills in by itself when the partner is linked to the Partner Database and its contract has ended. A "Stale" mark shows after 60 days without an update.
- PIC field anyone can change. When someone else changes the status of a partner you're PIC of, it shows on the MR tab (no e-mail).
- Partner page: a floating card over the blurred site. Left: status, PIC, Partner Database link, contacts, contributors, previous partnerships (LoAs/MoMs made here under that name, the Partner Database contract), timeline, version history, archive. Right: the board, with the editing tools on top, × and refresh top right, who's editing / saved at the bottom left, zoom and undo/redo at the bottom right.
- Board: sticky notes, text, shapes, frames, pictures and link cards. Drag to move (a frame carries what's inside it), corner handle to resize, drag empty space or scroll to pan, Ctrl/⌘ + scroll or pinch to zoom. Font (6 bundled fonts), size, bold, italic, alignment, line spacing, text and fill colours, front/back, duplicate, delete. Undo/redo for every change (Ctrl+Z / Ctrl+Shift+Z). Paste or drop pictures (Canva, Google, screenshots), links (become link cards with the page's title and picture; Instagram links get a slide number) and text. Copy/paste items between boards.
- New boards start from the template: Background & values, Programs / products, Alignment with AIESEC in UI, Notes.
- One person edits at a time ("Nadia (ER) is editing…"); the lock frees up 2 minutes after their last change. Autosave a moment after each change; everyone else sees changes within 5 seconds. Snapshots every 10 minutes while editing and when someone presses Done; view and restore any of the last 50.
- Contacts on the MR page (name, role, phone/WhatsApp, e-mail, LINE, Instagram, note). Phone, e-mail and LINE stay hidden until someone presses Show, and every reveal is logged with name and time.
- Partner Database: link to an existing partner (suggested when the name matches), or **Copy to Partner Database** for a partner that isn't there yet (starts a new partner there with the name and the ticked contacts; never automatic).
- Archive (anyone, can be brought back) and delete for good (developers).
- Pictures go to the Market Research Drive folder (Settings → Spreadsheets & folders; also in the handover checklist), shared as view-only links; when Google isn't connected they're kept by the site.

**Menu bar**
- Order: LoA · MoM · Market Research · Partner Database · MKT Request · Product Support · Infoblasting · External Representation · Media Appearance · Collabs.
- FO/OC Support is now **Product Support** (short name "Support").
- MKT Request and Product Support are tinted light blue; External Representation, Media Appearance and Collabs light purple.
- Full names when they fit, then short names, then icons. Labels are never cut off.

## v1.34.0

**Members and personal PINs** (Settings → Members & personal PINs, developers)
- Add the term's member list in one go: one person per line, `nickname, full name, e-mail, department, functional` (CSV, or columns pasted from a sheet). Pasting again updates people instead of adding them twice.
- Switch "Personal PINs" on and signing in takes the site password, a nickname and that person's own PIN (6–12 digits, stored hashed like the site password; 5 wrong tries lock that person for 15 minutes).
- People on the list choose their PIN at their first sign-in, with nothing to approve. People not on the list register (full name, e-mail, department, functional, PIN) and wait; developers get an e-mail and approve or reject them, and the person is e-mailed when approved.
- Developers can reset a PIN (that person is signed out and chooses a new one), edit or remove people. You must be on the list yourself before switching PINs on. Switching them off goes back to site password + nickname.
- With PINs on, the server uses the signed-in member's name, not the name typed in the browser: editing or removing support requests, bookings (name and e-mail), cancelling, drafts, the T&C log and the activity log.
- Support request e-mails also go to members whose functional is Network Maintenance, Public Relations, Outreach or Strategic Business Growth (shown as "member list" in Settings → Support requests).
- The functional list was already editable by developers (Settings → Functionals); sign-up uses it too.

**E-mail allowance and 3-day reminders**
- Apps Script version 11 (copy it again and deploy a new version): new actions `quota` (e-mails left today) and `access` (handover checks).
- Settings → Google connection shows "E-mails left today" (about 100 a day on free Gmail, about 1,500 on Workspace, counted per recipient).
- 3 days before a physical marketing booking, one e-mail goes to the booker and the PIC together. It only goes out while more than 20 e-mails are left today; otherwise it shows on the site only. Runs from the daily cron, on the first visit of the day to FO/OC, or with "Send today's 3-day reminders now".
- The FO/OC tab always shows a banner for your bookings (as booker or PIC) within 3 days, and highlights that opportunity's card.

**Handover checklist** (Settings, right after Spreadsheets & folders)
- The steps for handing the site to the next term, and "Check all": the Apps Script reports, for every sheet and folder the site uses, whether its account can edit it (✓), only open it (!) or can't open it (✗), and which account it runs as.

## v1.33.0

- Support requests: the requester's LINE / WhatsApp (asked in the form, shown with the request and in the e-mail as {contact}); the list card highlights who asked and their contact, with the days left under them; the detail view starts with the requester. Several ToR files and several ToR links per request (editing keeps the ones you leave).
- Physical marketing: location in parts (campus / venue, building, floor / room, city); facilities added one by one (with or without a number) plus "Anything else"; anyone can add a new kind of opportunity ("+ Add new"); bookings read Booker / Manpower / Materials / Notes; the ready message is in the Apple system font.
- Security: browser security headers on every response (Content-Security-Policy with scripts only from the site and frame-ancestors 'none', X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy), in `server/src/securityHeaders.js` and `vercel.json`. The theme script moved from inline to `client/public/theme-init.js`.

## v1.32.0

- FO/OC Support: Physical Marketing Opportunities on the left with a month calendar (swipe or ‹ ›; click an open day to book it; bookings show as department chips), support requests on the right with "+ New request" and "Edit request" (who asked can edit; files stay unless replaced; logged as "Edited").
- Opportunities have a Location; cards read location, segment, audience, event, partner, dates, PIC. Fully booked cards turn grey. Bookings show the booker's department chip (OCs in the OC colour). Project buttons are coloured all over.
- Infoblasting Tracker is as wide as the Partner Database.
- Settings → Information rewritten for the current site; developers add their own entries with "+ New info" (`/api/info`).

## v1.31.0

- **FO/OC Support** (was Support Request): support requests on the left, **Physical Marketing Opportunities** on the right. ER adds info session / info booth opportunities (event-based or general; days or periods, with times; slots; ToR; audience size, segments, age and a note; facilities). Anyone books a slot: name, department, project(s) (colour-coded), a date the opportunity offers, manpower, materials, evaluation / notes. The PIC is e-mailed and the booker gets a ready message to send them (copy, or open in WhatsApp). The list shows slots left and the days left to each booking.
- Compare LCs (ExRep / MedApp) reads LC by LC and says which tab it's checking; its blur reaches under the menu bar.
- "Latest in the MoM / Letter Tracker": a refresh icon instead of the Refresh button.
- After the developer key, the page goes back to the top (Google connection).
- Settings: a diagram of where files go in Drive; folder cards and the Information questions one shade darker.

## v1.30.0

- Letter Tracker card: if the spreadsheet isn't open to "anyone with the link" (Google answers 401/403), it's read through the Google web app (as the ERBD account) instead. Rows like "#REF!" are skipped.
- LoA Drive folder follows the department chosen in FGL's number request (LS → LeadSeries, BD → SBG, EwA, iCX; else ER's LoA folder); the note says where it went.
- LoA: Pasal 2 and Pasal 3 (speaker: Pasal 3 and 4) are separate cards; a new speaker LoA starts with the ToR point; signer buttons "VP of ER" / "VP of BD"; number request departments use LS instead of OC/CC, plus "Other…".
- Press release preview fits the page to the panel width.
- History: neater rows (date and time, type with its stage, department tag); speaker LoAs are labelled as such.

## v1.29.0

- **Speaker LoA**: "Agreement" is Partnership or Speaker; a speaker LoA is Voluntary or Paid, filled from FGL's two speaker templates (`loa_speaker_vol`, `loa_speaker_paid`; rebuild them with `ONLY=speaker python3 tools/convert.py tools/tpl_src server/templates`). The speaker form has the speaker's name, address, role and institution, the event (name, date, time, place, Partnership Survey days), what AIESEC provides (Pasal 3), extra obligations (Pasal 4), and for paid speakers the fee (in figures and words) and bank details. Files are named "[Speaker LoA] AIESEC in UI x {speaker}.docx". Speakers aren't added to the Partner Database. Each kind keeps its own obligation lists.
- LoA number request: the amount is editable (from Pasal 5, else any Rupiah amounts in Pasal 2–3, else Rp0,00); consultation is a Yes/No click; "Save draft to Drive" sits right after "Download draft". Signer buttons are ER / BD.
- LoA examples are folded until clicked, and anyone can add a new one (shared, "Added by …").
- Letter Tracker card: the 26.27 spreadsheet (LoA and Letters tabs). The MoM/Letter Tracker cards are one shade darker than the page.
- Support: darker stakeholder cards; the ToR label sits above its box, upload / link split by "/", a link alone is enough; "ER: NM, PR" / "BD: SBG"; deep grey floating icons; the detail view has no all-caps headings and tidier facts; removing a request e-mails the teams that it's cancelled.
- ExRep: a highlighted note asks for an AIESEC attribute (lanyard, jacket, logo) in the proof photo.

## v1.28.0

- **Support Request**: icons for each kind of support ("Agenda visit" is now "Agenda"); a ToR section (upload a PDF/Word file, a link, or both) required for company visits, agendas, transportation, speaking sessions and venues, with "See a template" (view / download / copy link; developers upload it in Settings); "Something else" can add its own fields (short answer, paragraph, link, photo or file); notes on every request; EB and each OC project in "For"; ask (ER) Network Maintenance / Public Relations / Outreach or (BD) Strategic Business Growth, with a card of whose stakeholders are whose; deadline shown up front ("N days left"); statuses Sent / In progress / In discussion / Rejected, finding another / Secured, which anyone can change (logged); only who asked can remove a request; click a request for a detail view; the e-mail ("Hi {to}! It’s {from}, …") is editable by developers.
- Settings → Support requests: four team lists (NM, PR, Outreach, SBG; an old ER list is used for all three ER teams until split), the e-mail template with preview, and the ToR template.
- Tabs: Infoblasting before Support; "External Representation" and "Media Appearance"; tabs that don't fit scroll sideways with faded edges; draft tabs no longer slide sideways.
- "Latest in the MoM/Letter Tracker" cards are dark grey all over. The Letter Tracker card reads the 26.27 spreadsheet's LoA tab (numbered or not, by department).
- Collabs: drop a photo as proof next to the link.

## v1.27.0

- Terms & Conditions (shared/terms.js, TERMS_VERSION): agreed on the sign-in screen with the nickname (the server refuses
  sign-ins without it); full text in a window over a blurred background with "I, {name}, hereby agree…"; every acceptance
  logged (Settings → Terms & Conditions log). Bump TERMS_VERSION to ask everyone again.
- Support Request page: functionals/OCs ask ER and/or SBG (company/agenda visit, transportation, financial partner,
  venue with ToR upload, speaking session, other); the team is e-mailed "Hi {name}! …" through the web app (Settings →
  Support request e-mails); top 5 with a fade, tinted by department; Done (ER/BD members or developers); secured ones can
  be logged in Collabs.
- Proof photos (ExRep, MedApp): drop a photo → saved in the proof folder in Drive by month → its link fills the field.
- MedApp: potential media appearances beside the form (posts tagging the account, Instagram Graph API; Settings → Instagram).
- Draft backups: LoA, MoM and press release drafts go to the server every ~90 s and to the backup spreadsheet's Drafts tab
  (at most every 10 minutes, on "Back up now" and daily); Settings → Draft backups restores one as a new tab.
- Media slots: anyone can edit a slot; gold italic "Unlimited", blue/green italic others; LINE in its own card; national
  badge fixed. Tracker top bar: Open the tracker | refresh icon | month. Infoblasting: "Infoblasting Tracker" heading,
  department chips. Settings: the web app (required) on its own, ESSM, then spreadsheets & folders. Muted "Latest in the
  … Tracker" lists. LoA number request: department can be changed; the form's second page (benefits, dates, amount,
  consultation) is pre-filled too.
- Apps Script version 10 (draft backups). Copy the script again and deploy a new version.

## v1.26.0

- National badge letter spacing tightened. Slot "Until" row: date, then a "Contract ends soon" tag with room.
- Target bars: dark yellow to Makara yellow.
- Compare: wider (loading text on one line), no bar explanation, the Makara line mark (white) on first place instead
  of the laurel, rank numbers on deep purple buttons (gold for UI).

## v1.25.0

- Podiums: no tiles or rank icons, the name is the highlight; valid and sent on separate lines; UI's step is gold;
  the rays only show when UI is on the podium.
- Tabs: "External Representation Tracker", "Media Appearance Tracker", "Infoblasting" when they fit on one line,
  short names otherwise (measured, not a fixed breakpoint).
- Month: ‹ › buttons everywhere (trackers and Compare), not a dropdown.
- Partner Database editor: logos and the background remover on one line; partner types stacked beside them on wide
  screens. Project support buttons without dots (tinted, full colour when picked).
- Media slots: a "Changes" list at the bottom (added / removed / logo changed, by whom). Wider background remover.
- Infoblasting: new heading, thinner week bars. More space above the tracker forms' buttons.

## v1.24.0

- Proof links: same width, link icon kept, long text fades out.
- Press release uses the same wide page as LoA / MoM / Content Brief.
- Slots: Type / PIC rows on one line each (PIC and LINE together), same on national and other slots.
- Loading: grey, filling left to right (buttons) and a small grey bar with the percentage (notes).
- Podiums (light, purple, bevelled steps with stars and a laurel for 1st): in the leaderboard (initials) and in
  Compare with other LCs (LC names; UI ringed in gold), with the rest listed below with laurel rank badges.

## v1.23.0

- Status pills everywhere (trackers, leaderboard counts, requests at national, MoM Tracker): green done (seal ✓),
  blue pending (refresh), red failed (×), orange needs-attention (!).
- Press release drafts in tabs (+ like LoA/MoM); the slot cards pick the slot for the open tab.
- Draft tabs no longer scroll up and down.
- Loading: buttons and notes that say "Loading… / Saving… / Sending…" fill up like a tank with a percentage
  (an estimate up to 95%, then 100% when done).

## v1.22.0

- BC Book: the Infoblasting Tracker is connected by default.
- Compare with other LCs covers only the page (tabs stay usable while it loads) and hides on other tabs.
- Status cards (ExRep, MedApp, Collabs, requests at national): a coloured stamp with a big ✓ / ✕ and the word, and a white
  board with the title, person, feedback and proof. Leaderboard counts use the same look; leaderboard titles match others.
- Press release: opening → body (text/photos) → quotes from stakeholders; Tab indents; numbered/bulleted lists continue
  on Enter; add/remove space after paragraph. Slot details with icons (no capitals); "Add a media slot" as a dashed tile.
- Collabs: project support buttons in their Partner Database colours (no dot).
- Every form: pressing its main button with blanks scrolls to and focuses the first missing field.

## v1.21.0

- MoM: step 4 "sign it on Sign.com" with the PDF/doc links again and the stamp; a note when Drive links are off (dev mode);
  MoM Tracker rows redesigned (status badges, icons).
- ExRep / MedApp / Collabs: leaderboard stacked (target + what's left, valid/invalid/waiting badges, podium, certificate,
  closing line), smaller title; submissions as tall as the leaderboard, fading out, "Show all". New status badges.
  National's comments are matched to their row (Apps Script v9 reads the tracker's .xlsx export) and shown on the card.
  Collabs: no certificate, a nudge toward the next collab.
- Press release: text and photos as blocks in any order; national's format only for national slots (others: plain
  letterhead, fewer fields); National | AIDN badge; slot type/PIC/until laid out; red slot in its last month;
  background remover for slot logos; requests list redesigned (status badges, Doc / See it live buttons).
- Logo wall spacing can go below 0 (logos overlap). Background remover summary with an icon.
- Apps Script version 9: new permission (external requests). Copy the script and manifest again, run authorize, redeploy.

## v1.20.0

- ExRep / MedApp / Collabs: month picker at the top; leaderboard and submissions side by side, the form below.
  Leaderboard shows valid / target plus invalid and waiting counts, invalid counts on the podium, and a gold certificate
  for first place. Collabs gets a leaderboard too (partners ranked by initiatives); project support chips lose their dots.
- Submissions are cards: status badge (red card when invalid), event, "by" submitter, NST's note; proof links show as a
  picture (Drive thumbnail or image). Newest 5 first, "Show the other N" for the rest.
- "Compare with other LCs": blurred overlay, month switch, every LC from national's tracker (UI yellow, short names).
- Press releases: slot quotas (unlimited / N a month / N in total) as corner ribbons, slot logos (anyone), a proper
  National · AIDN badge, photos placed in the body at the cursor ([[image N]] + caption), and a live preview.
- Header: Dev badge under the logo; History and Settings are icons.
- Partner Database: logos section inside "Edit {partner}" above partner type, background remover there ("Use as main
  logo / all white version"); B&W slot removed (old ones stay stored); logo wall tools below the wall, spacing in px
  (0–400 on the 2400 px wall, or type any number).
- Settings → Information explains the trackers and press release slots.

## v1.19.0
- New tabs: ExRep, MedApp (with Press release requests inside) and Collabs.
  - ExRep / MedApp write straight into national's trackers (our "AIESEC in UI" tab), into the month of the event /
    publication, and show the month's rows with national's verdict and notes (comments listed separately).
  - Leaderboard: valid count against the month's target (Settings → Trackers), a top-3 podium (ExRep: attendees,
    MedApp: PIC) and a line of thanks.
  - Press release requests: media slots (national's, or anyone's; the adder is the PIC), the release written on the
    letterhead (Settings → Document templates → Letterhead) in national's format, saved as a Google Doc, added to
    national's Press Release Request tab for national slots, and a message to Kak Kikur / the PIC.
  - Collabs: into ESSM's "[ER] 1.4 Initiative with Strategic Alliances" tab, with partner details from the database.
- Apps Script version 7 (reads cell notes and file comments).
- Settings: functional folder cards on one line; tracker links in Google connection.
