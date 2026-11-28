/**
 * Stale-chunk recovery.
 *
 * After a new deploy, asset filenames change (content hash). A browser tab that
 * still holds the previous index.html will try to lazy-load chunks that no longer
 * exist on the server, producing errors like:
 *   "Failed to fetch dynamically imported module: .../VisitConfirmation-XXXX.js"
 *
 * These helpers detect that class of error and reload the page once to pick up the
 * fresh index.html. A short-window guard prevents an infinite reload loop if the
 * failure is NOT actually caused by a stale deploy (e.g. real network outage).
 */

const RELOAD_KEY = "chunkReload:lastReload";
const RELOAD_WINDOW_MS = 10_000;

const CHUNK_ERROR_PATTERNS = [
  "failed to fetch dynamically imported module",
  "error loading dynamically imported module",
  "importing a module script failed",
  "failed to load module script",
  "unable to preload css",
];

export function isChunkLoadError(reason: unknown): boolean {
  if (!reason) return false;
  const message =
    typeof reason === "string"
      ? reason
      : reason instanceof Error
        ? `${reason.name} ${reason.message}`
        : typeof (reason as { message?: unknown }).message === "string"
          ? (reason as { message: string }).message
          : "";
  const lower = message.toLowerCase();
  return CHUNK_ERROR_PATTERNS.some((p) => lower.includes(p));
}

/** Reload the page once within the guard window to recover from a stale deploy. */
export function reloadForStaleChunk(): void {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < RELOAD_WINDOW_MS) {
      // Already reloaded very recently — avoid an infinite loop.
      return;
    }
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // sessionStorage unavailable (private mode / blocked) — reload anyway, once.
  }
  window.location.reload();
}
