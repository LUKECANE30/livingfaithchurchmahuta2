import React, { useState } from 'react';
import { useChurch } from '../../context/ChurchContext';
import { 
  Wifi, 
  WifiOff, 
  RefreshCw, 
  HardDrive, 
  Database, 
  CheckCircle2, 
  AlertTriangle, 
  Clock, 
  X, 
  Layers, 
  ShieldCheck,
  Zap,
  ArrowUpRight,
  Info,
  Trash2
} from 'lucide-react';

export const OfflineSyncIndicator: React.FC = () => {
  const { 
    syncStatus, 
    triggerManualSync, 
    toggleSimulatedOffline, 
    storageDiagnostics,
    refreshDiagnostics,
    clearPendingQueue
  } = useChurch();

  const [isOpen, setIsOpen] = useState(false);
  const [isManualSyncing, setIsManualSyncing] = useState(false);

  const handleSyncNow = async () => {
    setIsManualSyncing(true);
    try {
      await triggerManualSync();
    } finally {
      setIsManualSyncing(false);
    }
  };

  const isOffline = !syncStatus.isOnline;
  const isSyncing = syncStatus.isSyncing || isManualSyncing;
  const pendingCount = syncStatus.pendingCount;

  // Format last sync time nicely
  const formatLastSync = (isoString: string | null) => {
    if (!isoString) return 'Not yet synced';
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return 'Recently';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  return (
    <>
      {/* Clickable Header Badge */}
      <button
        id="offline-sync-indicator-btn"
        onClick={() => {
          refreshDiagnostics();
          setIsOpen(true);
        }}
        className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border shadow-2xs select-none active:scale-95 ${
          isOffline
            ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100 hover:border-amber-400'
            : isSyncing
            ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
            : pendingCount > 0
            ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
            : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
        }`}
        title="Click to open Offline-First Sync & Local Storage Hub"
      >
        {isOffline ? (
          <>
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
            </span>
            <WifiOff className="w-3.5 h-3.5 text-amber-600" />
            <span className="hidden sm:inline">Offline</span>
            {pendingCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-200 text-amber-900">
                {pendingCount}
              </span>
            )}
          </>
        ) : isSyncing ? (
          <>
            <RefreshCw className="w-3.5 h-3.5 text-blue-600 animate-spin" />
            <span className="hidden sm:inline">Syncing...</span>
            {pendingCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-blue-200 text-blue-900">
                {pendingCount}
              </span>
            )}
          </>
        ) : pendingCount > 0 ? (
          <>
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            <span className="hidden sm:inline">Pending Sync</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-200 text-amber-900">
              {pendingCount}
            </span>
          </>
        ) : (
          <>
            <span className="relative flex h-2 w-2">
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <Wifi className="w-3.5 h-3.5 text-emerald-600" />
            <span className="hidden sm:inline">Online (Synced)</span>
          </>
        )}
      </button>

      {/* Offline-First Sync & Storage Hub Modal */}
      {isOpen && (
        <div 
          id="offline-sync-hub-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl max-w-2xl w-full border border-slate-200 shadow-2xl overflow-hidden my-8 animate-scale-up">
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white px-6 py-5 flex items-center justify-between border-b border-slate-700">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-red-600/20 text-red-400 border border-red-500/30">
                  <Database className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-black tracking-tight text-white flex items-center gap-2">
                    Offline-First Sync & Storage Hub
                  </h2>
                  <p className="text-xs text-slate-300">
                    Stores on your device first, syncs with central cloud backend upon connection
                  </p>
                </div>
              </div>
              <button
                id="close-offline-sync-modal-btn"
                onClick={() => setIsOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
              {/* Architecture Overview Banner */}
              <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200/80 flex items-start gap-3 text-blue-900">
                <Info className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="font-bold">How Offline-First Sync Operates</p>
                  <p className="text-blue-800 leading-relaxed">
                    All additions, edits, WSF assignments, and archive actions write instantly to your local device memory & persistent browser storage. When internet access is active, records automatically synchronize sequentially with the central Cloud Firestore database.
                  </p>
                </div>
              </div>

              {/* Status Metric Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {/* Connection Mode */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-semibold mb-1">
                    <span>Network</span>
                    {isOffline ? <WifiOff className="w-4 h-4 text-amber-600" /> : <Wifi className="w-4 h-4 text-emerald-600" />}
                  </div>
                  <div className="text-sm font-black text-slate-900">
                    {isOffline ? (syncStatus.isSimulatedOffline ? 'Simulated Offline' : 'Device Offline') : 'Cloud Connected'}
                  </div>
                </div>

                {/* Pending Queue */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-semibold mb-1">
                    <span>Pending Sync</span>
                    <Clock className="w-4 h-4 text-slate-500" />
                  </div>
                  <div className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <span>{pendingCount}</span>
                    <span className="text-xs font-medium text-slate-500">items</span>
                  </div>
                </div>

                {/* Local Cache */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-semibold mb-1">
                    <span>Cached Data</span>
                    <HardDrive className="w-4 h-4 text-slate-500" />
                  </div>
                  <div className="text-sm font-black text-slate-900">
                    {storageDiagnostics.membersCount} <span className="text-xs font-medium text-slate-500">records</span>
                  </div>
                </div>

                {/* Last Cloud Sync */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-semibold mb-1">
                    <span>Last Synced</span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="text-xs font-black text-slate-900 line-clamp-1">
                    {formatLastSync(syncStatus.lastSyncTime)}
                  </div>
                </div>
              </div>

              {/* Simulated Offline Mode Switcher */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-amber-100 text-amber-800">
                    <Zap className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">Simulate Offline Mode (Testing & Demo)</h4>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Temporarily disconnects Firebase network traffic to test offline registration, local edits, and queue behavior without having to disable your device Wi-Fi.
                    </p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    id="toggle-simulated-offline-checkbox"
                    checked={syncStatus.isSimulatedOffline}
                    onChange={(e) => toggleSimulatedOffline(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
                </label>
              </div>

              {/* Pending Queue Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Layers className="w-4 h-4 text-slate-500" />
                    <span>Pending Local Mutations Queue ({pendingCount})</span>
                  </h3>
                  <div className="flex items-center gap-2">
                    {pendingCount > 0 && (
                      <button
                        id="clear-stale-queue-btn"
                        onClick={clearPendingQueue}
                        title="Clear queue if mutations are stale or already synchronized"
                        className="text-xs text-rose-600 hover:text-rose-800 font-semibold flex items-center gap-1 hover:underline"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Clear Queue</span>
                      </button>
                    )}
                    <button
                      id="refresh-storage-diagnostics-btn"
                      onClick={refreshDiagnostics}
                      className="text-xs text-slate-600 hover:text-slate-900 font-semibold flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                {syncStatus.queue.length === 0 ? (
                  <div className="p-6 text-center rounded-xl bg-slate-50 border border-slate-200 text-slate-500">
                    <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                    <p className="text-sm font-bold text-slate-800">All local mutations are fully synchronized</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Your device database and the central Cloud Firestore are identical.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-52 overflow-y-auto bg-white">
                    {syncStatus.queue.map((item) => (
                      <div key={item.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider shrink-0 ${
                              item.action === 'CREATE_MEMBER'
                                ? 'bg-emerald-100 text-emerald-800'
                                : item.action === 'UPDATE_MEMBER'
                                ? 'bg-blue-100 text-blue-800'
                                : item.action === 'DELETE_MEMBER' || item.action === 'HARD_DELETE_MEMBER'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-slate-100 text-slate-800'
                            }`}
                          >
                            {item.action.replace('_', ' ')}
                          </span>
                          <span className="font-semibold text-slate-900 truncate">
                            {item.description || item.docId}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] text-slate-400">
                            {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              item.status === 'pending'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : item.status === 'syncing'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : item.status === 'synced'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-red-50 text-red-700 border border-red-200'
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Local Storage Footprint Details */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">Client Local Storage Allocation</span>
                  <span className="font-bold text-slate-900">{storageDiagnostics.cacheSizeFormatted}</span>
                </div>
                <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                  <div className="bg-emerald-600 h-1.5 rounded-full w-[8%]"></div>
                </div>
                <p className="text-[11px] text-slate-400">
                  Sufficient capacity remaining on local device for tens of thousands of church member records.
                </p>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 font-medium hidden sm:inline">
                {isOffline ? 'Reconnection will trigger automatic synchronization' : 'Cloud connection established'}
              </span>
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  id="modal-dismiss-btn"
                  onClick={() => setIsOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 rounded-xl transition-colors"
                >
                  Close
                </button>
                <button
                  id="force-cloud-sync-btn"
                  onClick={handleSyncNow}
                  disabled={isOffline || isSyncing}
                  className="flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-black rounded-xl transition-all shadow-xs disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Synchronizing...' : 'Force Cloud Sync Now'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
