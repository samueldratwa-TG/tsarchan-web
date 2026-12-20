"use client";

import Link from "next/link";
import { Component, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Catalog } from "./CatalogTable";
import { StoreTable, type Store } from "./StoreTable";
import { PriceHistoryChart } from "./PriceHistoryChart";
import { ChainCompare, type CompareCell } from "./ChainCompare";
import { RegionCheapest } from "./RegionCheapest";
import { CHAIN_NAMES, REGION_NAMES } from "@/lib/catalogNames";
import { fmtDate, loadPriceHistory, summaryLines, type PriceHistory } from "@/lib/priceHistory";
import { parseProductHash, productHash, type ProductRef } from "@/lib/productHash";

/**
 * One product at one chain, as a dialog over the catalog grid: stat cards, price history, the
 * other chains, the cheapest store per region and every store's price.
 *
 * It is opened by the URL fragment (lib/productHash.ts): /catalog#<chain>/<barcode>. So it can be
 * linked to and the browser's Back button closes it, yet no crawler can request it, because a
 * fragment never reaches the server. (The ~1,550 prerendered product pages it replaces were read
 * by crawlers tens of thousands of times a day.) Its data is fetched when it opens:
 * public/data/catalog_stores_<chain>.json, one file per chain, and
 * public/data/history/<chain>/<barcode>.json. Both are static files.
 */

type Row = Catalog["rows"][number];

/** One product in public/data/catalog_stores_<chain>.json (written by build_catalog.py). */
interface Entry {
  name: string;
  stats: { median: number; mean: number; min: number; max: number; stores: number; chg: number | null; chain_stores?: number };
  stores: Store[];
}
type ChainFile = Record<string, Entry>;

function isEntry(e: unknown): e is Entry {
  const x = e as Partial<Entry> | null;
  return (
    !!x &&
    typeof x.name === "string" &&
    !!x.stats &&
    [x.stats.median, x.stats.mean, x.stats.min, x.stats.max, x.stats.stores].every(Number.isFinite) &&
    Array.isArray(x.stores)
  );
}

const CHAINS = Object.keys(CHAIN_NAMES);

// The parsed chain files are large (the biggest is ~6 MB of JSON), so only the last few stay in
// memory. A Map iterates in insertion order: its first key is the one used longest ago.
const CHAIN_CACHE_MAX = 3;
const chainCache = new Map<string, Promise<ChainFile>>();

function loadChainStores(chain: string): Promise<ChainFile> {
  const cached = chainCache.get(chain);
  if (cached) {
    chainCache.delete(chain);
    chainCache.set(chain, cached);
    return cached;
  }
  const req: Promise<ChainFile> = fetch(`/data/catalog_stores_${chain}.json`).then(async (r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const all: unknown = await r.json();
    if (!all || typeof all !== "object" || Array.isArray(all)) throw new Error("unexpected chain file shape");
    return all as ChainFile;
  });
  // a failed fetch is not cached, so the retry button (or the next product) tries again
  req.catch(() => {
    if (chainCache.get(chain) === req) chainCache.delete(chain);
  });
  chainCache.set(chain, req);
  if (chainCache.size > CHAIN_CACHE_MAX) {
    const oldest = chainCache.keys().next().value;
    if (oldest !== undefined) chainCache.delete(oldest);
  }
  return req;
}

// ---- the URL fragment as the panel's state -------------------------------------------------

const hashListeners = new Set<() => void>();

function subscribeHash(onChange: () => void): () => void {
  hashListeners.add(onChange);
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    hashListeners.delete(onChange);
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
  };
}
const readHash = () => window.location.hash;
const readServerHash = () => "";

/** True when the panel's history entry was created by a click inside this page, so closing the
 *  panel is one step back. False after a direct load of /catalog#..., where "back" would leave
 *  the site. */
let openedInPage = false;

/** A catalog cell calls this on a plain click, just before the browser follows its #fragment. */
export function markOpenedInPage(): void {
  openedInPage = true;
}

function closePanel(): void {
  if (openedInPage) {
    openedInPage = false;
    window.history.back(); // fires popstate + hashchange, which close the panel
    return;
  }
  // No entry of ours to go back to: drop the fragment from the current entry. replaceState fires
  // no event, so the subscribers are told by hand.
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  hashListeners.forEach((notify) => notify());
}

/** The same product at another chain: a hop inside the panel's own history entry. */
function hopTo(chain: string, bc: string): void {
  window.location.replace(productHash(chain, bc));
}

