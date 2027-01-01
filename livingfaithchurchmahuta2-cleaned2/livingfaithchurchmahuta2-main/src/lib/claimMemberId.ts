import { doc, runTransaction } from 'firebase/firestore';
import { db } from './firebase';
import type { Member } from '../types';

// Saves a new member without ever overwriting another one: if the ID is already
// taken by someone else, the next free number is used.
export const claimMemberId = (member: Member): Promise<Member> =>
  runTransaction(db, async (tx) => {
    const match = member.memberId.match(/^(.*?)(\d+)$/);
    let id = member.memberId;
    for (let step = 1; step <= 200; step++) {
      const ref = doc(db, 'members', id);
      const snap = await tx.get(ref);
      const same = snap.exists() && snap.data().fullName === member.fullName && snap.data().phoneNumber === member.phoneNumber;
      if (!snap.exists() || same) {
        const claimed = { ...member, id, memberId: id };
        if (!same) tx.set(ref, claimed);
        return claimed;
      }
      if (!match) break;
      id = match[1] + String(Number(match[2]) + step).padStart(match[2].length, '0');
    }
    throw new Error('No free member ID found');
  });
