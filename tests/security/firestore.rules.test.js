import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, it } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';

const projectId = 'myorbit-rules-test';
let testEnvironment;
let configuredOwnerEmail;

beforeAll(async () => {
  const rules = await readFile(resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const ownerMatch = rules.match(/request\.auth\.token\.email\s*==\s*'([^']+)'/);
  if (!ownerMatch) {
    throw new Error('Could not find the owner email in firestore.rules.');
  }
  configuredOwnerEmail = ownerMatch[1];

  testEnvironment = await initializeTestEnvironment({
    projectId,
    firestore: { rules },
  });
});

afterAll(async () => {
  await testEnvironment?.cleanup();
});

describe('Firestore owner-only rules', () => {
  it('denies access to unauthenticated users', async () => {
    const firestore = testEnvironment.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(firestore, 'users/someone/preferences/main')));
  });

  it('allows the configured owner to access only their own documents', async () => {
    const ownerUid = 'owner-user';
    const firestore = testEnvironment.authenticatedContext(ownerUid, {
      email: configuredOwnerEmail,
      email_verified: true,
    }).firestore();
    await assertSucceeds(setDoc(doc(firestore, `users/${ownerUid}/settings/preferences`), {
      timezone: 'Asia/Kolkata',
      currency: 'INR',
    }));
    await assertFails(setDoc(doc(firestore, 'users/another-user/settings/preferences'), {
      timezone: 'Asia/Kolkata',
    }));
  });

  it('denies a different authenticated Firebase user even on their own path', async () => {
    const outsiderUid = 'another-authenticated-user';
    const firestore = testEnvironment.authenticatedContext(outsiderUid, {
      email: 'not-the-configured-owner@example.invalid',
      email_verified: true,
    }).firestore();
    await assertFails(setDoc(doc(firestore, `users/${outsiderUid}/expenses/private`), {
      amountPaise: 100,
    }));
    await assertFails(getDoc(doc(firestore, 'users/owner-user/expenses/private')));
  });

  it('allows the configured owner when the email is not verified', async () => {
    const firestore = testEnvironment.authenticatedContext('owner-user', {
      email: configuredOwnerEmail,
      email_verified: false,
    }).firestore();
    await assertSucceeds(setDoc(doc(firestore, 'users/owner-user/settings/preferences'), {
      timezone: 'Asia/Kolkata',
    }));
  });
});
