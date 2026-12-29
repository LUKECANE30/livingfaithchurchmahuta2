import { consumeRateLimit } from '../lib/rateLimiter';
import { sanitizeErrorMessage } from '../lib/errorSanitizer';
import firebaseConfigJson from '../../firebase-applet-config.json';

// Google Calendar & OAuth Integration Service for Living Faith Church Birthday Celebrants
// Supports syncing month/individual celebrants to Google Calendar with popup auth and reminder notifications

const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const TOKEN_STORAGE_KEY = 'church_gcal_access_token';
const TOKEN_EXPIRY_KEY = 'church_gcal_token_expires_at';

// Helper: Sleep utility for rate limiting delays
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Helper: Fetch with automatic retry and exponential backoff for 429 / 503 rate limit status
const fetchWithRateLimitRetry = async (
  url: string,
  options: RequestInit,
  maxRetries: number = 3
): Promise<Response> => {
  let attempt = 0;
  while (attempt < maxRetries) {
    attempt++;
    try {
      const response = await fetch(url, options);

      if (response.status === 429 || response.status === 503) {
        if (attempt < maxRetries) {
          const retryAfter = response.headers.get('Retry-After');
          const delayMs = retryAfter ? parseInt(retryAfter, 10) * 1000 : Math.pow(2, attempt) * 1000;
          console.warn(`[Google Calendar Rate Limit] Status ${response.status}. Retrying in ${delayMs}ms (Attempt ${attempt}/${maxRetries})...`);
          await sleep(delayMs);
          continue;
        }
      }
      return response;
    } catch (err) {
      if (attempt >= maxRetries) {
        throw err;
      }
      await sleep(1000 * attempt);
    }
  }
  return fetch(url, options);
};

export interface CalendarEventPayload {
  summary: string;
  description: string;
  date: string; // YYYY-MM-DD
  memberId: string;
  phoneNumber?: string;
  email?: string;
  department?: string;
  unit?: string;
  superAdminEmails?: string[];
}

export interface SyncResult {
  successCount: number;
  failedCount: number;
  existingCount: number;
  createdEvents: Array<{ memberName: string; eventId: string; htmlLink?: string }>;
  errors: string[];
}

export interface GCalAuthState {
  isConnected: boolean;
  accessToken: string | null;
  userEmail?: string | null;
}

// Global reference for Google token client
declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: {
              access_token?: string;
              error?: string;
              expires_in?: number;
            }) => void;
            error_callback?: (err: unknown) => void;
          }) => {
            requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
          };
          hasGrantedAllScopes: (token: { access_token: string }, ...scopes: string[]) => boolean;
        };
      };
    };
  }
}

// Check local cached valid token
export const getCachedCalendarToken = (): string | null => {
  try {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    const expiresAt = localStorage.getItem(TOKEN_EXPIRY_KEY);
    if (!token || !expiresAt) return null;
    
    // Check if expired (with 2 min buffer)
    if (Date.now() > parseInt(expiresAt, 10) - 120000) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      localStorage.removeItem(TOKEN_EXPIRY_KEY);
      return null;
    }
    return token;
  } catch {
    return null;
  }
};

export const setCachedCalendarToken = (token: string, expiresInSeconds: number = 3599) => {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    localStorage.setItem(TOKEN_EXPIRY_KEY, (Date.now() + expiresInSeconds * 1000).toString());
  } catch (err) {
    console.warn('Failed to cache gcal token:', err);
  }
};

export const clearCalendarToken = () => {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(TOKEN_EXPIRY_KEY);
  } catch (err) {
    console.warn('Failed to clear gcal token:', err);
  }
};

// Wait for Google Identity Services script to be loaded
export const ensureGsiScriptLoaded = async (): Promise<boolean> => {
  if (window.google?.accounts?.oauth2) return true;

  return new Promise((resolve) => {
    // Check if script element already exists
    let script = document.getElementById('google-identity-services') as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = 'google-identity-services';
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    const checkInterval = setInterval(() => {
      if (window.google?.accounts?.oauth2) {
        clearInterval(checkInterval);
        resolve(true);
      }
    }, 100);

    // Timeout after 10s
    setTimeout(() => {
      clearInterval(checkInterval);
      resolve(!!window.google?.accounts?.oauth2);
    }, 10000);
  });
};

