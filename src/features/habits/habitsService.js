import { deleteRecord, updateRecord, createRecord } from '../../services/firestoreService';
import { db } from '../../lib/firebase';
import { deleteDoc, doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { toDateKey } from '../shared/dateUtils';

export async function saveHabit(uid, habitId, values) {
  if (habitId) {
    const reference = doc(db, 'users', uid, 'habits', habitId);
    const snapshot = await getDoc(reference);
    if (!snapshot.exists()) throw new Error('This habit no longer exists.');
    const existing = snapshot.data();
    const currentSchedule = {
      scheduleType: existing.scheduleType || 'daily',
      weekdays: existing.weekdays || [],
    };
    const scheduleChanged =
      currentSchedule.scheduleType !== values.scheduleType ||
      JSON.stringify([...currentSchedule.weekdays].sort()) !== JSON.stringify([...values.weekdays].sort());
    const history = existing.scheduleHistory?.length
      ? [...existing.scheduleHistory]
      : [{
          effectiveFrom: existing.startDate || values.startDate,
          ...currentSchedule,
        }];
    if (scheduleChanged) {
      const effectiveFrom = toDateKey(new Date());
      const nextVersion = { effectiveFrom, scheduleType: values.scheduleType, weekdays: values.weekdays };
      const existingVersionIndex = history.findIndex((entry) => entry.effectiveFrom === effectiveFrom);
      if (existingVersionIndex >= 0) history[existingVersionIndex] = nextVersion;
      else history.push(nextVersion);
    }
    await updateRecord(uid, 'habits', habitId, {
      ...values,
      startDate: existing.startDate || values.startDate,
      scheduleHistory: history,
    });
    return habitId;
  }
  return createRecord(uid, 'habits', {
    ...values,
    scheduleHistory: [{
      effectiveFrom: values.startDate,
      scheduleType: values.scheduleType,
      weekdays: values.weekdays,
    }],
    order: Date.now(),
    archivedAt: null,
  });
}

export async function deleteHabit(uid, habitId) {
  await deleteRecord(uid, 'habits', habitId);
}

export async function setHabitStatus(uid, habitId, status) {
  await updateRecord(uid, 'habits', habitId, {
    status,
    archivedAt: status === 'archived' ? serverTimestamp() : null,
  });
}

export async function reorderHabit(uid, habit, direction, habits) {
  const ordered = [...habits].sort((a, b) => (a.order || 0) - (b.order || 0));
  const index = ordered.findIndex((item) => item.id === habit.id);
  const nextIndex = index + direction;
  if (index < 0 || nextIndex < 0 || nextIndex >= ordered.length) return;
  const neighbor = ordered[nextIndex];
  await Promise.all([
    updateRecord(uid, 'habits', habit.id, { order: neighbor.order || nextIndex }),
    updateRecord(uid, 'habits', neighbor.id, { order: habit.order || index }),
  ]);
}

export async function setCompletion(uid, habitId, date, status) {
  const completionId = `${date}_${habitId}`;
  const reference = doc(db, 'users', uid, 'completions', completionId);
  if (status) {
    await setDoc(
      reference,
      {
        habitId,
        date,
        status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } else {
    await deleteDoc(reference);
  }
}

export function getCompletionId(habitId, date = new Date()) {
  return `${toDateKey(date)}_${habitId}`;
}