export function ProductPanel({ catalog, basketIds }: { catalog: Catalog; basketIds: string[] }) {
  // The server snapshot is "" (no panel in the static HTML); the browser's real fragment is read
  // right after hydration, so a direct load of /catalog#<chain>/<barcode> opens the panel.
  const hash = useSyncExternalStore(subscribeHash, readHash, readServerHash);
  const product = useMemo(() => parseProductHash(hash), [hash]);
  // A stale true (the panel closed by Back or a hash edit, not by closePanel) would make a later
  // close go one step back in history.
  useEffect(() => {
    if (!product) openedInPage = false;
  }, [product]);
  if (!product) return null;
  return <PanelDialog product={product} catalog={catalog} basketIds={basketIds} />;
}

/** What the chain file said about one product. `entry: null` = the file has no such barcode. */
interface Loaded {
  key: string;
  failed: boolean;
  entry: Entry | null;
}

function PanelDialog({ product, catalog, basketIds }: { product: ProductRef; catalog: Catalog; basketIds: string[] }) {
  const { chain, bc } = product;
  const key = `${chain}/${bc}`;
  const chainHe = CHAIN_NAMES[chain] || chain;
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  /** The press began on the backdrop itself (not a text selection dragged out of the dialog). */
  const pressedBackdrop = useRef(false);

  /** The catalog row that carries this barcode at this chain; null when no row does. */
  const row = useMemo<Row | null>(
    () => catalog.rows.find((r) => r.cells[chain]?.bc === bc) ?? null,
    [catalog.rows, chain, bc]
  );

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    loadChainStores(chain)
      .then((all) => {
        const entry = Object.hasOwn(all, bc) ? all[bc] : null;
        if (entry && !isEntry(entry)) throw new Error(`malformed entry for barcode ${bc}`);
        if (alive) setLoaded({ key, failed: false, entry });
      })
      .catch((err) => {
        console.error(`store prices of ${chain} could not be loaded:`, err);
        if (alive) setLoaded({ key, failed: true, entry: null });
      });
    return () => {
      alive = false;
    };
  }, [chain, bc, key, attempt]);
  // An answer for another product (the one shown before a hop) counts as "still loading".
  const current = loaded && loaded.key === key ? loaded : null;

  function retry() {
    setLoaded(null);
    setAttempt((n) => n + 1);
  }

  // Once, while the dialog is open: lock the page's scroll, close on Escape, and give the focus
  // back to whatever had it (the catalog cell) afterwards. Declared before the per-product effect
  // below, so `prev` is read before that effect moves the focus.
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") {
        // Keep the focus inside the topmost dialog: the store dialog (StoreTable) when open, else this one.
        const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"]');
        const top = dialogs[dialogs.length - 1];
        if (!top) return;
        const items = Array.from(
          top.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.getClientRects().length > 0);
        if (items.length === 0) return;
        const edge = e.shiftKey ? items[0] : items[items.length - 1];
        const active = document.activeElement;
        if (!active || !top.contains(active) || active === edge) {
          e.preventDefault();
          (e.shiftKey ? items[items.length - 1] : items[0]).focus();
        }
        return;
      }
      if (e.key !== "Escape") return;
      // The store dialog (StoreTable) opens above this one and closes itself on Escape.
      if (document.querySelectorAll('[role="dialog"]').length !== 1) return;
      closePanel();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, []);

  // On open and on every hop to another chain: start at the top, focus on the close button.
  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
    closeRef.current?.focus();
  }, [key]);

  const entry = current && !current.failed ? current.entry : null;
  const title =
    row?.name ?? entry?.name ?? (!current ? "טוען…" : current.failed ? "פרטי המוצר" : "המוצר אינו בקטלוג");
  const date = catalog.updated ? fmtDate(catalog.updated) : "";

  return (
    // The overlay is the scroll container; a click on it (not on the dialog) closes the panel.
    // No transform / filter here or below: StoreTable's own dialog is position: fixed inside it.
    <div
      ref={scrollRef}
      className="fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-black/40 sm:px-4 sm:py-6"
      onMouseDown={(e) => {
        pressedBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && pressedBackdrop.current) closePanel();
        pressedBackdrop.current = false;
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full min-w-0 max-w-4xl mx-auto min-h-full sm:min-h-0 bg-gray-50 sm:rounded-2xl shadow-xl"
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 bg-white border-b border-gray-200 px-4 sm:px-6 py-3 sm:rounded-t-2xl">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg sm:text-xl font-bold text-gray-900 leading-snug break-words">
              {title} <span className="text-blue-600 whitespace-nowrap">· {chainHe}</span>
            </h2>
            {!current || entry ? (
              <p className="text-xs sm:text-sm text-gray-500">
                מחירי המוצר בכל סניפי הרשת{date ? ` · ${date}` : ""}
              </p>
            ) : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={closePanel}
            aria-label="סגירה"
            className="shrink-0 w-9 h-9 rounded-full text-gray-500 hover:bg-gray-100 text-2xl leading-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
          >
            ×
          </button>
        </div>

        <div className="px-3 sm:px-6 py-4 sm:py-5">
          {!current ? (
            <PanelSkeleton />
          ) : current.failed ? (
            <div className="rounded-xl bg-white border border-dashed border-gray-300 p-6 text-center">
              <p className="text-sm text-gray-600 mb-4">
                {`אין נתונים: פירוט המחירים של ${chainHe} אינו זמין כרגע.`}
              </p>
              <button
                type="button"
                onClick={retry}
                className="text-sm font-semibold px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                ניסיון נוסף
              </button>
            </div>
          ) : !current.entry ? (
            <div className="rounded-xl bg-white border border-gray-200 p-6 text-center">
              {row ? (
                // In the grid but not in the chain's store file: a gap in the data, said as such.
                <p className="text-sm text-gray-600 mb-4">
                  {`אין נתונים: פירוט הסניפים של המוצר ב${chainHe} אינו זמין כרגע.`}
                </p>
              ) : (
                <>
                  <p className="font-semibold text-gray-800 mb-1">המוצר אינו בקטלוג</p>
                  <p className="text-sm text-gray-500 mb-4 break-all">
                    {`לא נמצא ב${chainHe} מוצר עם הברקוד `}
                    <span dir="ltr">{bc}</span>
                    {". ייתכן שהוא יצא מהמעקב או שהקישור שגוי."}
                  </p>
                </>
              )}
              <button
                type="button"
                onClick={closePanel}
                className="text-sm font-semibold px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                חזרה לקטלוג
              </button>
            </div>
          ) : (
            // Keyed by product: the store filters, the chart's range and the history state all
            // start afresh on a hop to another chain.
            <ProductBoundary key={key}>
              <ProductBody
                chain={chain}
                bc={bc}
                entry={current.entry}
                row={row}
                catalog={catalog}
                basketIds={basketIds}
              />
            </ProductBoundary>
          )}
        </div>
      </div>
    </div>
  );
}

/** A render failure in the product body must not take the catalog page down with it. */
class ProductBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("product panel failed to render:", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="rounded-xl bg-white border border-dashed border-gray-300 p-6 text-center">
        <p className="text-sm text-gray-600 mb-4">אין נתונים: פרטי המוצר אינם זמינים כרגע.</p>
        <button
          type="button"
          onClick={closePanel}
          className="text-sm font-semibold px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
        >
          חזרה לקטלוג
        </button>
      </div>
    );
  }
}

