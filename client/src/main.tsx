import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App.tsx';
import { AuthProvider } from './context/AuthContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { NotificationsProvider } from './context/NotificationsContext';
import { Toaster } from 'react-hot-toast';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <PreferencesProvider>
          <NotificationsProvider>
            <App />
          </NotificationsProvider>
          <Toaster
            position="top-right"
            toastOptions={{
              duration: 3500,
              style: {
                color: 'var(--text-strong)',
                background: 'var(--surface)',
                border: '1px solid var(--border)',
              },
            }}
          />
        </PreferencesProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
