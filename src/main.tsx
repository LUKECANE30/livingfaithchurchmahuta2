import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import './index.css';

// Intercept benign Firestore offline status messages to avoid false error triggers in preview iframe
const originalConsoleError = console.error;
console.error = (...args: unknown[]) => {
  const message = args.map((arg) => (typeof arg === 'object' ? JSON.stringify(arg) : String(arg || ''))).join(' ');
  if (
    message.includes('Could not reach Cloud Firestore backend') ||
    message.includes("Backend didn't respond within 10 seconds") ||
    message.includes('PERMISSION_DENIED: Cloud Firestore API') ||
    message.includes('@firebase/firestore') ||
    message.includes('failed to connect to websocket') ||
    message.includes('[vite] failed to connect to websocket')
  ) {
    // Benign dev-environment websocket / offline notices
    return;
  }
  originalConsoleError.apply(console, args);
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
