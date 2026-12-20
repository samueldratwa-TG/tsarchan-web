// A product's detail is a panel inside /catalog, addressed by the URL fragment:
//   /catalog#<chain>/<encodeURIComponent(barcode)>
// A fragment never reaches the server, so a product has no URL of its own for a crawler to fetch
// (the per-product pages were removed in December 2026 for exactly that reason).
import { CHAIN_NAMES } from "./catalogNames";

export interface ProductRef {
  chain: string;
  bc: string;
}

/** The in-page link of a product: "#<chain>/<barcode>". */
export function productHash(chain: string, bc: string): string {
  return `#${chain}/${encodeURIComponent(bc)}`;
}

/** "#shufersal/7290000964775" -> { chain, bc }. Anything else -> null, and no panel opens. */
export function parseProductHash(hash: string): ProductRef | null {
  const m = /^#?([a-z_]+)\/([^/#?]+)$/.exec(hash);
  if (!m) return null;
  // An own key only: the pattern also matches "constructor" and the other Object.prototype names.
  if (!Object.hasOwn(CHAIN_NAMES, m[1])) return null;
  let bc: string;
  try {
    bc = decodeURIComponent(m[2]);
  } catch {
    return null; // malformed %-sequence
  }
  return bc ? { chain: m[1], bc } : null;
}

/** The path of a removed product page, "/catalog/<chain>/<barcode>", -> the same product inside
 *  the catalog, "/catalog#<chain>/<barcode>". Any other path -> null. */
export function oldProductPathToHref(pathname: string): string | null {
  const m = /^\/catalog\/([^/]+)\/([^/]+)\/?$/.exec(pathname);
  if (!m) return null;
  const ref = parseProductHash(`#${m[1]}/${m[2]}`);
  return ref ? `/catalog${productHash(ref.chain, ref.bc)}` : null;
}
