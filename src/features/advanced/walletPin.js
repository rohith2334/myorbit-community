import { doc, runTransaction } from 'firebase/firestore';
import { db } from '../../lib/firebase';

function requirePin(pin) {
  if (!/^\d{4}$/.test(pin)) throw new Error('Use exactly four digits.');
  if (!crypto.subtle) throw new Error('Wallet PIN requires a secure connection.');
}

async function derive(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', salt: new Uint8Array(salt), iterations: 600000, hash: 'SHA-256',
  }, key, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}

export async function createPin(pin) {
  requirePin(pin);
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await derive(pin, salt) };
}

export async function matchesPin(record, pin) {
  requirePin(pin);
  return await derive(pin, record.salt) === record.hash;
}

// Display privacy for a signed-in owner. Only a verifier is stored, outside exports.
export async function applyWalletPin(uid, mode, pin, expectedHash) {
  const reference = doc(db, 'users', uid, 'walletSettings', 'privacy');
  const setup = mode === 'setup' ? await createPin(pin) : null;
  const error = await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(reference);
    const record = snapshot.data();
    if (setup && !snapshot.exists()) {
      transaction.set(reference, setup);
      return;
    }
    if (setup || !record?.hash || record.hash !== expectedHash) return 'Wallet settings changed. Please try again.';
    if (record.retryAfter > Date.now()) return 'Too many attempts. Try again in a minute.';
    if (!await matchesPin(record, pin)) {
      const attempts = (record.attempts || 0) + 1;
      const wait = attempts >= 5;
      transaction.update(reference, { attempts: wait ? 0 : attempts, retryAfter: wait ? Date.now() + 60000 : 0 });
      return wait ? 'Too many attempts. Try again in a minute.' : 'Incorrect wallet PIN.';
    }
    if (mode === 'disable') transaction.delete(reference);
    else if (record.attempts || record.retryAfter) transaction.update(reference, { attempts: 0, retryAfter: 0 });
  });
  if (error) throw new Error(error);
}
