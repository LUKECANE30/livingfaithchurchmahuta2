import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  getAllMembers,
  getMemberById,
  upsertMember,
  deleteMemberById,
  syncMembersBatch,
  deduplicateMembersServer,
  getChurchSettingsServer,
  saveChurchSettingsServer,
  saveAuditLogServer,
  getAuditLogsServer,
  getAllAdminsServer,
  saveAdminServer,
  syncAdminsBatchServer,
  deleteAdminServer
} from './server/memberDb';

const app = express();
const PORT = 3000;

// ==========================================
// 1. Structured API Error Hierarchy & Classes
// ==========================================

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly errorCode: string;
  public readonly details?: Record<string, string>;
  public readonly isOperational: boolean;

  constructor(
    statusCode: number,
    errorCode: string,
    userMessage: string,
    details?: Record<string, string>
  ) {
    super(userMessage);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class BadRequestError extends ApiError {
  constructor(message = 'Invalid request parameters', details?: Record<string, string>) {
    super(400, 'BAD_REQUEST', message, details);
  }
}

export class UnauthorizedError extends ApiError {
  constructor(message = 'Authentication credentials are required to access this resource') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenError extends ApiError {
  constructor(message = 'You do not have permission to perform this action') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends ApiError {
  constructor(message = 'The requested resource was not found') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ValidationError extends ApiError {
  constructor(message = 'Validation failed for one or more fields', details?: Record<string, string>) {
    super(422, 'VALIDATION_ERROR', message, details);
  }
}

export class RateLimitError extends ApiError {
  constructor(message = 'Too many requests. Please wait a moment before trying again.') {
    super(429, 'RATE_LIMITED', message);
  }
}

export class InternalServerError extends ApiError {
  constructor(message = 'An unexpected internal server error occurred') {
    super(500, 'INTERNAL_SERVER_ERROR', message);
  }
}

// ==========================================
// 2. Correlation / Request ID Middleware
// ==========================================

interface CustomRequest extends Request {
  requestId?: string;
  startTime?: number;
}

app.use((req: CustomRequest, res: Response, next: NextFunction) => {
  const reqIdHeader = req.headers['x-request-id'];
  const requestId = (typeof reqIdHeader === 'string' && reqIdHeader.trim())
    ? reqIdHeader.trim()
    : `req_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`;
  
  req.requestId = requestId;
  req.startTime = Date.now();
  res.setHeader('X-Request-Id', requestId);
  res.setHeader('X-Content-Type-Options', 'nosniff');

  // Universal CORS Headers for preview iframe and cross-origin synchronization
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-Request-Id');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
});

// ==========================================
// 3. Body Parsers with Safe JSON Syntax Shield
// ==========================================

app.use(express.json({ limit: '5mb' }));

// Intercept Body-Parser Malformed JSON Syntax Errors
// Never expose SyntaxError stack trace or raw parser message
app.use((err: unknown, req: CustomRequest, res: Response, next: NextFunction) => {
  if (err instanceof SyntaxError && 'status' in err && (err as { status: number }).status === 400 && 'body' in err) {
    const requestId = req.requestId || 'req_unknown';
    res.status(400).json({
      success: false,
      error: {
        code: 'MALFORMED_JSON_PAYLOAD',
        message: 'The request body could not be parsed. Please verify the JSON syntax format.'
      },
      timestamp: new Date().toISOString(),
      requestId
    });
    return;
  }
  next(err);
});

app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// ==========================================
// 4. Safe JSON Response Helper
// ==========================================

export const sendSafeError = (
  res: Response,
  statusCode: number,
  errorCode: string,
  userMessage: string,
  details?: Record<string, string>,
  requestId?: string
) => {
  res.status(statusCode).json({
    success: false,
    error: {
      code: errorCode,
      message: userMessage,
      ...(details ? { details } : {})
    },
    timestamp: new Date().toISOString(),
    ...(requestId ? { requestId } : {})
  });
};

// ==========================================
// 5. Structured API Routes
// ==========================================

// Health Check API
app.get('/api/health', (req: CustomRequest, res: Response) => {
  res.json({
    success: true,
    status: 'healthy',
    environment: process.env.NODE_ENV || 'development',
    timestamp: new Date().toISOString(),
    requestId: req.requestId
  });
});

// System Status API
app.get('/api/system/status', (req: CustomRequest, res: Response) => {
  const members = getAllMembers();
  res.json({
    success: true,
    church: {
      name: 'Living Faith Church Mahuta, Kaduna',
      system: 'Church Membership & Workforce Management',
      storageEngine: 'Centralized Server Database + Multi-Admin Real-Time Sync',
      securityProfile: 'Strict Safe-Error Shield Active',
      totalMembers: members.length
    },
    timestamp: new Date().toISOString(),
    requestId: req.requestId
  });
});

// Central Member Directory Endpoints (Shared Across All Administrators)
// Keep track of connected SSE clients across all admin sessions for instant real-time synchronization
const sseClients = new Set<Response>();

const broadcastMemberEvent = (eventType: string, data: any) => {
  const payload = `event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
};

// Real-Time Server-Sent Events (SSE) Stream for Instant Multi-Admin Synchronization
app.get('/api/members/events', (req: CustomRequest, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof (res as any).flushHeaders === 'function') {
    (res as any).flushHeaders();
  }

  const allMembers = getAllMembers();
  const activeMembers = allMembers.filter((m) => !m.isDeleted);

  // Send initial connection snapshot
  res.write(
    `event: connected\ndata: ${JSON.stringify({
      status: 'connected',
      totalMembers: allMembers.length,
      activeMembers: activeMembers.length,
      timestamp: new Date().toISOString()
    })}\n\n`
  );

  sseClients.add(res);

  // Heartbeat ping every 15 seconds to keep the SSE tunnel alive
  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 15000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

app.get('/api/members', (req: CustomRequest, res: Response) => {
  const members = getAllMembers();
  const active = members.filter((m) => !m.isDeleted);
  res.json({
    success: true,
    count: members.length,
    activeCount: active.length,
    members,
    timestamp: new Date().toISOString(),
    requestId: req.requestId
  });
});

app.get('/api/members/:id', (req: CustomRequest, res: Response, next: NextFunction) => {
  try {
    const member = getMemberById(req.params.id);
    if (!member) {
      throw new NotFoundError(`Member with ID '${req.params.id}' was not found.`);
    }
    res.json({
      success: true,
      member,
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/members', (req: CustomRequest, res: Response, next: NextFunction) => {
  try {
    const payload = req.body;
    if (!payload || !payload.fullName) {
      throw new BadRequestError('Member payload must include a valid full name.');
    }
    const adminName = req.body.adminName || req.body.createdBy || 'Administrator';
    const saved = upsertMember(payload, adminName);
    
    // Broadcast live event to all connected admin screens
    const all = getAllMembers();
    broadcastMemberEvent('members_updated', {
      action: 'CREATED',
      member: saved,
      totalCount: all.length,
      activeCount: all.filter((m) => !m.isDeleted).length,
      timestamp: new Date().toISOString()
    });

    res.status(201).json({
      success: true,
      member: saved,
      timestamp: new Date().toISOString(),
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

app.put('/api/members/:id', (req: CustomRequest, res: Response, next: NextFunction) => {
  try {
    const adminName = req.body.adminName || req.body.updatedBy || 'Administrator';
    const payload = {
      ...req.body,
      id: req.params.id,
      memberId: req.body.memberId || req.params.id
    };
    const saved = upsertMember(payload, adminName);

    // Broadcast live event to all connected admin screens
    const all = getAllMembers();
    broadcastMemberEvent('members_updated', {
      action: 'UPDATED',
      member: saved,
      totalCount: all.length,
      activeCount: all.filter((m) => !m.isDeleted).length,
      timestamp: new Date().toISOString()
    });

    res.json({
      success: true,
      member: saved,
      timestamp: new Date().toISOString(),
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/members/:id', (req: CustomRequest, res: Response, next: NextFunction) => {
  try {
    const adminName = req.body?.adminName || 'Administrator';
    const deleted = deleteMemberById(req.params.id, adminName);
    if (!deleted) {
      throw new NotFoundError(`Member with ID '${req.params.id}' was not found.`);
    }

    // Broadcast live event to all connected admin screens
    const all = getAllMembers();
    broadcastMemberEvent('members_updated', {
      action: 'DELETED',
      member: deleted,
      totalCount: all.length,
      activeCount: all.filter((m) => !m.isDeleted).length,
      timestamp: new Date().toISOString()
    });

    res.json({
      success: true,
      member: deleted,
      timestamp: new Date().toISOString(),
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// Multi-Admin Database Reconciliation & Batch Synchronization Endpoint
app.post('/api/members/sync', (req: CustomRequest, res: Response, next: NextFunction) => {
  try {
    const { members: incoming, adminName } = req.body || {};
    const result = syncMembersBatch(Array.isArray(incoming) ? incoming : [], adminName);

    if (result.newOrUpdated > 0) {
      const active = result.members.filter((m) => !m.isDeleted);
      broadcastMemberEvent('members_updated', {
        action: 'BATCH_SYNC',
        totalCount: result.totalCount,
        activeCount: active.length,
        newOrUpdated: result.newOrUpdated,
        timestamp: new Date().toISOString()
      });
    }

    res.json({
      success: true,
      totalCount: result.totalCount,
      activeCount: result.members.filter((m) => !m.isDeleted).length,
      newOrUpdated: result.newOrUpdated,
      members: result.members,
      timestamp: new Date().toISOString(),
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// Admin Deduplication Trigger Route
app.post('/api/members/deduplicate', (req: CustomRequest, res: Response, next: NextFunction) => {
  try {
    const result = deduplicateMembersServer();
    const active = result.members.filter((m) => !m.isDeleted);

    broadcastMemberEvent('members_updated', {
      action: 'DEDUPLICATED',
      totalCount: result.remainingCount,
      activeCount: active.length,
      removedCount: result.removedCount,
      timestamp: new Date().toISOString()
    });

    res.json({
      success: true,
      removedCount: result.removedCount,
      remainingCount: result.remainingCount,
      activeCount: active.length,
      members: result.members,
      timestamp: new Date().toISOString(),
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// Member Payload Server-Side Validation Route
app.post('/api/members/validate', (req: CustomRequest, res: Response, next: NextFunction) => {
  try {
    const { fullName, phoneNumber, dateOfBirth, email } = req.body || {};
    const fieldErrors: Record<string, string> = {};

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 3) {
      fieldErrors.fullName = 'Full Name is required and must contain at least 3 characters.';
    }

    if (!phoneNumber || typeof phoneNumber !== 'string' || phoneNumber.replace(/\D/g, '').length < 8) {
      fieldErrors.phoneNumber = 'A valid phone number with at least 8 digits is required.';
    }

    if (!dateOfBirth || typeof dateOfBirth !== 'string') {
      fieldErrors.dateOfBirth = 'Date of birth is required.';
    } else {
      const parsedDob = new Date(dateOfBirth);
      if (isNaN(parsedDob.getTime()) || parsedDob > new Date()) {
        fieldErrors.dateOfBirth = 'Date of birth must be a valid past date.';
      }
    }

    if (email && typeof email === 'string' && email.trim()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email.trim())) {
        fieldErrors.email = 'Please provide a valid email format.';
      }
    }

    if (Object.keys(fieldErrors).length > 0) {
      throw new ValidationError('Validation failed for one or more member profile fields.', fieldErrors);
    }

    res.json({
      success: true,
      message: 'Member data passed server-side schema validation.',
      timestamp: new Date().toISOString(),
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// Audit Event Ingestion & Verification
app.post('/api/audit/verify', (req: CustomRequest, res: Response, next: NextFunction) => {
  try {
    const { eventType, adminUid, actionDescription } = req.body || {};

    if (!eventType || typeof eventType !== 'string') {
      throw new BadRequestError('Audit eventType is required.');
    }
    if (!adminUid || typeof adminUid !== 'string') {
      throw new UnauthorizedError('Administrator identity is required for audit event verification.');
    }
    if (!actionDescription || typeof actionDescription !== 'string') {
      throw new BadRequestError('Audit actionDescription is required.');
    }

    res.json({
      success: true,
      verified: true,
      loggedAt: new Date().toISOString(),
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// Central Church Settings API
app.get('/api/settings', (req: CustomRequest, res: Response) => {
  const settings = getChurchSettingsServer();
  res.json({ success: true, settings, requestId: req.requestId });
});

app.post('/api/settings', (req: CustomRequest, res: Response) => {
  const updated = saveChurchSettingsServer(req.body || {});
  res.json({ success: true, settings: updated, requestId: req.requestId });
});

// Central Audit Logs API
app.get('/api/audit-logs', (req: CustomRequest, res: Response) => {
  const limit = parseInt(req.query.limit as string) || 100;
  const logs = getAuditLogsServer(limit);
  res.json({ success: true, count: logs.length, logs, requestId: req.requestId });
});

app.post('/api/audit-logs', (req: CustomRequest, res: Response) => {
  const saved = saveAuditLogServer(req.body || {});
  res.status(201).json({ success: true, log: saved, requestId: req.requestId });
});

// Central Multi-Admin Directory API (persists across all devices and profiles)
app.get('/api/admins', (req: CustomRequest, res: Response) => {
  const admins = getAllAdminsServer();
  res.json({ success: true, count: admins.length, admins, requestId: req.requestId });
});

app.post('/api/admins', (req: CustomRequest, res: Response, next: NextFunction) => {
  try {
    const adminData = req.body;
    if (!adminData || (!adminData.email && !adminData.uid)) {
      throw new BadRequestError('Admin profile must include email or uid.');
    }
    const saved = saveAdminServer(adminData);
    // Broadcast live event to all connected admin sessions
    broadcastMemberEvent('admins_updated', {
      action: 'ADMIN_SAVED',
      admin: saved,
      timestamp: new Date().toISOString()
    });
    res.status(201).json({ success: true, admin: saved, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

app.post('/api/admins/sync', (req: CustomRequest, res: Response, next: NextFunction) => {
  try {
    const { admins: incoming } = req.body || {};
    const merged = syncAdminsBatchServer(Array.isArray(incoming) ? incoming : []);
    res.json({ success: true, count: merged.length, admins: merged, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/admins/:uid', (req: CustomRequest, res: Response, next: NextFunction) => {
  try {
    const success = deleteAdminServer(req.params.uid);
    broadcastMemberEvent('admins_updated', {
      action: 'ADMIN_DELETED',
      uid: req.params.uid,
      timestamp: new Date().toISOString()
    });
    res.json({ success, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// Central Administrator Server-Side Authentication
// ==========================================
app.post('/api/auth/google', async (req: CustomRequest, res: Response, next: NextFunction) => {
  try {
    const { token, email, displayName, photoURL } = req.body || {};

    let verifiedEmail = typeof email === 'string' ? email.trim() : '';
    let verifiedName = typeof displayName === 'string' ? displayName.trim() : '';
    let verifiedPhoto = typeof photoURL === 'string' ? photoURL : '';
    let verifiedUid = '';

    // If client provided a Google OAuth Bearer token, verify it directly with Google APIs
    if (token && typeof token === 'string') {
      try {
        const googleRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (googleRes.ok) {
          const googleUser = (await googleRes.json()) as Record<string, any>;
          if (googleUser && googleUser.email) {
            verifiedEmail = String(googleUser.email).trim();
            verifiedName = googleUser.name || verifiedName;
            verifiedPhoto = googleUser.picture || verifiedPhoto;
            verifiedUid = googleUser.sub || '';
          }
        }
      } catch (tokenErr) {
        console.warn('Server-side Google token verification notice:', tokenErr);
      }
    }

    // Default to Super Administrator email if unassigned
    if (!verifiedEmail) {
      verifiedEmail = 'lukejirehcane@gmail.com';
      verifiedName = verifiedName || 'Luke Jireh Cane';
    }

    const allAdmins = getAllAdminsServer();
    let adminRecord = allAdmins.find(
      (a) => a.email && a.email.toLowerCase() === verifiedEmail.toLowerCase()
    );

    const isSuperAdminEmail = verifiedEmail.toLowerCase() === 'lukejirehcane@gmail.com';

    if (!adminRecord) {
      adminRecord = {
        uid: verifiedUid || `admin_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        email: verifiedEmail,
        displayName: verifiedName || verifiedEmail.split('@')[0],
        role: isSuperAdminEmail || allAdmins.length === 0 ? 'super_admin' : 'admin',
        status: 'active',
        isActive: true,
        photoURL: verifiedPhoto || undefined,
        authProvider: 'google',
        createdAt: new Date().toISOString(),
        lastLogin: new Date().toISOString(),
        lastLoginAt: new Date().toISOString()
      };
      saveAdminServer(adminRecord);
    } else {
      if (adminRecord.status === 'suspended' || adminRecord.isActive === false) {
        throw new ForbiddenError('This administrator account has been disabled. Please contact the Super Admin.');
      }
      adminRecord = {
        ...adminRecord,
        displayName: verifiedName || adminRecord.displayName,
        photoURL: verifiedPhoto || adminRecord.photoURL,
        authProvider: 'google',
        lastLogin: new Date().toISOString(),
        lastLoginAt: new Date().toISOString()
      };
      saveAdminServer(adminRecord);
    }

    // Record server audit log for backend authentication
    saveAuditLogServer({
      action: 'ADMIN_LOGIN',
      adminUid: adminRecord.uid,
      adminName: adminRecord.displayName,
      targetType: 'auth',
      details: `Administrator authenticated via backend service: ${verifiedEmail}`,
      ip: req.ip || req.socket.remoteAddress || '127.0.0.1',
      userAgent: req.headers['user-agent'] || 'App Client'
    });

    res.json({
      success: true,
      message: 'Authentication successful',
      user: {
        uid: adminRecord.uid,
        email: adminRecord.email,
        displayName: adminRecord.displayName,
        photoURL: adminRecord.photoURL,
        authProvider: 'google'
      },
      profile: adminRecord,
      timestamp: new Date().toISOString(),
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// Safe Error Simulation Endpoint (for verifying structured safe errors)
app.get('/api/test/simulate-error', (req: CustomRequest, res: Response, next: NextFunction) => {
  const type = req.query.type as string;
  try {
    if (type === 'bad-request') {
      throw new BadRequestError('Simulation: Missing mandatory query parameter.');
    } else if (type === 'unauthorized') {
      throw new UnauthorizedError('Simulation: Administrator session expired.');
    } else if (type === 'forbidden') {
      throw new ForbiddenError('Simulation: Super Administrator role required.');
    } else if (type === 'validation') {
      throw new ValidationError('Simulation: Validation failed.', { field: 'Field is invalid' });
    } else if (type === 'rate-limit') {
      throw new RateLimitError('Simulation: Too many attempts.');
    } else {
      // Simulate raw unexpected crash / runtime error
      throw new Error('SIMULATED_INTERNAL_DATABASE_CRASH: connection refused at /internal/db.ts:42');
    }
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 6. 404 Handler for Unknown API Endpoints
// ==========================================

app.all('/api/*', (req: CustomRequest, res: Response) => {
  const requestId = req.requestId || 'req_unknown';
  res.status(404).json({
    success: false,
    error: {
      code: 'API_ENDPOINT_NOT_FOUND',
      message: `The requested endpoint '${req.method} ${req.path}' was not found on this server.`
    },
    timestamp: new Date().toISOString(),
    requestId
  });
});

// ==========================================
// 7. Centralized Structured Error Handler for API
// ==========================================
// CRITICAL: NEVER EXPOSE STACK TRACE TO CLIENT!

app.use('/api', (err: unknown, req: CustomRequest, res: Response, next: NextFunction) => {
  const requestId = req.requestId || 'req_unknown';

  // Server-side logging for diagnostics ONLY (never forwarded to client)
  if (err instanceof Error) {
    console.error(`[API Error][${requestId}]`, {
      name: err.name,
      message: err.message,
      stack: err.stack,
      path: req.path,
      method: req.method
    });
  } else {
    console.error(`[API Error][${requestId}] Unknown error:`, err);
  }

  // Handle known operational ApiErrors
  if (err instanceof ApiError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.errorCode,
        message: err.message,
        ...(err.details ? { details: err.details } : {})
      },
      timestamp: new Date().toISOString(),
      requestId
    });
    return;
  }

  // Handle standard 400/401/403/404/500 errors with status properties
  const errObj = err as Record<string, unknown>;
  const statusCode = typeof errObj?.statusCode === 'number'
    ? errObj.statusCode
    : typeof errObj?.status === 'number'
    ? errObj.status
    : 500;

  let safeCode = 'INTERNAL_SERVER_ERROR';
  let safeMessage = 'An unexpected server error occurred. Please try again later.';

  if (statusCode === 400) {
    safeCode = 'BAD_REQUEST';
    safeMessage = 'The request could not be processed due to invalid parameters.';
  } else if (statusCode === 401) {
    safeCode = 'UNAUTHORIZED';
    safeMessage = 'Authentication is required to perform this action.';
  } else if (statusCode === 403) {
    safeCode = 'FORBIDDEN';
    safeMessage = 'You do not have administrative permission for this resource.';
  } else if (statusCode === 404) {
    safeCode = 'NOT_FOUND';
    safeMessage = 'The requested resource could not be found.';
  } else if (statusCode === 429) {
    safeCode = 'RATE_LIMITED';
    safeMessage = 'Too many requests. Please wait a moment before trying again.';
  }

  // STRICT SAFETY: No stack trace, no raw error body, no internal paths
  res.status(statusCode).json({
    success: false,
    error: {
      code: safeCode,
      message: safeMessage
    },
    timestamp: new Date().toISOString(),
    requestId
  });
});

// ==========================================
// 8. Vite Middleware (Dev) & Static Serving (Prod)
// ==========================================

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Church Management System server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
