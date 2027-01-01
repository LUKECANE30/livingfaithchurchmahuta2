import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { getAuthHeaders, getSessionToken } from '../lib/authSession';
import { ChurchSettings } from '../types';
import { addToSyncQueue, isEffectiveOnline, removeSyncItemsByDocId } from './offlineSyncService';

export const DEFAULT_DEPARTMENTS = [
  "Media / Technical Crew",
  "Choir (Winners Voice)",
  "General Assembly",
  "Surveillance / CCU",
  "Teens Church",
  "Ushering Unit",
  "Sanctuary Keeping",
  "Children Department",
  "Hospitality Unit",
  "Security & Traffic Unit",
  "Protocol Unit",
  "Matan Yabo / Medical",
  "Sanitation Unit",
  "Decoration Unit",
  "Evangelism & Follow-up",
  "Counselling / BSF",
  "Horticulture"
];

export const DEFAULT_WSF_UNITS = [
  "Goshen",
  "Jeremiah",
  "Paul",
  "Rehoboth",
  "Peniel",
  "El-Shaddai",
  "Honour",
  "Jerusalem",
  "Exceeding Grace",
  "Breakthrough",
  "Emmanuel",
  "Settlement",
  "Canaan",
  "Greater Glory",
  "No limits",
  "Citadel",
  "Open Door",
  "Glory",
  "Victory",
  "Mercy"
];

export const DEFAULT_CHURCH_SETTINGS: ChurchSettings = {
  churchName: "LIVING FAITH CHURCH MAHUTA, KADUNA",
  memberIdPrefix: "LFCM",
  logoUrl: "",
  address: "Living Faith Church (Winners' Chapel), Mahuta, Kaduna, Kaduna State, Nigeria",
  phoneNumber: "+234 803 000 0000",
  email: "admin@lfcmahuta.org",
  motto: "Home of Signs and Wonders",
  seniorPastor: "Resident Pastor",
  primaryColor: "#000000",
  secondaryColor: "#dc2626",
  nextSequenceNumber: 1,
  departments: DEFAULT_DEPARTMENTS,
  units: DEFAULT_WSF_UNITS
};

const SETTINGS_DOC_ID = 'global';
const LOCAL_SETTINGS_KEY = 'church_settings_cache';

const normalizeSettings = (data: Partial<ChurchSettings>): ChurchSettings => {
  let departments = data.departments;
  if (
    !departments ||
    departments.length === 0 ||
    departments.includes("choir") ||
    departments.includes("Choir / Worship Team") ||
    departments.includes("Men Fellowship (Mighty Men)") ||
    !departments.includes("Media / Technical Crew")
  ) {
    departments = DEFAULT_DEPARTMENTS;
  }
  let units = data.units;
  if (!units || units.length === 0 || units.includes("Main Sanctuary - Zone A") || units.includes("WSF Cell 1 (Winners Satellite Fellowship)")) {
    units = DEFAULT_WSF_UNITS;
  }
  let churchName = data.churchName;
  if (!churchName || churchName.includes("Graceland")) {
    churchName = "LIVING FAITH CHURCH MAHUTA, KADUNA";
  }
  let memberIdPrefix = data.memberIdPrefix;
  if (!memberIdPrefix || memberIdPrefix === "GGC") {
    memberIdPrefix = "LFCM";
  }
  return {
    ...DEFAULT_CHURCH_SETTINGS,
    ...data,
    churchName,
    memberIdPrefix,
    departments,
    units,
    primaryColor: "#000000",
    secondaryColor: "#dc2626"
  };
};

