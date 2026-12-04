import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { registerServiceWorker } from '@/lib/pwa';
import { queryClient } from '@/lib/queryClient';
import { initQueryPersistence } from '@/lib/queryPersist';
import { routes } from '@/routes';
// Sets the remembered phone/desktop frame and the dark theme on <html> before
// the first paint, so the app never flashes the other layout on the way in.
import '@/state/ui';
import '@/styles/global.css';

// Hydrate cached Home/Explore data from IndexedDB for instant startup paint
// and register the silent offline-cache Service Worker.
initQueryPersistence(queryClient);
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
