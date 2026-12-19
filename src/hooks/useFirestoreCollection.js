import { useEffect, useState } from 'react';
import { useAuth } from './useAuth';
import { watchCollection } from '../services/firestoreService';

export function useFirestoreCollection(collectionName, sortField = 'createdAt', dateRange = {}) {
  const { user } = useAuth();
  const { dateField, startDate, endDate, requireServer } = dateRange;
  const [state, setState] = useState({
    uid: null,
    records: [],
    loading: true,
    error: '',
  });

  useEffect(() => {
    if (!user?.uid) {
      return undefined;
    }

    return watchCollection(
      user.uid,
      collectionName,
      (nextRecords, fromCache) => {
        setState({
          uid: user.uid,
          records: nextRecords,
          fromCache,
          loading: false,
          error: '',
        });
      },
      (watchError) => {
        setState((current) => ({
          uid: user.uid,
          records: current.uid === user.uid ? current.records : [],
          loading: false,
          error: `Could not load ${collectionName}: ${watchError.message}`,
        }));
      },
      sortField,
      { dateField, startDate, endDate, requireServer },
    );
  }, [collectionName, sortField, dateField, startDate, endDate, requireServer, user?.uid]);

  function setRecords(update) {
    setState((current) => {
      if (current.uid !== user?.uid) return current;
      return {
        ...current,
        records: typeof update === 'function' ? update(current.records) : update,
      };
    });
  }

  const isCurrentUserState = state.uid === user?.uid && Boolean(user?.uid);
  return {
    fromCache: isCurrentUserState && state.fromCache,
    records: isCurrentUserState ? state.records : [],
    setRecords,
    loading: user?.uid ? !isCurrentUserState || state.loading : false,
    error: isCurrentUserState ? state.error : '',
  };
}