export const getChurchSettings = async (): Promise<ChurchSettings> => {
  let cachedSettings: ChurchSettings | null = null;
  const cached = localStorage.getItem(LOCAL_SETTINGS_KEY);
  if (cached) {
    try {
      cachedSettings = normalizeSettings(JSON.parse(cached));
    } catch {
      // ignore
    }
  }

  // 1. Fetch authoritative shared settings from Central Server API when authenticated
  if (getSessionToken() && isEffectiveOnline()) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      const res = await fetch('/api/settings', {
        headers: getAuthHeaders(),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.settings) {
          const merged = normalizeSettings(data.settings);
          localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(merged));
          return merged;
        }
      }
    } catch {
      // fallback to cache or Firestore
    }
  }

  if (cachedSettings) {
    return cachedSettings;
  }

  try {
    const docRef = doc(db, 'churchSettings', SETTINGS_DOC_ID);
    const snap = await Promise.race([
      getDoc(docRef),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500))
    ]);

    if (snap && snap.exists()) {
      const data = snap.data() as ChurchSettings;
      let departments = data.departments;
      if (
        !departments ||
        departments.length === 0 ||
        departments.includes("choir") ||
        departments.includes("Choir / Worship Team") ||
        departments.includes("Men Fellowship (Mighty Men)") ||
        !departments.includes("Media / Technical Crew")
      ) {
        departments = DEFAULT_DEPARTMENTS;
      }
      let units = data.units;
      if (!units || units.length === 0 || units.includes("Main Sanctuary - Zone A") || units.includes("WSF Cell 1 (Winners Satellite Fellowship)")) {
        units = DEFAULT_WSF_UNITS;
      }
      let churchName = data.churchName;
      if (!churchName || churchName.includes("Graceland")) {
        churchName = "LIVING FAITH CHURCH MAHUTA, KADUNA";
      }
      let memberIdPrefix = data.memberIdPrefix;
      if (!memberIdPrefix || memberIdPrefix === "GGC") {
        memberIdPrefix = "LFCM";
      }
      const merged: ChurchSettings = { 
        ...DEFAULT_CHURCH_SETTINGS, 
        ...data, 
        churchName, 
        memberIdPrefix, 
        departments,
        units,
        primaryColor: "#000000",
        secondaryColor: "#dc2626"
      };
      localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(merged));
      return merged;
    } else if (snap && !snap.exists()) {
      // Initialize with default asynchronously
      setDoc(docRef, DEFAULT_CHURCH_SETTINGS, { merge: true }).catch(() => {});
      localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(DEFAULT_CHURCH_SETTINGS));
      return DEFAULT_CHURCH_SETTINGS;
    }
  } catch (error) {
    console.warn("Could not fetch settings from Firestore, using local cache:", error);
  }

  return cachedSettings || DEFAULT_CHURCH_SETTINGS;
};

export const updateChurchSettings = async (settings: Partial<ChurchSettings>): Promise<ChurchSettings> => {
  const current = await getChurchSettings();
  const updated: ChurchSettings = {
    ...current,
    ...settings,
  };

  // 1. Save to central server API first when online & authenticated
  if (isEffectiveOnline() && getSessionToken()) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(updated),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (res.status === 403) {
        throw new Error('Only a Super Administrator can update church settings.');
      }
      if (res.ok) {
        const data = await res.json();
        const serverSettings = data?.settings ? normalizeSettings(data.settings) : updated;
        localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(serverSettings));
        removeSyncItemsByDocId(SETTINGS_DOC_ID, 'churchSettings');
        const docRef = doc(db, 'churchSettings', SETTINGS_DOC_ID);
        setDoc(docRef, serverSettings, { merge: true }).catch(() => {});
        return serverSettings;
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('Super Administrator')) {
        throw error;
      }
      console.warn("Central server settings update note:", error);
    }
  }

  // 2. Save to local device storage and queue for offline sync
  localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(updated));
  addToSyncQueue('UPDATE_SETTINGS', 'churchSettings', SETTINGS_DOC_ID, updated, 'Updated church configurations & parameters');

  // 3. If online, attempt direct Firestore write
  if (isEffectiveOnline()) {
    try {
      const docRef = doc(db, 'churchSettings', SETTINGS_DOC_ID);
      await setDoc(docRef, updated, { merge: true });
    } catch (error) {
      console.warn("Firestore settings update offline/deferred:", error);
    }
  }

  return updated;
};
