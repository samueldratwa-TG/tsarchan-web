import { promises as fs } from "fs";
import path from "path";
import Link from "next/link";
import type { Metadata } from "next";
import { Footer } from "../components/Footer";
import { CatalogTable, type Catalog } from "../components/CatalogTable";

export const metadata: Metadata = {
  title: "קטלוג המוצרים המלא | מדד על מחירי מזון",
  description: "כל המוצרים שאנו מתעדים בכל רשת - מחיר חציוני, פערים בין רשתות ושינוי שבועי, עם פירוט מחירים בכל סניף.",
};

const DATA_DIR = path.join(process.cwd(), "public", "data");

async function loadCatalog(): Promise<Catalog> {
  return JSON.parse(await fs.readFile(path.join(DATA_DIR, "catalog.json"), "utf-8"));
}

/** Ids of the index-basket products (public/data/basket_config.json, copied by the pipeline); a
 *  basket product's catalog row key is its id. If the file cannot be read, that is logged and the
 *  product panel shows no basket badge - never a guessed list. */
async function loadBasketIds(): Promise<string[]> {
  try {
    const products = JSON.parse(await fs.readFile(path.join(DATA_DIR, "basket_config.json"), "utf-8")).products;
    if (!Array.isArray(products)) throw new Error("no `products` array");
    return products.map((p: { id: string }) => p.id);
  } catch (err) {
    console.error("[catalog] basket_config.json unreadable - no index-basket badges:", err);
    return [];
  }
}

export default async function CatalogPage() {
  const [catalog, basketIds] = await Promise.all([loadCatalog(), loadBasketIds()]);
  const [d, m, y] = catalog.updated.split("-").reverse();

  return (
    <>
      {/* w-full min-w-0: <body> is a flex column, so without them <main> sizes to its content and
          the wide product grid stretched the whole page to ~1,170px on a phone. The grid scrolls
          sideways inside its own box instead (sticky product-name column). */}
      <main className="w-full min-w-0 max-w-7xl mx-auto px-4 py-8">
        <Link href="/" className="text-blue-600 text-sm mb-4 inline-block">&rarr; חזרה לעמוד הראשי</Link>

        <div className="mb-5">
          <h1 className="text-3xl font-bold text-gray-900 mb-1">קטלוג המוצרים המלא</h1>
          <p className="text-gray-500">
            כל המוצרים שאנו מתעדים בסנפשוט היומי &mdash; {catalog.counts.total} מוצרים על פני {catalog.chains.length} רשתות.
          </p>
          <p className="text-gray-400 text-sm mt-0.5">
            עודכן לאחרונה: {d}/{m}/{y} · מחיר התא = חציון בין סניפי הרשת
          </p>
        </div>

        <div className="bg-white rounded-xl shadow p-3 sm:p-5">
          <CatalogTable catalog={catalog} basketIds={basketIds} />
        </div>

        <p className="text-xs text-gray-400 mt-4 leading-relaxed">
          הנתונים מבוססים על קובץ המחירים היומי של כל רשת.
          {catalog.counts.single > 0
            ? ` ${catalog.counts.single} מוצרים מופיעים ברשת אחת בלבד ולכן אין עבורם השוואה בין רשתות.`
            : " כל המוצרים בקטלוג נמכרים בשתי רשתות לפחות, כך שניתן להשוות את מחיריהם בין הרשתות."}
          {" "}שמות וכתובות הסניפים נכונים למועד העדכון האחרון של מאגר הסניפים ועשויים להתעדכן בפיגור.
        </p>
      </main>
      <Footer />
    </>
  );
}
