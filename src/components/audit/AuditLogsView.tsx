import React, { useState, useEffect } from 'react';
import { AuditLog, AuditAction } from '../../types';
import { listAuditLogs } from '../../services/auditService';
import {
  History,
  Shield,
  Search,
  Filter,
  RefreshCw,
  Clock,
  User,
  Activity,
  Trash2,
  Edit,
  PlusCircle,
  FileSpreadsheet
} from 'lucide-react';

export const AuditLogsView: React.FC = () => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const data = await listAuditLogs(
        actionFilter !== 'all' ? (actionFilter as AuditAction) : undefined,
        100
      );
      setLogs(data);
    } catch (err: unknown) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [actionFilter]);

  const filteredLogs = logs.filter((log) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    const detailsStr = typeof log.details === 'object' ? JSON.stringify(log.details) : (log.details || '');
    return (
      log.performedByName?.toLowerCase().includes(q) ||
      log.performedByEmail?.toLowerCase().includes(q) ||
      log.targetMemberId?.toLowerCase().includes(q) ||
      log.targetMemberName?.toLowerCase().includes(q) ||
      detailsStr.toLowerCase().includes(q)
    );
  });

  const getActionBadge = (action: AuditAction) => {
    switch (action) {
      case 'CREATE_MEMBER':
        return <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800">Created Member</span>;
      case 'UPDATE_MEMBER':
        return <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-100 text-blue-800">Updated Member</span>;
      case 'DELETE_MEMBER':
        return <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-100 text-rose-800">Archived Member</span>;
      case 'RESTORE_MEMBER':
        return <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-purple-100 text-purple-800">Restored Member</span>;
      case 'HARD_DELETE_MEMBER':
        return <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-red-700 text-white">Permanently Deleted</span>;
      case 'UPDATE_SETTINGS':
        return <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-800">Updated Settings</span>;
      case 'ADMIN_LOGIN':
        return <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-800">Admin Login</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-800">{action}</span>;
    }
  };

  return (
    <div id="audit-logs-page" className="space-y-6 animate-fade-in pb-16 lg:pb-8">
      {/* Header */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 text-slate-900 shadow-sm border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-50 text-red-700 text-xs font-extrabold uppercase tracking-wider mb-2 border border-red-200">
            <Shield className="w-3.5 h-3.5 text-red-600" />
            <span>Cybersecurity & Accountability Trail</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-slate-950 tracking-tight">
            Security Audit Logs
          </h2>
          <p className="text-sm text-slate-600 max-w-xl font-medium">
            Immutable log of all member registrations, modifications, record deletions, setting changes, and administrator logins.
          </p>
        </div>

        <button
          onClick={fetchLogs}
          className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm border border-slate-200 flex items-center gap-2 transition-colors shrink-0 active:scale-95"
        >
          <RefreshCw className={`w-4 h-4 text-red-600 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Logs</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search audit trail by administrator name, member ID, or changes..."
            className="w-full bg-slate-50 text-xs sm:text-sm pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
          />
        </div>

        <div className="w-full sm:w-64">
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="w-full bg-slate-50 text-xs sm:text-sm p-2.5 rounded-xl border border-slate-200 font-medium focus:outline-none focus:ring-2 focus:ring-red-600"
          >
            <option value="all">All Action Types</option>
            <option value="CREATE_MEMBER">Create Member</option>
            <option value="UPDATE_MEMBER">Update Member</option>
            <option value="DELETE_MEMBER">Delete / Archive Member</option>
            <option value="RESTORE_MEMBER">Restore Member</option>
            <option value="HARD_DELETE_MEMBER">Hard Delete Member</option>
            <option value="UPDATE_SETTINGS">Update Church Settings</option>
            <option value="ADMIN_LOGIN">Admin Login</option>
          </select>
        </div>
      </div>

      {/* Logs Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">Timestamp</th>
                <th className="py-3.5 px-4">Action</th>
                <th className="py-3.5 px-4">Administrator</th>
                <th className="py-3.5 px-4">Target Member / Entity</th>
                <th className="py-3.5 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs sm:text-sm text-slate-700">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400 italic">
                    No security audit logs found for the selected filter.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 text-slate-500 font-mono text-xs whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{new Date(log.timestamp).toLocaleString()}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {getActionBadge(log.action)}
                      </td>

                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900">{log.performedByName || 'System'}</p>
                        <p className="text-[11px] text-slate-500">{log.performedByEmail}</p>
                      </td>

                      <td className="py-3 px-4">
                        {log.targetMemberName ? (
                          <div>
                            <p className="font-semibold text-slate-800">{log.targetMemberName}</p>
                            {log.targetMemberId && (
                              <p className="text-[11px] font-mono text-amber-700">{log.targetMemberId}</p>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 text-xs">-</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                        {typeof log.details === 'object' ? JSON.stringify(log.details) : (log.details || '-')}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
