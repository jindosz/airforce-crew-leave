import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PlannerProvider } from './state/usePlannerStore';
import { ThemeProvider } from './state/useTheme';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ErrorBoundary>
        <PlannerProvider>
          <App />
        </PlannerProvider>
      </ErrorBoundary>
    </ThemeProvider>
  </StrictMode>,
);
