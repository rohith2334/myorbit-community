import {
  browserLocalPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  auth,
  firebaseConfigError,
  owner,
} from '../lib/firebase';

export async function signInWithEmail(email, password) {
  if (!auth) {
    throw new Error(firebaseConfigError || 'Firebase Authentication is unavailable.');
  }
  if (owner.error) {
    throw new Error(owner.error);
  }
  if (owner.email && email.trim().toLowerCase() !== owner.email) {
    throw new Error('That email address is not authorized to use myorbit.');
  }

  await setPersistence(auth, browserLocalPersistence);
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);

  if (!owner.matches(credential.user)) {
    await signOut(auth);
    throw new Error('That email address is not authorized to use myorbit.');
  }

  return credential;
}

export async function signOutUser() {
  if (!auth) {
    throw new Error(firebaseConfigError || 'Firebase Authentication is unavailable.');
  }
  await signOut(auth);
}
