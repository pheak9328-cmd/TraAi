/**
 * Runs [fn] when the main thread is next idle (bounded by [timeout] so it
 * still happens on a busy page), and returns a cancel function. Used to keep
 * non-UI startup work — party resume, history reporting, live presence — out
 * of the first paint's way. Falls back to a short timer where
 * requestIdleCallback is missing (Safari).
 */
export function onIdle(fn: () => void, timeout = 2000): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(fn, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, Math.min(timeout, 300));
  return () => window.clearTimeout(id);
}