// Request OAuth Token from user using GIS Popup
export const requestCalendarAccess = async (clientId?: string): Promise<string> => {
  await ensureGsiScriptLoaded();

  if (!window.google?.accounts?.oauth2) {
    throw new Error('Google Identity Services library could not be loaded. Please check your internet connection.');
  }

  // Client ID resolution: environment variable takes priority over bundled applet config
  const bundledConfig = firebaseConfigJson as { projectId?: string; oAuthClientId?: string };
  const metaEnv = (import.meta as unknown as { env?: Record<string, string> }).env || {};
  const envProjectId = (metaEnv.VITE_FIREBASE_PROJECT_ID || '').trim();
  const isOverridingProject = Boolean(
    envProjectId &&
    envProjectId !== bundledConfig.projectId
  );
  const configClientId = isOverridingProject ? '' : (bundledConfig.oAuthClientId || '');
  const metaEnvClientId = (metaEnv.VITE_GOOGLE_CLIENT_ID || '').trim();
  const resolvedClientId =
    clientId ||
    metaEnvClientId ||
    (window as unknown as { __GOOGLE_CLIENT_ID__?: string }).__GOOGLE_CLIENT_ID__ ||
    configClientId ||
    '';

  if (!resolvedClientId) {
    throw new Error('Google OAuth Client ID is not configured. Please ensure Google Workspace integration is enabled.');
  }

  return new Promise((resolve, reject) => {
    try {
      const client = window.google!.accounts!.oauth2!.initTokenClient({
        client_id: resolvedClientId,
        scope: CALENDAR_SCOPE,
        callback: (response) => {
          if (response.error) {
            reject(new Error(`Google authorization error: ${response.error}`));
            return;
          }
          if (response.access_token) {
            setCachedCalendarToken(response.access_token, response.expires_in || 3600);
            resolve(response.access_token);
          } else {
            reject(new Error('No access token returned from Google.'));
          }
        },
        error_callback: (err) => {
          let errorMsg = 'Google OAuth sign-in popup was closed or blocked.';
          if (typeof err === 'object' && err !== null) {
            const errObj = err as Record<string, unknown>;
            if (errObj.type === 'popup_closed') {
              errorMsg = 'Google sign-in popup was closed before completing authorization.';
            } else if (errObj.type === 'popup_blocked') {
              errorMsg = 'Popups are blocked by your browser. Please allow popups for this site or download the iCal (.ics) file.';
            } else if (errObj.message) {
              errorMsg = String(errObj.message);
            }
          } else if (typeof err === 'string') {
            errorMsg = err;
          }
          reject(new Error(errorMsg));
        }
      });

      client.requestAccessToken({ prompt: '' });
    } catch (err) {
      reject(err);
    }
  });
};

// Fetch user profile email using token to verify connection
export const fetchGoogleUserProfile = async (token: string): Promise<{ email?: string; name?: string } | null> => {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
};

// Search for existing birthday events in calendar for a given month/year to prevent duplicates
export const fetchMonthBirthdayEvents = async (
  token: string,
  year: number,
  monthIndex: number // 0-11
): Promise<Array<{ id: string; summary: string; description?: string; start: { date?: string; dateTime?: string } }>> => {
  // Start of month
  const startDate = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0));
  // End of month + 1 day
  const endDate = new Date(Date.UTC(year, monthIndex + 1, 2, 0, 0, 0));

  const timeMin = startDate.toISOString();
  const timeMax = endDate.toISOString();

  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  url.searchParams.set('timeMin', timeMin);
  url.searchParams.set('timeMax', timeMax);
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('maxResults', '250');
  url.searchParams.set('q', 'Birthday');

  const res = await fetchWithRateLimitRetry(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    }
  });

  if (!res.ok) {
    if (res.status === 401) {
      clearCalendarToken();
      throw new Error('Google Calendar authorization expired. Please reconnect your account.');
    }
    const errBody = await res.text().catch(() => '');
    console.warn('Google Calendar fetch error:', errBody);
    throw new Error('Failed to retrieve events from Google Calendar. Please check your connection.');
  }

  const data = await res.json();
  return data.items || [];
};

