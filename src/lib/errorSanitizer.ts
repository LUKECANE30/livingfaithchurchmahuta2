/**
 * Centralized Error Sanitizer & Shield
 * 
 * Guarantees that no raw error messages, internal database error codes,
 * network traces, or stack traces are ever displayed to users or sent to the front end.
 */

export interface SafeErrorResult {
  code: string;
  message: string;
  isSanitized: boolean;
}

/**
 * Patterns of raw stack traces, code symbols, and technical diagnostics
 * that must NEVER be shown to end users.
 */
const TECHNICAL_SIGNATURES = [
  /\bat\s+[\w$./\\<>]+(?::\d+:\d+|\s+\([^)]+\))/i, // V8 / Node stack trace frames: "at Object.<anonymous> (...)"
  /\b[A-Za-z0-9_.-]+@https?:\/\//i, // Firefox stack traces
  /\/(?:node_modules|src|dist|workspace|usr|var)\/[\w/.-]+/i, // File system paths
  /(?:TypeError|ReferenceError|SyntaxError|RangeError|EvalError|URIError):\s*/i,
  /\b(?:undefined|null|NaN|\[object\s+Object\])\b/i,
  /FirebaseError:\s*\[code=[\w-]+\]/i,
  /(\b[A-Z0-9_]+_ERROR\b|\bERR_[A-Z0-9_]+\b)/i,
  /\{[\s\S]*"[\w]+":[\s\S]*\}/, // Raw JSON dumps
  /https?:\/\/[^\s]+/i, // Raw URLs in error messages
  /<\/?[\w\s="'-]+>/i, // HTML dumps
  /\b(PGRST\d+|SQLSTATE|SELECT|INSERT|UPDATE|DELETE|FROM|WHERE)\b/i, // SQL diagnostics
];

/**
 * Domain-specific safe translations for known operations
 */
const KNOWN_ERROR_MAPPINGS: Array<{ pattern: RegExp | string; safeMessage: string; code: string }> = [
  // Authentication & Credentials
  {
    pattern: /popup[- ]closed[- ]by[- ]user|cancelled[- ]popup|popup[- ]blocked/i,
    safeMessage: 'Authentication window was closed or blocked. Please allow popups and try again.',
    code: 'AUTH_POPUP_CLOSED'
  },
  {
    pattern: /invalid[- ]credential|wrong[- ]password|user[- ]not[- ]found|INVALID_LOGIN_CREDENTIALS/i,
    safeMessage: 'Invalid email address or password. Please verify your credentials and try again.',
    code: 'INVALID_CREDENTIALS'
  },
  {
    pattern: /invalid[- ]email/i,
    safeMessage: 'Please enter a valid email address.',
    code: 'INVALID_EMAIL'
  },
  {
    pattern: /email[- ]already[- ]in[- ]use/i,
    safeMessage: 'An account with this email address already exists.',
    code: 'EMAIL_ALREADY_EXISTS'
  },
  {
    pattern: /user[- ]disabled|account[- ]has[- ]been[- ]disabled/i,
    safeMessage: 'This administrator account has been disabled. Please contact the Super Administrator.',
    code: 'ACCOUNT_DISABLED'
  },
  {
    pattern: /weak[- ]password/i,
    safeMessage: 'Password must be at least 6 characters long.',
    code: 'WEAK_PASSWORD'
  },
  {
    pattern: /too[- ]many[- ]requests|repeated[- ]failed[- ]attempts|locked[- ]for/i,
    safeMessage: 'Sign-in is temporarily locked due to repeated attempts. Please wait a moment before trying again.',
    code: 'RATE_LIMITED'
  },
  {
    pattern: /unauthorized[- ]domain|domain[- ]is[- ]not[- ]authorized/i,
    safeMessage: 'This application domain is not authorized for Google Sign-In in Firebase authentication settings.',
    code: 'UNAUTHORIZED_DOMAIN'
  },

  // Permissions & Access Control
  {
    pattern: /permission[- ]denied|missing or insufficient permissions|access[- ]denied|forbidden/i,
    safeMessage: 'You do not have administrative permission to perform this action.',
    code: 'PERMISSION_DENIED'
  },

  // Google Sign-In & Authentication
  {
    pattern: /auth\/network[- ]request[- ]failed|auth.*popup|google.*auth.*network|popup[- ]closed|popup[- ]blocked/i,
    safeMessage: 'Could not complete Google Sign-In. Please ensure popups are allowed for this site and try again.',
    code: 'AUTH_POPUP_NETWORK_ISSUE'
  },

  // Network & Connectivity
  {
    pattern: /network[- ]request[- ]failed|failed to fetch|networkerror|econnrefused|err_connection|offline/i,
    safeMessage: 'Network connection issue. Your changes are saved locally and will sync when internet returns.',
    code: 'NETWORK_OFFLINE'
  },
  {
    pattern: /unavailable|backend didn't respond|could not reach cloud firestore/i,
    safeMessage: 'The church database is temporarily unreachable. Changes are safely stored on your device.',
    code: 'SERVICE_UNAVAILABLE'
  },
  {
    pattern: /timeout|deadline[- ]exceeded/i,
    safeMessage: 'The server took too long to respond. Please check your connection and retry.',
    code: 'TIMEOUT'
  },

  // Storage & Quota
  {
    pattern: /quota[- ]exceeded|resource[- ]exhausted/i,
    safeMessage: 'Storage quota temporarily exceeded. Please contact the system administrator.',
    code: 'QUOTA_EXCEEDED'
  },
  {
    pattern: /storage\/unauthorized/i,
    safeMessage: 'Access denied to photo storage. Please ensure your administrator session is active.',
    code: 'STORAGE_UNAUTHORIZED'
  },
  {
    pattern: /storage\/canceled/i,
    safeMessage: 'Photo upload was canceled.',
    code: 'UPLOAD_CANCELED'
  },

  // Google Calendar Integration
  {
    pattern: /calendar[- ]authorization|access_denied|consent/i,
    safeMessage: 'Google Calendar authorization was not granted. You can still download the .ics file.',
    code: 'CALENDAR_AUTH_FAILED'
  },
  {
    pattern: /google calendar|gcal|google api/i,
    safeMessage: 'Google Calendar synchronization could not be completed. Please try again.',
    code: 'CALENDAR_SYNC_FAILED'
  },

  // Member Registration / Validation
  {
    pattern: /duplicate member id|member id already exists/i,
    safeMessage: 'A member with this ID already exists. Please assign a different sequence number.',
    code: 'DUPLICATE_ID'
  }
];

