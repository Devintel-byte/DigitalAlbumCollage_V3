/**
 * Random hex id that works everywhere. `crypto.randomUUID()` only exists on secure pages
 * (HTTPS / localhost), so it throws on a phone opening the dev server over plain http://.
 * `getRandomValues` is available in every context; Math.random is the last-resort fallback.
 */
export function randomHex(bytes = 16): string {
  const buf = new Uint8Array(bytes);
  const c = typeof globalThis !== "undefined" ? (globalThis.crypto as Crypto | undefined) : undefined;
  if (c && typeof c.getRandomValues === "function") c.getRandomValues(buf);
  else for (let i = 0; i < bytes; i++) buf[i] = Math.floor(Math.random() * 256);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}
