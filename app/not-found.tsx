import Link from "next/link";
import type { Metadata } from "next";
import { Footer } from "./components/Footer";
import { OldProductForward } from "./components/OldProductForward";

// Served with HTTP 404 for every URL the app does not have - including the per-product pages
// (/catalog/<chain>/<barcode>) that were removed in December 2026. Next.js adds
// <meta name="robots" content="noindex"> to a 404 by itself.
export const metadata: Metadata = {
  title: "הדף לא נמצא | מדד על מחירי מזון",
  description: "הכתובת שביקשת אינה קיימת באתר מדד על מחירי מזון.",
  // Without this the root layout's "./" names /_not-found as the canonical of every 404.
  alternates: { canonical: null },
};

export default function NotFound() {
  return (
    <>
      <main className="w-full min-w-0 max-w-2xl mx-auto px-4 py-16 text-center">
        {/* A person who came for an old product page is forwarded to it inside the catalog. */}
        <OldProductForward />
        <p className="text-sm font-semibold text-blue-600 mb-2">404</p>
        <h1 className="text-3xl font-bold text-gray-900 mb-3">הדף לא נמצא</h1>
        <p className="text-gray-600 mb-2">הכתובת שביקשת אינה קיימת באתר.</p>
        <p className="text-sm text-gray-500 mb-8">
          דפי המוצר הנפרדים הוסרו. פירוט כל מוצר - המחיר בכל סניף, היסטוריית המחיר וההשוואה בין הרשתות - נמצא
          עכשיו בתוך הקטלוג: לוחצים שם על המחיר של המוצר ברשת.
        </p>
        {/* prefetch={false}: this page answers every dead URL, so it must not pull other pages. */}
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            href="/catalog"
            prefetch={false}
            className="text-sm font-semibold px-5 py-2.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
          >
            לקטלוג המוצרים
          </Link>
          <Link
            href="/"
            prefetch={false}
            className="text-sm font-semibold px-5 py-2.5 rounded-lg border border-blue-600 text-blue-700 hover:bg-blue-50"
          >
            לעמוד הראשי
          </Link>
        </div>
      </main>
      <Footer />
    </>
  );
}
