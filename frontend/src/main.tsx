import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './auth';
import { ApiError } from './api';
import App from './App';
import { localeReady, useLocale } from './i18n';
import './styles.css';

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Retry what a second attempt can fix: lost connections, overloaded or restarting services,
      // and rate limits (after the wait the server asked for). Never 4xx answers, and never
      // mutations, so a submission is not sent twice.
      retry: (count, error) => {
        if (!(error instanceof ApiError)) return count < 2;
        if (error.status === 429) return count < 1;
        return count < 2 && (error.status === 0 || error.status >= 500);
      },
      retryDelay: (count, error) =>
        error instanceof ApiError && error.retryAfter
          ? Math.min(error.retryAfter * 1000, 15_000)
          : Math.min(1000 * 2 ** count, 8000),
      refetchOnWindowFocus: false,
    },
  },
});
/** Re-renders every page in the new language; auth and cached data live above and are kept. */
function LocalizedApp() {
  return <App key={useLocale()} />;
}
// A visitor who chose English waits for that dictionary (a few kB) instead of seeing Turkish first.
void localeReady.then(() =>
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <QueryClientProvider client={client}>
        <BrowserRouter>
          <AuthProvider>
            <LocalizedApp />
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </React.StrictMode>,
  ),
);
