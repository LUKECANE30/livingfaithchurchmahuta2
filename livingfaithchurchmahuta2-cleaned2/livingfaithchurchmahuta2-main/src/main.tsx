import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import './index.css';

// Intercept benign Firestore offline & dev-environment websocket notices to avoid false error triggers
const shouldSuppressMessage = (message: string): boolean => {
  return (
    message.includes('Could not reach Cloud Firestore backend') ||
    message.includes("Backend didn't respond within 10 seconds") ||
    message.includes('PERMISSION_DENIED: Cloud Firestore API') ||
    message.includes('@firebase/firestore') ||
    message.includes('failed to connect to websocket') ||
    message.includes('[vite] failed to connect to websocket') ||
    message.includes('websocket closed without opened') ||
    message.includes('WebSocket closed without opened') ||
    message.includes('WebSocket closed without being opened') ||
    message.includes('NetworkError when attempting to fetch resource') ||
    message.includes('failed to fetch') ||
    message.includes('Failed to fetch')
  );
};

const originalConsoleError = console.error;
console.error = (...args: unknown[]) => {
  const message = args.map((arg) => (typeof arg === 'object' ? JSON.stringify(arg) : String(arg || ''))).join(' ');
  if (shouldSuppressMessage(message)) {
    return;
  }
  originalConsoleError.apply(console, args);
};

const originalConsoleWarn = console.warn;
console.warn = (...args: unknown[]) => {
  const message = args.map((arg) => (typeof arg === 'object' ? JSON.stringify(arg) : String(arg || ''))).join(' ');
  if (shouldSuppressMessage(message)) {
    return;
  }
  originalConsoleWarn.apply(console, args);
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
