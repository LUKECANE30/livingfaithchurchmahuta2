import { collection, addDoc, getDocs, query, orderBy, limit, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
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
      headers: { 'Content-Type': 'application/json' },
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
  try {
    const q = query(
      collection(db, AUDIT_COLLECTION),
      orderBy('timestamp', 'desc'),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    const logs: AuditLog[] = [];
    snap.forEach((d) => {
      logs.push({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) });
    });
    if (logs.length > 0) {
      localStorage.setItem(LOCAL_AUDIT_KEY, JSON.stringify(logs));
      return logs;
    }
  } catch (error) {
    console.warn("Could not query audit logs from Firestore, reading local cache:", error);
  }

  // Local fallback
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