function ProductBody({
  chain,
  bc,
  entry,
  row,
  catalog,
  basketIds,
}: {
  chain: string;
  bc: string;
  entry: Entry;
  row: Row | null;
  catalog: Catalog;
  basketIds: string[];
}) {
  const chainHe = CHAIN_NAMES[chain] || chain;
  const st = entry.stats;
  const catHe = row?.category ? catalog.categories[row.category] : undefined;
  // A basket product's catalog row key is its id in basket_config.json.
  const inBasket = !!row && basketIds.includes(row.key);
  const compare = useMemo<CompareCell[] | null>(
    () =>
      row
        ? Object.entries(row.cells)
            .sort(([a, x], [b, y]) => x.median - y.median || CHAINS.indexOf(a) - CHAINS.indexOf(b))
            .map(([ch, c]) => [ch, c.bc, c.median, c.min, c.max, c.stores])
        : null,
    [row]
  );

  // undefined = loading; null = not available. The chart awaits the same request (one fetch),
  // logs a failure and shows the "no data" box, so nothing more is said here in that case.
  const [hist, setHist] = useState<PriceHistory | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    loadPriceHistory(chain, bc)
      .then((h) => {
        if (alive) setHist(h);
      })
      .catch(() => {
        if (alive) setHist(null);
      });
    return () => {
      alive = false;
    };
  }, [chain, bc]);
  const summary = hist ? summaryLines(hist, chainHe) : null;

  return (
    <>
      {row && entry.name !== row.name ? (
        <p className="text-xs text-gray-500 mb-2">{`ב${chainHe} המוצר רשום בשם: ${entry.name}`}</p>
      ) : null}

      {(catHe || inBasket) && (
        <div className="flex flex-wrap gap-2 mb-4 text-xs">
          {catHe && <span className="font-semibold text-indigo-800 bg-indigo-50 rounded px-2 py-0.5">{catHe}</span>}
          {inBasket && (
            <Link
              href="/methodology"
              className="font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-0.5 hover:bg-amber-100"
            >
              {`אחד מ-${basketIds.length} מוצרי סל המדד`} &larr; איך מחושב המדד
            </Link>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2.5 mb-6">
        <StatCard label="חציון" value={`₪${st.median.toFixed(2)}`} />
        <StatCard label="ממוצע" value={`₪${st.mean.toFixed(2)}`} />
        <StatCard label="טווח" value={`${st.min.toFixed(2)}-${st.max.toFixed(2)}`} ltr />
        <StatCard label="סניפים" value={st.chain_stores ? `${st.stores} / ${st.chain_stores}` : `${st.stores}`} ltr />
        {/* chg: 0 = the chain median really did not move this week; null = too few stores
            (or no snapshot a week ago) to compare - only null is "no data". */}
        <StatCard
          label="שינוי שבועי"
          value={st.chg == null ? "—" : st.chg === 0 ? "ללא שינוי" : `${st.chg > 0 ? "+" : ""}${st.chg}%`}
          color={st.chg == null || st.chg === 0 ? "text-gray-600" : st.chg > 0 ? "text-red-600" : "text-green-600"}
          ltr={st.chg != null && st.chg !== 0}
          title={st.chg == null ? "אין מספיק סניפים או נתונים כדי להשוות לשבוע שעבר" : "שינוי במחיר החציוני של הרשת לעומת לפני שבוע"}
        />
      </div>

      {st.chain_stores && st.stores < st.chain_stores ? (
        <p className="text-sm text-gray-500 -mt-3 mb-5">
          {`המוצר מתפרסם ב-${st.stores} מתוך ${st.chain_stores} סניפי הרשת - לא כל סניף מוכר (או מפרסם) כל מק"ט.`}
        </p>
      ) : null}

      <section className="bg-white rounded-xl shadow p-3 sm:p-5 mb-5">
        <h3 className="text-lg font-bold text-gray-900 mb-2">היסטוריית המחיר ב{chainHe}</h3>
        <PriceHistoryChart chain={chain} barcode={bc} />
        {hist ? (
          <div className="text-sm text-gray-700 leading-relaxed mt-3 space-y-1">
            {summary ? (
              summary.map((l, i) => <p key={i}>{l}</p>)
            ) : (
              <p>אין נתונים: היסטוריית המחירים של המוצר ברשת זו אינה זמינה.</p>
            )}
          </div>
        ) : null}
      </section>

      <div className="grid gap-5 md:grid-cols-2 mb-5">
        <ChainCompare
          chain={chain}
          cells={compare}
          comparable={!!row?.comparable}
          updated={catalog.updated}
          onSelect={hopTo}
        />
        <RegionCheapest stores={entry.stores} chain={chain} />
      </div>

      <section className="bg-white rounded-xl shadow p-3 sm:p-5">
        <h3 className="text-lg font-bold text-gray-900 mb-2">המחיר בכל סניף</h3>
        <StoreTable stores={entry.stores} regionNames={REGION_NAMES} chain={chain} chainName={chainHe} />
      </section>

      <p className="text-xs text-gray-400 mt-4 leading-relaxed">
        המחיר הוא לפי קובץ המחירים היומי של הרשת. שמות וכתובות הסניפים מבוססים על מאגר הסניפים הרשמי ועשויים להתעדכן בפיגור;
        סניף חדש ללא שם רשום מוצג כ&laquo;סניף #מזהה&raquo;.
      </p>
    </>
  );
}

function StatCard({ label, value, color, ltr, title }: { label: string; value: string; color?: string; ltr?: boolean; title?: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-lg px-4 py-2.5 min-w-[110px]" title={title}>
      <div className="text-xs text-gray-500">{label}</div>
      <div className={`text-lg font-bold ${color || "text-gray-900"}`} dir={ltr ? "ltr" : undefined} style={ltr ? { textAlign: "right" } : undefined}>{value}</div>
    </div>
  );
}

function PanelSkeleton() {
  return (
    <div className="animate-pulse" role="status" aria-label="טוען את פרטי המוצר">
      <div className="flex flex-wrap gap-2.5 mb-6">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-[62px] min-w-[110px] rounded-lg bg-gray-200" />
        ))}
      </div>
      <div className="h-[300px] rounded-xl bg-gray-200 mb-5" />
      <div className="grid gap-5 md:grid-cols-2 mb-5">
        <div className="h-40 rounded-xl bg-gray-200" />
        <div className="h-40 rounded-xl bg-gray-200" />
      </div>
      <div className="h-64 rounded-xl bg-gray-200" />
    </div>
  );
}
