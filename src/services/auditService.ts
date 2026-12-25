import { collection, addDoc, getDocs, query, orderBy, limit, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { getAuthHeaders, getSessionToken } from '../lib/authSession';
import { AuditLog, AuditAction } from '../types';
import { addToSyncQueue, isEffectiveOnline } from './offlineSyncService';

const AUDIT_COLLECTION = 'auditLogs';
const LOCAL_AUDIT_KEY = 'church_audit_logs_cache';

export const logAuditEvent = async (
  action: AuditAction,
  performedBy: string,
  performedByName: string,
  targetType: 'member' | 'settings' | 'auth' | 'admin' | 'export',
  description: string,
  targetId?: string,
  details?: Record<string, unknown> | string
): Promise<void> => {
  const logId = `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const newLog: AuditLog = {
    id: logId,
    action,
    performedBy,
    performedByName,
    performedByEmail: performedBy.includes('@') ? performedBy : undefined,
    targetType,
    description,
    targetId: targetId || '',
    targetMemberId: targetType === 'member' ? targetId : undefined,
    targetMemberName: targetType === 'member' ? description : undefined,
    timestamp: new Date().toISOString(),
    details: details || {}
  };

  // 1. Maintain in local audit storage first for instant responsiveness
  try {
    const raw = localStorage.getItem(LOCAL_AUDIT_KEY);
    const logs: AuditLog[] = raw ? JSON.parse(raw) : [];
    logs.unshift(newLog);
    localStorage.setItem(LOCAL_AUDIT_KEY, JSON.stringify(logs.slice(0, 150)));
  } catch {
    // ignore
  }

  // 2. Queue for offline synchronization
  const { id: _, ...logWithoutId } = newLog;
  addToSyncQueue('LOG_AUDIT', 'auditLogs', logId, logWithoutId, `Audit: ${action} - ${description.substring(0, 40)}`);

  // 3. Central Server API write (asynchronous background persistence)
  try {
    fetch('/api/audit-logs', {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(newLog)
    }).catch(() => {});
  } catch {
    // ignore
  }

  // 4. Non-blocking asynchronous write to Cloud Firestore
  if (isEffectiveOnline()) {
    addDoc(collection(db, AUDIT_COLLECTION), logWithoutId).catch((err) => {
      console.warn("Could not save audit log to Firestore immediately, queued for sync:", err);
    });
  }
};

export const getRecentAuditLogs = async (maxCount = 100): Promise<AuditLog[]> => {
  const mergedMap = new Map<string, AuditLog>();

  // 1. Central Server API (shared across all 4 administrator accounts)
  if (getSessionToken()) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(`/api/audit-logs?limit=${encodeURIComponent(String(maxCount))}`, {
        headers: getAuthHeaders(),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.logs)) {
          for (const raw of data.logs) {
            const entry: AuditLog = {
              id: raw.id || `audit_${Date.now()}_${Math.random()}`,
              action: raw.action,
              performedBy: raw.performedBy || raw.adminUid || '',
              performedByName: raw.performedByName || raw.adminName || 'Administrator',
              performedByEmail: raw.performedByEmail,
              targetType: raw.targetType || 'auth',
              description: raw.description || (typeof raw.details === 'string' ? raw.details : ''),
              targetId: raw.targetId || raw.targetMemberId || '',
              targetMemberId: raw.targetMemberId,
              targetMemberName: raw.targetMemberName,
              timestamp: raw.timestamp || new Date().toISOString(),
              details: raw.details || {}
            };
            mergedMap.set(entry.id, entry);
          }
        }
      }
    } catch {
      // continue to Firestore/local fallback
    }
  }

  // 2. Also merge Cloud Firestore logs when available
  try {
    const q = query(
      collection(db, AUDIT_COLLECTION),
      orderBy('timestamp', 'desc'),
      limit(maxCount)
    );
    const snap = await Promise.race([
      getDocs(q),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000))
    ]);
    if (snap) {
      snap.forEach((d) => {
        if (!mergedMap.has(d.id)) {
          mergedMap.set(d.id, { id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) });
        }
      });
    }
  } catch (error) {
    console.warn("Could not query audit logs from Firestore, using shared server/local logs:", error);
  }

  if (mergedMap.size > 0) {
    const sorted = Array.from(mergedMap.values())
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, maxCount);
    try {
      localStorage.setItem(LOCAL_AUDIT_KEY, JSON.stringify(sorted));
    } catch {}
    return sorted;
  }

  // 3. Local fallback
  try {
    const raw = localStorage.getItem(LOCAL_AUDIT_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }

  return [];
};

export const listAuditLogs = async (
  actionFilter?: AuditAction,
  maxCount = 100
): Promise<AuditLog[]> => {
  const allLogs = await getRecentAuditLogs(maxCount);
  if (!actionFilter || actionFilter === ('all' as unknown as AuditAction)) {
    return allLogs;
  }
  return allLogs.filter((l) => l.action === actionFilter);
};
