# corexteriors.ca: project guide

Website, staff portals and serverless API for Core Exteriors Ltd., an exterior maintenance company in London, Ontario.

- **Live site:** https://corexteriors.ca
- **GitHub:** `corexteriors-debug/Corexteriors-1`, default branch `main`. `package.json` still names an older repo; ignore it.
- **Hosting:** Vercel project `corexteriors-main` (Hobby plan). It deploys from GitHub.
- **Sister repo:** `core-exteriors-agents` holds the CRM data and the agents. Check both sides before changing `crm-app.js`, `api/_crm.js` or `api/_measure.js`.

## Before you change anything

- **This repo is public, and the site is served from its root.** A pushed file can be read on GitHub, and can also be opened at `corexteriors.ca/<path>` unless `.vercelignore` skips it (it skips `*.md`, `*.sql`, `docs/` and `test/`, among others). Never commit passwords, keys, webhook or sheet links, client details, internal costs or private notes, in docs and tests too. Use made-up names in tests.
- **A push to any branch is publishing. A push or merge to `main` goes live.** Get Luke's yes first, each time.
- **Several sessions share the main checkout.** Work in your own worktree, stage only your own files, and don't switch its branch, stash or reset:

  ```bash
  git fetch origin
  git worktree add -b <branch> ../corexteriors-website-<topic> origin/main
  ```

- Commit as the `corexteriors-debug` GitHub account's email. Check `git config user.email` first: if it is blank, git makes up an address that GitHub can't match to anyone.

## Layout

Plain HTML, CSS and JavaScript at the repo root. No framework and no build step. There is no `src/` folder.

| Path | What it is |
|---|---|
| `index.html`, `commercial.html`, `care.html`, `winter-services.html`, `gallery.html`, `contact.html` | Main public pages |
| `*-london-ontario.html` | Service pages (deck, gutters, siding, windows, hardscape) |
| `blog.html`, `blog/` | Blog index and posts |
| `privacy-policy.html`, `terms-of-service.html` | Legal pages |
| `pay.html`, `plan.html`, `care-offer.html`, `review.html` | Pages clients reach from a link |
| `portals.html` | Links to the staff portals |
| `sales.html`, `admin.html`, `labour.html`, `build.html` | Staff portals: sales, manager dashboard, crew, progress board |
| `admin-login.html`, `admin-dashboard.html`, `admin-config.js`, `crm-service.js` | Older admin screens. The manager dashboard is `admin.html` |
| `outreach-finder.html` | Internal lead finder page; calls the Workers in `workers/` |
| `crm-app.js` | The CRM tab in `admin.html`. The agents' local chat server also serves this file, so a change shows up in both |
| `styles.css`, `script.js`, `cookies.js`, `photo-hero.*`, `season-offer.js`, `seasonal.js`, `deposit-rules.js` | Shared styles and scripts |
| `api/` | Vercel serverless functions (below) |
| `test/` | Tests, no network needed |
| `images/` | Only some folders deploy; `.vercelignore` lists what is skipped. Many site images come from Cloudflare R2 (`pub-….r2.dev`) |
| `brochures/` | Brochure PDFs that `api/_brochures.js` fills in |
| `scripts/` | One-time Google Drive setup |
| `workers/` | Cloudflare Workers for the lead finder. Deployed in Cloudflare, not by Vercel |
| `docs/superpowers/` | Old plans and specs. History, not current instructions |
| `crm/`, `london-lead-finder-main/` | Older separate projects. The live site does not use them |

## API

- Files starting with `_` are helpers, not routes. The Hobby plan allows **12 functions and `api/` is at the cap**, so add a new action to an existing route instead of a new file.
- Routes: `auth`, `calendar`, `contact`, `followup`, `invoice`, `labour`, `labour-photo`, `leads`, `payment`, `quick-leads`, `remind`, `stripe-webhook`.
- Some routes do several jobs:
  - `payment?action=`: pay links, checkout and CORE Care plans (`_paylink.js`, `_plan.js`)
  - `quick-leads?kind=crm`: CRM sync with the agents' Mac (`_crm.js`)
  - `leads?action=measure…`: the "measure from address" queue (`_measure.js`)
  - `auth?board=1`: data for `build.html`
- Data lives in Vercel KV, photos in Vercel Blob and Google Drive. Payments are Stripe, email is Gmail through nodemailer, and PDFs use pdf-lib.
- Settings are environment variables in Vercel; the code reads them as `process.env.NAME`. `.env.example` lists only some of them. Never add a fallback value for a secret.
- `vercel.json` holds clean URLs, redirects, `/pay/:code` and `/plan/:code`, cache headers and two daily cron jobs on `api/remind.js`: the Facebook lead sync at 12:00 UTC and client reminders at 13:00 UTC, using `CRON_SECRET`. www redirects to non-www.
- Link to `/blog/slug`, not `/blog/slug.html`.
- Pay links (`/pay/<code>`) never expire. Each "Pay by card" click opens a new Stripe Checkout session, and the webhook marks the link paid.
- CORE Care: don't send clients a care, plan or card link, or change the terms, without Luke's OK.

## Test

```bash
node --test test/*.test.js
```

Needs no `npm install`; the tests use fake mail and storage. `npm test` is not set up and always fails.

## Preview

```bash
npx --yes serve@14.2.4 . -l 3000
```

Open http://localhost:3000. This shows pages with clean URLs, but not `/api/*`, `/pay/<code>` or `/plan/<code>`, so forms, sign-in and portal data don't work there. Check page changes at phone and desktop width.

Every pushed branch also gets a Vercel preview link, but that push is public.

## Deploy

1. Run the tests and look at the change in the preview.
2. Get Luke's yes.
3. Merge to `main` and push. Vercel deploys it by itself; don't run `vercel --prod`. If the SSH key on this Mac can't push, use the GitHub CLI login:

   ```bash
   git -c credential.helper= -c credential.helper='!gh auth git-credential' push https://github.com/corexteriors-debug/Corexteriors-1.git main
   ```

4. Open the live page in a browser and check it.

**Caching:** images, CSS and JS are cached for a year, even a 404.

- Changed a CSS, JS or image file? Raise its `?v=N` everywhere it is used.
- New image? Push the image first, wait until it loads on the live site, then push the page that uses it.
- `.vercelignore` does not honour `!` exceptions. List what to skip by name.

## What the site may claim

$5M liability insurance, WSIB compliant, started in 2023, HST 13%. No invented reviews, prices or service areas. If a fact isn't already on the site, ask Luke.

## Style

- One navy, `#002147`, with gold `#C9A84C` and neutral greys. No other blues. The CORE Care pages and `api/_thanks.js` still use `#1B3A6B`; don't copy it into new work.
- Speed comes first. Time any new effect on the live pages, `commercial.html` included.
- New blog post: copy a recent one in `blog/`, keep its title, description, canonical link and JSON-LD, then add a card in `blog.html`. New public pages and blog posts must be added to `sitemap.xml` at their clean address; `test/site-links.test.js` checks it.
