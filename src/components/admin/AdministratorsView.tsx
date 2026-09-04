import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useChurch } from '../../context/ChurchContext';
import { AdministratorAccessSection } from './AdministratorAccessSection';
import { purgeAllTestAdmins } from '../../services/adminService';
import { ShieldCheck, RefreshCw } from 'lucide-react';

export const AdministratorsView: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  const { showToast } = useChurch();
  const [purging, setPurging] = useState<boolean>(false);

  const handlePurgeTestAccounts = async () => {
    if (!isSuperAdmin) {
      showToast('error', 'Only Super Administrators can purge test accounts.');
      return;
    }
    setPurging(true);
    try {
      const { deletedCount } = await purgeAllTestAdmins();
      showToast('success', `Database scrubbed of test entries (${deletedCount} cleaned).`);
    } catch {
      showToast('error', 'Failed to purge test accounts.');
    } finally {
      setPurging(false);
    }
  };

  return (
    <div id="administrators-view-page" className="space-y-6 animate-fade-in pb-16 lg:pb-8">
      {/* Top action bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 text-[11px] font-bold uppercase tracking-wider mb-1 border border-red-200">
            <ShieldCheck className="w-3.5 h-3.5 text-red-600" />
            <span>Church Governance & Security</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight">
            Administrator Access Control
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Registered database administrators roster with Super Admin role configuration privileges.
          </p>
        </div>

        {isSuperAdmin && (
          <div className="shrink-0">
            <button
              type="button"
              onClick={handlePurgeTestAccounts}
              disabled={purging}
              title="Purge legacy mock entries"
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 border border-slate-300 transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${purging ? 'animate-spin' : ''}`} />
              <span>{purging ? 'Cleaning...' : 'Purge Test Accounts'}</span>
            </button>
          </div>
        )}
      </div>

      <AdministratorAccessSection />
    </div>
  );
};
