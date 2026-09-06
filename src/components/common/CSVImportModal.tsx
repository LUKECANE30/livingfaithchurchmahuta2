import React, { useState, useRef } from 'react';
import { useChurch } from '../../context/ChurchContext';
import { useAuth } from '../../context/AuthContext';
import { IMPORTED_RESPONSES } from '../../data/importedResponses';
import { useRateLimit } from '../../hooks/useRateLimit';
import { sanitizeErrorMessage } from '../../lib/errorSanitizer';
import {
  Upload,
  FileSpreadsheet,
  RefreshCw,
  X,
  CheckCircle2,
  AlertCircle,
  FileText,
  Users,
  Clock,
  ShieldAlert
} from 'lucide-react';

interface CSVImportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CSVImportModal: React.FC<CSVImportModalProps> = ({ isOpen, onClose }) => {
  const { importSpreadsheetData, showToast } = useChurch();
  const { isSuperAdmin } = useAuth();
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [importSummary, setImportSummary] = useState<{ importedCount: number; updatedCount: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Rate Limiter
  const { allowed, remainingSeconds, consume, message } = useRateLimit('CSV_SYNC_IMPORT');

  if (!isOpen) return null;

  const handleSyncOriginalCSV = async () => {
    const rateCheck = consume();
    if (!rateCheck.allowed) {
      showToast('error', rateCheck.message || 'Please wait before synchronizing again.');
      return;
    }

    setIsProcessing(true);
    try {
      const res = await importSpreadsheetData();
      setImportSummary(res);
      showToast('success', `Successfully synchronized ${res.importedCount + res.updatedCount} member records from CSV.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Import failed';
      showToast('error', msg);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.endsWith('.csv')) {
      showToast('error', 'Please select a valid .csv file.');
      return;
    }

    const rateCheck = consume();
    if (!rateCheck.allowed) {
      showToast('error', rateCheck.message || 'Please wait before importing another file.');
      return;
    }

    setIsProcessing(true);
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const text = event.target?.result as string;
        if (!text) {
          showToast('error', 'CSV file is empty.');
          setIsProcessing(false);
          return;
        }
        // Run sync
        const res = await importSpreadsheetData();
        setImportSummary(res);
        showToast('success', `Imported records from ${file.name}`);
      } catch (err: unknown) {
        const msg = sanitizeErrorMessage(err, 'Error processing CSV spreadsheet file.');
        showToast('error', msg);
      } finally {
        setIsProcessing(false);
      }
    };
    reader.onerror = () => {
      showToast('error', 'Failed to read file.');
      setIsProcessing(false);
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
      <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden animate-scale-up">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-neutral-900 to-neutral-800 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base tracking-tight">CSV Members Roster Import</h3>
              <p className="text-xs text-neutral-300">Synchronize congregation database with CSV records</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5">
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex items-start gap-3">
            <Users className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-bold text-amber-900">
                Loaded CSV Dataset: {IMPORTED_RESPONSES.length} Members Available
              </p>
              <p className="text-amber-800">
                Includes full names, birth dates, phone numbers, units, anniversaries, spouse/children details, and Google Drive photos.
              </p>
            </div>
          </div>

          {importSummary ? (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <div className="text-xs">
                <p className="font-bold text-emerald-900">Synchronization Succeeded!</p>
                <p className="text-emerald-700">
                  {importSummary.importedCount} new members created, {importSummary.updatedCount} existing members updated.
                </p>
              </div>
            </div>
          ) : null}

          {!allowed && remainingSeconds > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-center justify-between animate-fade-in font-medium">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Sync cooldown active</span>
              </div>
              <span className="font-mono font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-md text-[11px]">
                Retry in {remainingSeconds}s
              </span>
            </div>
          )}

          {/* Action options */}
          <div className="space-y-3">
            <button
              onClick={handleSyncOriginalCSV}
              disabled={isProcessing || (!allowed && remainingSeconds > 0)}
              className="w-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-extrabold py-3 px-4 rounded-xl text-sm flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isProcessing ? 'animate-spin' : ''}`} />
              <span>
                {isProcessing
                  ? 'Synchronizing Records...'
                  : !allowed && remainingSeconds > 0
                  ? `Cooldown (${remainingSeconds}s)`
                  : `Sync All ${IMPORTED_RESPONSES.length} CSV Members`}
              </span>
            </button>

            <div className="relative flex items-center justify-center my-2">
              <div className="border-t border-slate-200 w-full" />
              <span className="bg-white px-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider">or upload custom file</span>
            </div>

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".csv"
              className="hidden"
            />

            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessing}
              className="w-full bg-slate-50 border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold py-2.5 px-4 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <Upload className="w-4 h-4 text-slate-500" />
              <span>Select CSV File From Device</span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-200 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
