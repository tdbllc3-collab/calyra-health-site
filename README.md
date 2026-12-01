# Telehealth site (working name "Calyra Health")

Preview build. Categories: **Weight Loss**, **Skin Care**, **Men's Sexual Health**, **Peptides (coming soon)**.
40 pages. Open `site/index.html` in a browser, or serve `site/` (see Testing).

## How it's built
- `src/pages/**.html`: page content. The first line of each is `<!--@ {json} -->` (title, description, nav, crumbs, layout, scripts).
- `src/partials/`: `sprite.html` (product art), `footer.html`. The header and layouts live in `tools/build.js`.
- `node tools/build.js`: writes every page to `site/`, plus `sitemap.xml` and `robots.txt`. **Edit `src/`, never the HTML in `site/`**, or the next build overwrites your change.
- `site/assets/` is edited directly (CSS and JS aren't generated).

## Where things live
| What | File |
|---|---|
| Brand, contacts, **products and prices**, states, launch switch | `site/assets/js/config.js` |
| Testimonials (real only) | `site/assets/js/reviews.js` |
| Assessment questions and disqualification rules, per category | `site/assets/js/quiz-defs.js` (engine: `quiz.js`) |
| **All data reads and writes** (accounts, orders, plans, messages, check-ins, contact, waitlist) | `site/assets/js/api.js` |
| Plan page / checkout / portal | `plan.js`, `checkout.js`, `portal.js` |
| Forms, BMI calculator, pricing table, FAQ search | `forms.js`, `tools.js` |

## Testing
```
cd site && python -m http.server 8791 --bind 127.0.0.1
node tools/check-links.js
node tools/e2e.js http://127.0.0.1:8791 "C:/Program Files/Google/Chrome/Application/chrome.exe" "C:/Temp/e2eprofile"
```
`e2e.js` runs 180 checks:
- every page loads without errors
- every disqualification path
- three full assessment → plan → checkout → order journeys
- every portal action
- log out and log back in
- every form and tool

The browser profile path must not contain a space.

## Before launch
1. Rename "Calyra" everywhere, and set real prices, contact details, `reviewTime` and `shippingDays` in `config.js`. Set `SITE_URL` in `tools/build.js`.
2. Add real reviews to `reviews.js`, and delete `SAMPLE_REVIEWS`.
3. Replace the legal page shells with lawyer-written text.
4. Have a clinician review every product page and the 4 guides in `resources/`. They're marked "Medical review pending".
5. **Have your lawyer confirm what you may compound and sell.**
   - **Compounded GLP-1s:** the FDA ended the shortage-era allowance for copies of semaglutide (Feb 2025) and tirzepatide (Dec 2024).
   - **Peptides:** many are restricted.
   - **Hydroquinone:** it's prescription-only.
6. **Connect the backend.**
   - Replace the method bodies in `api.js` with calls to a HIPAA-compliant backend that has a signed BAA.
   - Upload photos to HIPAA storage.
   - Take payment through Stripe Checkout in `placeOrder`.
   - Send intakes to your clinical partner's API.
7. Remove the `previewAdvance` button (it only shows in preview), set `launched: true`, and remove the noindex meta in `tools/build.js` `head()`, then rebuild.

## Backend + admin dashboard (added 2026-12-01)
Plain Node, no packages: `node:http` + `node:sqlite` + `node:crypto`. Needs Node 22.13+ (tested on 24).

```
node server/create-staff.js you@yourdomain.com admin First Last   # prints a one-time password
node server/server.js                                             # http://127.0.0.1:8792  (admin: /admin/)
```
- The server serves `site/` and a JSON API under `/api`. The site detects it automatically (`API.mode === "server"`).
  Without it (GitHub Pages, static preview) the site falls back to browser-only preview mode.
- Database: `server/data/calyra.db` (override with `CALYRA_DB`). **Never commit or upload it; it holds patient data.**
- Security in place: scrypt password hashing, HttpOnly SameSite session cookies, CSRF header on every write, login rate limit,
  server-side prices (the browser can't change what an order costs), staff roles (admin / support), audit log of every
  patient-record view and staff action, path-traversal protection, no-store API responses.
- Admin dashboard (`/admin/`): overview, orders (approve → ship with tracking → deliver, cancel, refund), patients
  (assessment answers + safety flags, orders, plans, check-ins), messages (reply to patients), open assessments,
  subscriptions, contact inbox, peptide waitlist (CSV export), staff (admin only), audit log (admin only).
- Tests: `node tools/e2e.js http://127.0.0.1:8792 <chrome> <profile>` (214 checks, server mode) and
  `node tools/admin-e2e.js http://127.0.0.1:8792 <chrome> <profile> <admin email> <password>` (21 checks).

### Before real patients use it
1. Host on infrastructure that signs a HIPAA **BAA** (e.g. AWS, Google Cloud, Aptible), with HTTPS, `COOKIE_SECURE=1`,
   encrypted disk and backups. Consider Postgres instead of SQLite at scale.
2. Connect **Stripe Checkout** in `POST /api/orders` and mark `paid` from a webhook; refunds via the Stripe API.
3. Add transactional **email** (password reset links, order and message notifications), with a BAA if emails mention care.
4. Store skin **photos** in BAA-covered object storage (the preview keeps only the file name).
5. Connect your **clinical partner** so clinicians review intakes in their system; staff here handle operations, not prescribing.
6. Turn on two-factor authentication for staff before launch.
