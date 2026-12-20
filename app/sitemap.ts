import type { MetadataRoute } from "next";
import { readFileSync } from "node:fs";
import path from "node:path";
import { SITE_URL } from "@/lib/site";

// Built once per deploy; the madad-daily run deploys after every data update.
export const dynamic = "force-static";

// The main pages only. For a few weeks from 2026-11-26 this file also listed ~1,550 prerendered
// product pages (/catalog/<chain>/<barcode>). Those pages were removed in December 2026: crawlers
// read them tens of thousands of times a day and used up the ISR-read quota of the Vercel team,
// which every site of the team shares. A product is now a panel inside /catalog, addressed by a
// URL fragment (lib/productHash.ts), so it has no URL to list. Do not list per-product URLs here
// again.
const PAGES = ["/", "/regions", "/insights", "/catalog", "/methodology"];
// Pages whose content changes with every daily data update.
const DAILY = new Set(["/", "/regions", "/insights", "/catalog"]);

/** Date of the last row in public/data/index.csv, or undefined (logged) if it cannot be read. */
function lastDataDate(): Date | undefined {
  try {
    const csv = readFileSync(path.join(process.cwd(), "public", "data", "index.csv"), "utf8");
    const lastRow = csv.trim().split(/\r?\n/).at(-1) ?? "";
    const date = lastRow.split(",")[0];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`unexpected last row: ${lastRow}`);
    return new Date(`${date}T00:00:00Z`);
  } catch (err) {
    console.error("[sitemap] could not read the data date, lastModified omitted:", err);
    return undefined;
  }
}

export default function sitemap(): MetadataRoute.Sitemap {
  const dataDate = lastDataDate();
  const lastModified = dataDate ? { lastModified: dataDate } : {};
  return PAGES.map((p) => ({
    // "/" matches the home canonical, which has no trailing slash.
    url: p === "/" ? SITE_URL : `${SITE_URL}${p}`,
    ...(DAILY.has(p) ? lastModified : {}),
  }));
}