// Calculate the event start date in current or target year
export const calculateCelebrationDate = (
  birthDateString: string,
  targetYear: number
): { eventDate: string; age: number } => {
  // parse YYYY-MM-DD
  const parts = birthDateString.split('-');
  const bYear = parseInt(parts[0], 10);
  const bMonth = parts[1] || '01';
  const bDay = parts[2] || '01';

  const age = isNaN(bYear) ? 0 : targetYear - bYear;
  const eventDate = `${targetYear}-${bMonth.padStart(2, '0')}-${bDay.padStart(2, '0')}`;

  return { eventDate, age };
};

// Create a single birthday event with 1-day before and morning-of reminders in Google Calendar
export const createBirthdayCalendarEvent = async (
  token: string,
  member: {
    fullName: string;
    memberId: string;
    phoneNumber?: string;
    email?: string;
    dateOfBirth: string;
    department?: string;
    unit?: string;
    notes?: string;
  },
  churchName: string = 'Living Faith Church Mahuta, Kaduna',
  targetYear: number = new Date().getFullYear(),
  superAdminEmails?: string[]
): Promise<{ id: string; htmlLink?: string }> => {
  const { eventDate, age } = calculateCelebrationDate(member.dateOfBirth, targetYear);

  // Next day for full-day event exclusivity
  const startD = new Date(`${eventDate}T00:00:00Z`);
  const endD = new Date(startD);
  endD.setUTCDate(endD.getUTCDate() + 1);
  const nextDayDate = endD.toISOString().split('T')[0];

  const phoneDisplay = member.phoneNumber ? member.phoneNumber.trim() : 'No Phone';
  const summary = `🎂 Birthday: ${member.fullName} (${phoneDisplay}) - Living Faith Church`;
  
  const cleanPhoneDigits = member.phoneNumber ? member.phoneNumber.replace(/\D/g, '') : '';
  const waUrl = cleanPhoneDigits ? `https://wa.me/${cleanPhoneDigits.startsWith('0') ? '234' + cleanPhoneDigits.slice(1) : cleanPhoneDigits}` : '';

  const descriptionLines = [
    `🎉 LIVING FAITH CHURCH MAHUTA - CHURCH BIRTHDAY REMINDER`,
    `======================================================`,
    `👤 MEMBER NAME: ${member.fullName}`,
    `📞 PHONE NUMBER: ${member.phoneNumber || 'Not Provided'}`,
    waUrl ? `💬 WHATSAPP BLESSING LINK: ${waUrl}` : '',
    member.email ? `📧 EMAIL: ${member.email}` : '',
    `🆔 MEMBER ID: ${member.memberId}`,
    member.department ? `🏛️ MINISTRY / DEPARTMENT: ${member.department}` : '',
    member.unit ? `📍 WSF CELL / SERVICE UNIT: ${member.unit}` : '',
    age > 0 ? `🎂 CELEBRATION MILESTONE: Turning ${age} Years Old on ${eventDate}` : `🎂 BIRTHDAY: ${eventDate}`,
    `\n⛪ CHURCH: ${churchName}`,
    `\n📋 PASTORAL ACTION INSTRUCTIONS:`,
    `• Call celebrant on phone (${member.phoneNumber || 'N/A'}) to offer pastoral prayers & fellowship.`,
    waUrl ? `• Click WhatsApp link to send personalized prophetic scriptures & goodwill messages.` : '',
    `• Congratulate in department / unit fellowship announcements.`,
    `\n---\nCreated automatically via Church Membership Management Portal.`
  ].filter(Boolean).join('\n');

  // Filter valid attendee emails (excluding invalid formats)
  const validAttendees = (superAdminEmails || [])
    .filter((e) => e && e.includes('@') && e.includes('.'))
    .map((email) => ({ email: email.trim().toLowerCase() }));

  const eventPayload: Record<string, unknown> = {
    summary,
    description: descriptionLines,
    start: {
      date: eventDate, // All-day event
      timeZone: 'Africa/Lagos'
    },
    end: {
      date: nextDayDate,
      timeZone: 'Africa/Lagos'
    },
    // Recurrence rule: repeats every year
    recurrence: ['RRULE:FREQ=YEARLY'],
    // Color 11 is Flamingo / Red, fitting Living Faith Church branding
    colorId: '11',
    reminders: {
      useDefault: false,
      overrides: [
        // 1 day before at 9:00 AM (1440 minutes)
        { method: 'popup', minutes: 1440 },
        // Morning of birthday at 7:00 AM (60 minutes before start of day or pop-up)
        { method: 'popup', minutes: 60 },
        { method: 'email', minutes: 1440 }
      ]
    },
    extendedProperties: {
      shared: {
        churchApp: 'lfc_mahuta_members',
        memberId: member.memberId,
        type: 'church_birthday'
      }
    }
  };

  if (validAttendees.length > 0) {
    eventPayload.attendees = validAttendees;
  }

  const endpointUrl = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  if (validAttendees.length > 0) {
    endpointUrl.searchParams.set('sendUpdates', 'all');
  }

  const response = await fetchWithRateLimitRetry(endpointUrl.toString(), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(eventPayload)
  });

  if (!response.ok) {
    if (response.status === 401) {
      clearCalendarToken();
      throw new Error('Google authorization expired. Please reconnect your account.');
    }
    const errText = await response.text().catch(() => '');
    console.warn(`Failed to create calendar event for ${member.fullName}:`, errText);
    throw new Error(`Failed to create calendar event for ${member.fullName}. Please check connection.`);
  }

  const created = await response.json();
  return { id: created.id, htmlLink: created.htmlLink };
};

