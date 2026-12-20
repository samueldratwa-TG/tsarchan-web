"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { oldProductPathToHref } from "@/lib/productHash";

const subscribeNever = () => () => {};
const readOldProductHref = () => oldProductPathToHref(window.location.pathname);
const readOnServer = () => null;

/**
 * On the 404 page only. A visitor who followed a link to a removed product page
 * (/catalog/<chain>/<barcode>) gets a link to the same product inside the catalog
 * (/catalog#<chain>/<barcode>).
 *
 * A link the person clicks, deliberately NOT an automatic redirect. Some crawlers run the page's
 * scripts (Meta's did, about 33,000 requests a day in December 2026), and a redirect would turn
 * every dead URL they still ask for into a load of /catalog plus the chain's store file: several
 * requests and hundreds of KB instead of one small 404.
 */
export function OldProductLink() {
  // The 404 page is prerendered once for every dead URL, so the path is only known in the browser.
  const href = useSyncExternalStore(subscribeNever, readOldProductHref, readOnServer);
  if (!href) return null;
  return (
    <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-4 mb-8">
      <p className="font-semibold text-gray-900 mb-3">דף המוצר הזה עבר לתוך הקטלוג</p>
      {/* prefetch={false}: showing this box must not fetch /catalog by itself. */}
      <Link
        href={href}
        prefetch={false}
        className="inline-block text-sm font-semibold px-5 py-2.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
      >
        לפתיחת המוצר בקטלוג
      </Link>
    </div>
  );
}
