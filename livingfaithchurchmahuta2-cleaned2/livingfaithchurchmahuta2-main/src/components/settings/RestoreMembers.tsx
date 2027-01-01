import React, { useState } from 'react';
import { doc, getDocFromServer, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { KNOWN_REMOVED_DUPLICATE_IDS, sanitizeMember } from '../../services/memberService';

// Adds members from a backup file (data/church_members_db.json) that the database lacks.
// Existing records are never changed.
export const RestoreMembers: React.FC = () => {
  const [result, setResult] = useState('');

  const restore = async (file: File) => {
    let added = 0, present = 0, failed = 0;
    try {
      const rows = JSON.parse(await file.text());
      if (!Array.isArray(rows)) throw new Error('not a list');
      for (const row of rows) {
        const member = sanitizeMember(row);
        if (member.isDeleted || KNOWN_REMOVED_DUPLICATE_IDS.includes(member.memberId)) continue;
        setResult(`Checking ${member.memberId}...`);
        try {
          const ref = doc(db, 'members', member.memberId);
          if ((await getDocFromServer(ref)).exists()) {
            present++;
          } else {
            await setDoc(ref, { ...member, email: (member.email || '').toLowerCase() });
            added++;
          }
        } catch {
          failed++;
        }
      }
      setResult(`Added ${added}. Already in the database: ${present}. Failed: ${failed}.`);
    } catch {
      setResult('That file is not a member backup.');
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2 text-sm">
      <h3 className="font-bold text-slate-900">Restore members from a backup file</h3>
      <p className="text-slate-500">Choose church_members_db.json. Only missing members are added.</p>
      <input type="file" accept=".json,application/json" onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} />
      {result && <p>{result}</p>}
    </div>
  );
};