// Generate Direct Google Calendar One-Click Web Template URL (No OAuth required)
export const generateGoogleCalendarWebUrl = (
  member: {
    fullName: string;
    memberId: string;
    phoneNumber?: string;
    email?: string;
    dateOfBirth: string;
    department?: string;
    unit?: string;
  },
  churchName: string = 'Living Faith Church Mahuta, Kaduna',
  targetYear: number = new Date().getFullYear(),
  superAdminEmails?: string[]
): string => {
  const { eventDate, age } = calculateCelebrationDate(member.dateOfBirth, targetYear);
  const startCompact = eventDate.replace(/-/g, '');
  
  // End date next day
  const startD = new Date(`${eventDate}T00:00:00Z`);
  const endD = new Date(startD);
  endD.setUTCDate(endD.getUTCDate() + 1);
  const endCompact = endD.toISOString().split('T')[0].replace(/-/g, '');

  const phoneDisplay = member.phoneNumber ? member.phoneNumber.trim() : 'No Phone';
  const summary = `🎂 Birthday: ${member.fullName} (${phoneDisplay}) - Living Faith Church`;
  
  const cleanPhoneDigits = member.phoneNumber ? member.phoneNumber.replace(/\D/g, '') : '';
  const waUrl = cleanPhoneDigits ? `https://wa.me/${cleanPhoneDigits.startsWith('0') ? '234' + cleanPhoneDigits.slice(1) : cleanPhoneDigits}` : '';

  const details = [
    `🎉 LIVING FAITH CHURCH MAHUTA - BIRTHDAY REMINDER`,
    `Celebrant: ${member.fullName}`,
    `Phone: ${member.phoneNumber || 'N/A'}`,
    waUrl ? `WhatsApp Direct: ${waUrl}` : '',
    member.email ? `Email: ${member.email}` : '',
    `Member ID: ${member.memberId}`,
    member.department ? `Department / Unit: ${member.department} (${member.unit || 'Goshen'})` : '',
    age > 0 ? `Milestone: Turning ${age} years old on ${eventDate}` : '',
    `\nChurch: ${churchName}`,
    `Action: Call, send pastoral WhatsApp blessing or SMS!`
  ].filter(Boolean).join('\n');

  const url = new URL('https://calendar.google.com/calendar/render');
  url.searchParams.set('action', 'TEMPLATE');
  url.searchParams.set('text', summary);
  url.searchParams.set('dates', `${startCompact}/${endCompact}`);
  url.searchParams.set('details', details);
  url.searchParams.set('recur', 'RRULE:FREQ=YEARLY');
  if (superAdminEmails && superAdminEmails.length > 0) {
    url.searchParams.set('add', superAdminEmails.join(','));
  }

  return url.toString();
};

