# המדד של הצרחן הנבון (hamadad) — Claude Code Instructions

## What This Is
Daily Israeli food price index at hamadad.sadotlab.com.
Hebrew-first (RTL), Next.js 16, Tailwind CSS, Recharts.

## Stack
- Next.js 16 (App Router, TypeScript)
- Tailwind CSS 4
- Recharts (charts)
- Font: Assistant (Hebrew)
- Deployed on Vercel free tier
- Domain: hamadad.sadotlab.com (Cloudflare DNS, CNAME DNS-only to Vercel). Hosts live in
  `lib/site.ts` (SITE_HOST/SITE_URL, OLD_HOST, HUB_URL) - never hard-code a host elsewhere.
- Vercel alias: hamadad-phi.vercel.app (hamadad.vercel.app is NOT ours); never redirected.

## Domain migration (2026-10-19)
- Moved from hamadad.sadot.click (plan: C:\ClaudeProjects\domain-migration\MIGRATION.md).
- The old host stays attached to the Vercel project (at least until 2027-12-31) and answers
  308 to the same path on the new host, query kept, `moved=1` added (`next.config.ts`
  `redirects()`, host-matched).
- `app/components/MovedBanner.tsx` (mounted once in app/layout.tsx) shows a Hebrew "we moved"
  notice only when `moved=1` is present, then strips it from the URL. Colours: the
  `--moved-banner-*` variables in app/globals.css.
- Every page's canonical names its own path on the new host (`metadataBase` + canonical `./`
  in app/layout.tsx).
- No `public/llms.txt`: it was a stale copy of the hub's file and was deleted on 2026-10-19
  (Samuel's decision in the migration cleanup). The hub's /llms.txt describes all the apps.
- Until 2026-11-19 (or an IT allow-list of *.sadotlab.com) Allot's firewall blocks the new
  domain as newly-registered-domain; hamadad-phi.vercel.app is the fallback.

## Key Rules
- ALL text Hebrew (RTL) unless explicitly English
- Root layout: `<html lang="he" dir="rtl">`
- No database — data from CSV/JSON in public/data/
- Data pipeline is in ../tsarchan-index/ (Python)

## Pages
- `/` — Main dashboard: KPI cards, index chart, product table, regional teaser, insights teaser
- `/regions` — Regional price comparison (5 areas)
- `/insights` — Price increases/decreases, chain gaps
- `/catalog` — Full product grid: every tracked product at every chain (median, gaps, weekly change).
  A price cell opens that product's detail as a panel over the grid (see below)
- `/methodology` — How the index is computed
- `/api/hamadad` — API route fetching index data
- Any other URL answers 404 from `app/not-found.tsx`.

## No per-product pages (removed December 2026)
- The ~1,550 prerendered product pages (`/catalog/<chain>/<barcode>`) are gone. Crawlers read them
  tens of thousands of times a day and used up the ISR-read quota of the Vercel Hobby team, which
  pauses EVERY project of the team when it is full. They were also ~210 MB of each ~213 MB deploy.
- Never bring a per-product route back as prerendered (or ISR) pages on Hobby, and never list
  per-product URLs in `app/sitemap.ts`. A static file under `public/` is not an ISR read.
- The product detail lives in `app/components/ProductPanel.tsx`, a dialog inside `/catalog` opened
  by the URL fragment `/catalog#<chain>/<barcode>` (`lib/productHash.ts`). A fragment never reaches
  the server, so a product has no URL a crawler can request. The catalog cells are native
  `<a href="#...">` links on purpose: next/link does not fire `hashchange`.
- The panel fetches its data in the browser when it opens: `public/data/catalog_stores_<chain>.json`
  (one file per chain, the largest ~6 MB raw) and `public/data/history/<chain>/<barcode>.json`.
- An old product URL answers 404. For a person, `app/components/OldProductLink.tsx` on the 404
  page shows a link to the same product inside the catalog. It is a link to click and never an
  automatic redirect: some crawlers run the page's scripts, and a redirect would turn every dead
  URL they request into a load of `/catalog` plus a chain's store file.
- Never link from a page to many other prerendered pages with `next/link` and its default
  prefetch: one visit to the old `/catalog` grid made 418 prefetch requests for product pages.

## Data Files (public/data/)
- index.csv — Daily price index + CBS CPI
- products.json — 37 products with chain prices
- regions.json — 5 regional indices
- insights.json — Top increases/decreases/gaps

## Environment Variables
None required for the app itself.

## Deployment
npx next build && npx vercel --prod --yes --archive=tgz
(`--archive=tgz` is required on Windows. The CLI ships the WORKING TREE; the madad-daily
scheduled task deploys it every day ~09:00, so never leave the tree half-edited across that time.)
- After deleting or renaming a route, delete `.next/dev/types` before `next build`: tsconfig includes it, and the
  types an old `next dev` run left there still import the removed page, which fails the build's type check.
