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

`node tools/storage-test.js` (database) · `node tools/auth-test.js` (password, developer key, permissions) · `node tools/e2e.js http://localhost:3001` `node tools/e2e-preview.js http://localhost:3001` and `node tools/e2e-partners.js http://localhost:3001` (start the server with `LOGO_FETCH_ALLOW_PRIVATE=1`) (browser flows on a fresh DATA_DIR; need Playwright + Chrome).

⚠️ No login: anyone with the URL can use the site and change shared settings.

## v1.9.0: greetings, occasions and the Google Sheet backup
- **Greetings & occasions** (Settings, developers): one greeting per visit, picked for the time of day (Jakarta time);
  during an occasion its greeting, top-bar colours and images take over. Uploaded images are stored in the database (`app_asset`).
- **Google Sheet backup** (Settings, developers): copy the script shown there into the sheet's Apps Script, deploy it as a
  web app (execute as Me, access Anyone) and paste the web app URL. After every partner change the server rewrites the
  sheet's "Partners" and "Contacts" tabs (site → sheet only). `tools/sheet-sync.gs` is the same script without the secret.