// Batch Sync all members having birthdays in a specific month or all year
export const syncMonthBirthdaysToCalendar = async (
  token: string,
  celebrants: Array<{
    id: string;
    memberId: string;
    fullName: string;
    phoneNumber: string;
    email?: string;
    dateOfBirth: string;
    department?: string;
    unit?: string;
    notes?: string;
  }>,
  churchName: string = 'Living Faith Church Mahuta, Kaduna',
  targetYear: number = new Date().getFullYear(),
  monthIndex?: number,
  superAdminEmails?: string[],
  onProgress?: (current: number, total: number, memberName: string) => void
): Promise<SyncResult> => {
  const result: SyncResult = {
    successCount: 0,
    failedCount: 0,
    existingCount: 0,
    createdEvents: [],
    errors: []
  };

  if (!celebrants || celebrants.length === 0) {
    return result;
  }

  // Consume rate limit token for calendar batch sync
  const rateLimitCheck = consumeRateLimit('CALENDAR_SYNC_BATCH');
  if (!rateLimitCheck.allowed) {
    throw new Error(rateLimitCheck.message || 'Too many Google Calendar sync requests. Please wait a moment.');
  }

  // Fetch existing events if monthIndex is provided to avoid duplicate event creation
  let existingEvents: Array<{ id: string; summary: string; description?: string }> = [];
  if (typeof monthIndex === 'number' && monthIndex >= 0 && monthIndex < 12) {
    try {
      existingEvents = await fetchMonthBirthdayEvents(token, targetYear, monthIndex);
    } catch (err) {
      console.warn('Could not check existing calendar events, proceeding with creation:', err);
    }
  }

  for (let i = 0; i < celebrants.length; i++) {
    const celebrant = celebrants[i];
    if (onProgress) {
      onProgress(i + 1, celebrants.length, celebrant.fullName);
    }

    try {
      if (!celebrant.dateOfBirth) {
        continue;
      }

      // Check if already created for this member
      if (existingEvents.length > 0) {
        const isAlreadySynced = existingEvents.some(
          (ev) =>
            (ev.summary && ev.summary.toLowerCase().includes(celebrant.fullName.toLowerCase())) ||
            (ev.description && ev.description.includes(celebrant.memberId))
        );

        if (isAlreadySynced) {
          result.existingCount++;
          continue;
        }
      }

      const created = await createBirthdayCalendarEvent(
        token,
        celebrant,
        churchName,
        targetYear,
        superAdminEmails
      );
      result.successCount++;
      result.createdEvents.push({
        memberName: celebrant.fullName,
        eventId: created.id,
        htmlLink: created.htmlLink
      });

      // Pacing throttle: 120ms between events to avoid hitting Google 429 burst rate limits
      if (i < celebrants.length - 1) {
        await sleep(120);
      }
    } catch (err) {
      result.failedCount++;
      const safeMsg = sanitizeErrorMessage(err, 'Failed to schedule calendar reminder');
      result.errors.push(`${celebrant.fullName}: ${safeMsg}`);
    }
  }

  return result;
};
