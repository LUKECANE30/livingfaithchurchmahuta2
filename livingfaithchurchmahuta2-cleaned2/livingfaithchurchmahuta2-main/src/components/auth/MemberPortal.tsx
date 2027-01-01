import React, { useEffect, useState } from 'react';
import { sendEmailVerification } from 'firebase/auth';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';

type OwnRecord = Record<string, string>;

const FIELDS: [string, string][] = [
  ['memberId', 'Member ID'], ['fullName', 'Full name'], ['phoneNumber', 'Phone'],
  ['dateOfBirth', 'Date of birth'], ['gender', 'Gender'], ['email', 'Email'],
  ['address', 'Address'], ['department', 'Department'], ['unit', 'WSF unit'], ['maritalStatus', 'Marital status']
];

export const MemberPortal: React.FC = () => {
  const { user, logout } = useAuth();
  const [records, setRecords] = useState<OwnRecord[] | null>(null);
  const [message, setMessage] = useState('');
  const verified = Boolean(user?.emailVerified);

  useEffect(() => {
    if (!user || !verified) return;
    const load = async () => {
      try {
        const res = await fetch('/api/me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ firebaseIdToken: await user.getIdToken() })
        });
        if (res.ok) {
          const data = await res.json();
          if (data.records.length > 0) return setRecords(data.records);
        }
      } catch {
        // no server: read from the cloud database below
      }
      try {
        const snap = await getDocs(query(collection(db, 'members'), where('email', '==', (user.email || '').toLowerCase())));
        setRecords(snap.docs.map((d) => d.data() as OwnRecord & { isDeleted?: any }).filter((m) => !m.isDeleted));
      } catch {
        setMessage('Your record could not be loaded. Please try again later.');
      }
    };
    load();
  }, [user, verified]);

  const resend = async () => {
    if (!user) return;
    try {
      await sendEmailVerification(user);
      setMessage('Verification email sent.');
    } catch {
      setMessage('Please wait a few minutes before asking for another email.');
    }
  };

  const recheck = async () => {
    await user?.reload();
    await user?.getIdToken(true);
    window.location.reload();
  };

  const button = 'px-4 py-2 rounded-xl text-sm font-bold border border-slate-300 bg-white hover:bg-slate-50';

  return (
    <div className="min-h-screen bg-slate-50 p-4 flex justify-center">
      <div className="w-full max-w-lg space-y-4 pt-8">
        <h1 className="text-xl font-bold text-slate-900">Welcome{user?.displayName ? `, ${user.displayName}` : ''}</h1>

        {!verified && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-sm">
            <p>Open the link we sent to <strong>{user?.email}</strong> to verify your email.</p>
            <div className="flex gap-2 flex-wrap">
              <button className={button} onClick={recheck}>I have verified</button>
              <button className={button} onClick={resend}>Send again</button>
            </div>
          </div>
        )}

        {verified && records === null && !message && <p className="text-sm text-slate-500">Loading your record...</p>}

        {records?.length === 0 && (
          <p className="bg-white border border-slate-200 rounded-2xl p-5 text-sm">
            No member record uses {user?.email} yet. Ask a church admin to add this email to your record.
          </p>
        )}

        {records?.map((record) => (
          <dl key={record.memberId} className="bg-white border border-slate-200 rounded-2xl p-5 text-sm space-y-2">
            {FIELDS.filter(([key]) => record[key]).map(([key, label]) => (
              <div key={key} className="flex justify-between gap-4">
                <dt className="text-slate-500">{label}</dt>
                <dd className="font-medium text-right">{record[key]}</dd>
              </div>
            ))}
          </dl>
        ))}

        {message && <p className="text-sm text-slate-600">{message}</p>}
        <button className={button} onClick={logout}>Sign out</button>
      </div>
    </div>
  );
};
