import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { registerServiceWorker } from '@/lib/pwa';
import { queryClient } from '@/lib/queryClient';
import { initQueryPersistence } from '@/lib/queryPersist';
import { preloadRoute } from '@/pageRegistry';
import { routes } from '@/routes';
import '@/state/ui';
import '@/styles/global.css';

// Hydrate persisted IndexedDB feeds, preload the landing route chunk + data in
// parallel with React mount (eliminating the `/` -> `/home` waterfall), and
// register the silent offline-cache service worker.
initQueryPersistence(queryClient);
const initialPath = window.location.pathname === '/' ? '/home' : window.location.pathname;
preloadRoute(initialPath);
registerServiceWorker();

const router = createBrowserRouter(routes);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);
