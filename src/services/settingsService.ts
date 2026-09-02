import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { ChurchSettings } from '../types';

export const DEFAULT_DEPARTMENTS = [
  "choir",
  "decoration",
  "security/traffic",
  "surveillnce",
  "ccu",
  "hospitality",
  "Gilead",
  "counselling/BSF",
  "horticulture",
  "children",
  "teens",
  "matan yabo",
  "tech",
  "sanctuary keepers",
  "evangelism",
  "ushering",
  "protocol"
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

export const getChurchSettings = async (): Promise<ChurchSettings> => {
  try {
    const docRef = doc(db, 'churchSettings', SETTINGS_DOC_ID);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as ChurchSettings;
      let departments = data.departments;
      if (!departments || departments.length === 0 || departments.includes("Choir / Worship Team") || departments.includes("Men Fellowship (Mighty Men)")) {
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
    } else {
      // Initialize with default
      await setDoc(docRef, DEFAULT_CHURCH_SETTINGS, { merge: true });
      localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(DEFAULT_CHURCH_SETTINGS));
      return DEFAULT_CHURCH_SETTINGS;
    }
  } catch (error) {
    console.warn("Could not fetch settings from Firestore, checking local cache:", error);
    const cached = localStorage.getItem(LOCAL_SETTINGS_KEY);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (!parsed.departments || parsed.departments.includes("Choir / Worship Team") || parsed.departments.includes("Men Fellowship (Mighty Men)")) {
          parsed.departments = DEFAULT_DEPARTMENTS;
        }
        if (!parsed.units || parsed.units.includes("Main Sanctuary - Zone A") || parsed.units.includes("WSF Cell 1 (Winners Satellite Fellowship)")) {
          parsed.units = DEFAULT_WSF_UNITS;
        }
        if (!parsed.churchName || parsed.churchName.includes("Graceland")) {
          parsed.churchName = "LIVING FAITH CHURCH MAHUTA, KADUNA";
        }
        if (!parsed.memberIdPrefix || parsed.memberIdPrefix === "GGC") {
          parsed.memberIdPrefix = "LFCM";
        }
        parsed.primaryColor = "#000000";
        parsed.secondaryColor = "#dc2626";
        return parsed;
      } catch {
        // ignore
      }
    }
    return DEFAULT_CHURCH_SETTINGS;
  }
};

export const updateChurchSettings = async (settings: Partial<ChurchSettings>): Promise<ChurchSettings> => {
  const current = await getChurchSettings();
  const updated: ChurchSettings = {
    ...current,
    ...settings,
  };

  try {
    const docRef = doc(db, 'churchSettings', SETTINGS_DOC_ID);
    await setDoc(docRef, updated, { merge: true });
  } catch (error) {
    console.warn("Firestore settings update offline/error, updating local cache:", error);
  }

  localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(updated));
  return updated;
};
