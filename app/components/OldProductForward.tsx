"use client";

import { useEffect, useSyncExternalStore } from "react";
import { oldProductPathToHref } from "@/lib/productHash";

const subscribeNever = () => () => {};
const readOldProductHref = () => oldProductPathToHref(window.location.pathname);
const readOnServer = () => null;

/**
 * On the 404 page only. A visitor who followed a link to a removed product page
 * (/catalog/<chain>/<barcode>) is sent to the same product inside the catalog
 * (/catalog#<chain>/<barcode>). It runs in the browser, after the response: the URL itself still
 * answers HTTP 404, which is what a crawler gets.
 */
export function OldProductForward() {
  // The 404 page is prerendered once for every dead URL, so the path is only known in the browser.
  const href = useSyncExternalStore(subscribeNever, readOldProductHref, readOnServer);

  useEffect(() => {
    if (href) window.location.replace(href);
  }, [href]);

  if (!href) return null;
  return (
    <p className="text-sm font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5 mb-6" role="status">
      מעביר לקטלוג...
    </p>
  );
}
