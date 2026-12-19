import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';

function assertDatabase() {
  if (!db) {
    throw new Error('Firestore is not configured. Check your Firebase environment settings.');
  }
}

export function watchCollection(uid, collectionName, onData, onError, sortField = 'createdAt', dateRange = {}) {
  assertDatabase();
  const baseCollection = collection(db, 'users', uid, collectionName);
  const constraints = [];
  if (dateRange.dateField && dateRange.startDate) {
    constraints.push(where(dateRange.dateField, '>=', dateRange.startDate));
  }
  if (dateRange.dateField && dateRange.endDate) {
    constraints.push(where(dateRange.dateField, '<=', dateRange.endDate));
  }
  if (sortField) constraints.push(orderBy(sortField, 'desc'));
  const collectionQuery = constraints.length ? query(baseCollection, ...constraints) : baseCollection;
  return onSnapshot(
    collectionQuery,
    { includeMetadataChanges: Boolean(dateRange.requireServer) },
    (snapshot) => {
      if (dateRange.requireServer && snapshot.metadata.hasPendingWrites) return;
      onData(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })), snapshot.metadata.fromCache);
    },
    onError,
  );
}

export function watchDocument(uid, collectionName, id, onData, onError) {
  assertDatabase();
  return onSnapshot(
    doc(db, 'users', uid, collectionName, id),
    (snapshot) => onData(snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null),
    onError,
  );
}

export async function createRecord(uid, collectionName, values) {
  assertDatabase();
  const reference = await addDoc(collection(db, 'users', uid, collectionName), {
    ...values,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return reference.id;
}

export async function createRecordWithId(uid, collectionName, id, values) {
  assertDatabase();
  await setDoc(doc(db, 'users', uid, collectionName, id), {
    ...values,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function updateRecord(uid, collectionName, id, values) {
  assertDatabase();
  await updateDoc(doc(db, 'users', uid, collectionName, id), {
    ...values,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteRecord(uid, collectionName, id) {
  assertDatabase();
  await deleteDoc(doc(db, 'users', uid, collectionName, id));
}

export async function setRecord(uid, collectionName, id, values) {
  assertDatabase();
  await setDoc(
    doc(db, 'users', uid, collectionName, id),
    { ...values, updatedAt: serverTimestamp() },
    { merge: true },
  );
}
