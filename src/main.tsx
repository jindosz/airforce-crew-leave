import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PlannerProvider } from './state/usePlannerStore';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <PlannerProvider>
        <App />
      </PlannerProvider>
    </ErrorBoundary>
  </StrictMode>,
);