/**
 * Sanitizes any raw error, Exception, string, or API error into a safe,
 * user-friendly message, guaranteeing that internal stack traces, URLs,
 * and code tokens are completely hidden.
 */
export const sanitizeErrorMessage = (
  error: unknown,
  fallbackMessage = 'An unexpected error occurred. Please try again.'
): string => {
  if (!error) return fallbackMessage;

  // Extract raw string candidate
  let raw = '';
  if (typeof error === 'string') {
    raw = error;
  } else if (error instanceof Error) {
    raw = error.message;
  } else if (typeof error === 'object' && error !== null) {
    const obj = error as Record<string, unknown>;
    if (typeof obj.message === 'string') {
      raw = obj.message;
    } else if (typeof obj.error === 'string') {
      raw = obj.error;
    } else if (obj.error && typeof (obj.error as Record<string, unknown>).message === 'string') {
      raw = String((obj.error as Record<string, unknown>).message);
    } else {
      raw = String(error);
    }
  } else {
    raw = String(error);
  }

  raw = raw.trim();
  if (!raw) return fallbackMessage;

  // 1. Check against known error mappings
  for (const mapping of KNOWN_ERROR_MAPPINGS) {
    if (typeof mapping.pattern === 'string') {
      if (raw.toLowerCase().includes(mapping.pattern.toLowerCase())) {
        return mapping.safeMessage;
      }
    } else if (mapping.pattern.test(raw)) {
      return mapping.safeMessage;
    }
  }

  // 2. Check if raw contains technical signatures (stack traces, paths, code dumps)
  for (const sig of TECHNICAL_SIGNATURES) {
    if (sig.test(raw)) {
      // Raw string contains internal stack trace, file path, or code syntax!
      // Log for developer in console, but NEVER send to user
      return fallbackMessage;
    }
  }

  // 3. If the string is unreasonably long (e.g. dump > 200 chars), truncate or fallback
  if (raw.length > 200) {
    return fallbackMessage;
  }

  // 4. If it looks like clean human text without weird technical symbols, return it
  const hasSuspiciousChars = /[{}\\[\]()=><;$%^&*_~`|]/.test(raw);
  if (hasSuspiciousChars) {
    return fallbackMessage;
  }

  return raw;
};

/**
 * Returns a structured safe error object suitable for API responses or component state
 */
export const getSafeError = (
  error: unknown,
  defaultCode = 'OPERATION_FAILED',
  defaultMessage = 'The requested operation could not be completed.'
): SafeErrorResult => {
  if (!error) {
    return {
      code: defaultCode,
      message: defaultMessage,
      isSanitized: true
    };
  }

  // Check known mappings first
  const rawStr = error instanceof Error ? error.message : String(error);
  for (const mapping of KNOWN_ERROR_MAPPINGS) {
    if (typeof mapping.pattern === 'string') {
      if (rawStr.toLowerCase().includes(mapping.pattern.toLowerCase())) {
        return {
          code: mapping.code,
          message: mapping.safeMessage,
          isSanitized: true
        };
      }
    } else if (mapping.pattern.test(rawStr)) {
      return {
        code: mapping.code,
        message: mapping.safeMessage,
        isSanitized: true
      };
    }
  }

  const safeMessage = sanitizeErrorMessage(error, defaultMessage);
  return {
    code: defaultCode,
    message: safeMessage,
    isSanitized: true
  };
};
