import { useEffect, useState } from 'react';
import { useAuth } from './useAuth';
import { watchCollection } from '../services/firestoreService';

export function useFirestoreCollections(collectionNames) {
  const { user } = useAuth();
  const [state, setState] = useState({ uid: '', records: {}, errors: {}, ready: {}, loading: true });
  const key = collectionNames.join('|');

  useEffect(() => {
    if (!user?.uid) return undefined;
    const names = key ? key.split('|') : [];
    const unsubscribes = names.map((name) => watchCollection(
      user.uid,
      name,
      (records) => setState((current) => {
        const ready = current.uid === user.uid ? current.ready : {};
        return {
          ...current,
          uid: user.uid,
          records: { ...(current.uid === user.uid ? current.records : {}), [name]: records },
          errors: { ...(current.uid === user.uid ? current.errors : {}), [name]: '' },
          ready: { ...ready, [name]: true },
          loading: names.some((item) => !ready[item] && item !== name),
        };
      }),
      (error) => setState((current) => {
        const ready = current.uid === user.uid ? current.ready : {};
        return {
          ...current,
          uid: user.uid,
          records: current.uid === user.uid ? current.records : {},
          errors: { ...(current.uid === user.uid ? current.errors : {}), [name]: `Could not load ${name}: ${error.message}` },
          ready: { ...ready, [name]: true },
          loading: names.some((item) => !ready[item] && item !== name),
        };
      }),
    ));
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [key, user?.uid]);

  const current = state.uid === user?.uid;
  return {
    records: current ? state.records : {},
    errors: current ? state.errors : {},
    loading: user?.uid ? !current || state.loading : false,
  };
}
