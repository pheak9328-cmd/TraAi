/**
 * Registers the Traspotify Service Worker silently after first load.
 * Never triggers an automatic update popup or forced reload — updates are
 * managed explicitly by the Admin Update Dashboard (/admin).
 */
export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD) return;

  const register = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch(() => {
        // Ignore registration failures in private browsing or restricted contexts.
      });
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}
