import React from 'react';
import { WifiOff, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const OfflineBanner: React.FC = () => {
  const { isOnline } = useAuth();

  if (isOnline) return null;

  return (
    <div 
      id="offline-banner"
      className="bg-amber-600 text-white px-4 py-2 text-xs md:text-sm font-medium flex items-center justify-between shadow-inner transition-all"
    >
      <div className="flex items-center gap-2 max-w-5xl mx-auto w-full justify-center">
        <WifiOff className="w-4 h-4 shrink-0 animate-pulse text-amber-200" />
        <span>
          <strong>Offline Mode Active:</strong> Nigerian low-bandwidth network resilient mode enabled. You can still register & view records; all changes will automatically sync to Firebase once internet connection returns.
        </span>
        <ShieldCheck className="w-4 h-4 shrink-0 text-amber-200 hidden sm:inline" />
      </div>
    </div>
  );
};
