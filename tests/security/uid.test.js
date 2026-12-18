import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { it } from 'vitest';
import { renderRules } from '../../scripts/installation.js';

it('limits a self-hosted database to the one owner UID and its own subtree', async () => {
  const rules = renderRules(readFileSync('firestore.rules', 'utf8'), 'owner-uid');
  const env = await initializeTestEnvironment({ projectId: 'myorbit-rules-test', firestore: { rules } });
  try {
    const user = (uid) => env.authenticatedContext(uid, { email: 'same@example.org' }).firestore();
    const owner = user('owner-uid');
    const other = user('other');
    const path = 'users/owner-uid/settings/preferences';
    await assertSucceeds(setDoc(doc(owner, path), { test: true }));
    await assertSucceeds(getDoc(doc(owner, path)));
    await assertFails(getDoc(doc(other, path)));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), path)));
    for (const client of [owner, other]) {
      await assertFails(setDoc(doc(client, 'users/other/settings/preferences'), { test: true }));
    }
  } finally {
    await env.cleanup();
  }
});
