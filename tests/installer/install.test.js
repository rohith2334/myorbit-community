import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSettings, renderRules, provision, deploy, authenticate } from '../../scripts/installation.js';

const projectId = 'example-project';
const appId = '1:123:web:aaa';
const site = 'example-site';
const uid = 'test-owner';
const config = { projectId, appId, apiKey: 'example', messagingSenderId: '123', authDomain: 'example.invalid' };
const installed = { projectId, appId, site, uid };
const template = readFileSync('firestore.rules', 'utf8');

test('owner template rejects duplicate markers and untrusted UIDs', () => {
  assert.throws(() => renderRules(template + template, uid));
  for (const id of [undefined, '', "x' || true", 'u/id']) assert.throws(() => renderRules(template, id));
  assert.match(renderRules(template, uid), /request.auth.uid == 'test-owner'/);
});

test('build uses only the selected project and does not require Storage', () => {
  const env = buildSettings(config, installed, { VITE_FIREBASE_OWNER_EMAIL: 'old', VITE_OTHER: 'ignored', PATH: 'bin' });
  assert.equal(env.VITE_FIREBASE_PROJECT_ID, projectId);
  assert.equal(env.VITE_FIREBASE_OWNER_UID, uid);
  assert.equal(env.VITE_FIREBASE_OWNER_EMAIL, undefined);
  assert.equal(env.VITE_OTHER, undefined);
  assert.equal(env.PATH, 'bin');
  assert.throws(() => buildSettings({ ...config, projectId: 'wrong' }, installed));
  assert.throws(() => buildSettings({ ...config, appId: 'wrong' }, installed));
});

test('credentials go only to Google and errors never echo credentials', async () => {
  const auth = { email: 'me@example.org', password: 'test-value', create: true };
  const out = await authenticate(config.apiKey, auth, async (url, request) => {
    assert.equal(new URL(url).hostname, 'identitytoolkit.googleapis.com');
    assert.match(url, /accounts:signUp/);
    assert.equal(JSON.parse(request.body).password, auth.password);
    return Response.json({ localId: uid, refreshToken: 'sensitive' });
  });
  assert.equal(out, uid);
  await assert.rejects(authenticate(config.apiKey, auth, async () =>
    Response.json({ error: { message: auth.password } }, { status: 400 })), (e) => !e.message.includes(auth.password));
});

function fixture(existing = false) {
  const resources = { project: existing, site: existing, app: existing, db: existing };
  const events = [];
  const io = {
    save(state) { events.push(structuredClone(state)); },
    confirm: async () => true, choose: async (_prompt, choices) => choices[0].value,
    owner: async () => uid, build: async () => events.push('build'),
    run: async (args, target) => {
      const [cmd] = args;
      events.push(args.join(' '));
      if (cmd === 'projects:create') { resources.project = true; return; }
      if (cmd === 'projects:list') return resources.project ? [{ projectId }] : [];
      assert.equal(target, projectId);
      switch (cmd) {
        case 'apps:list': return resources.app ? [{ appId }] : [];
        case 'apps:create': resources.app = true; return { appId };
        case 'hosting:sites:list': return { sites: resources.site ? [{ name: 'projects/123/sites/' + site, type: 'DEFAULT_SITE' }] : [] };
        case 'hosting:sites:create': resources.site = true; return;
        case 'apps:sdkconfig': return { sdkConfig: config };
        case 'firestore:databases:list': return resources.db ? [{ name: 'projects/123/databases/(default)', type: 'FIRESTORE_NATIVE' }] : [];
        case 'firestore:locations': return [{ locationId: 'asia-south1' }];
        case 'firestore:databases:create': resources.db = true; return;
        case 'deploy':
          if (args.includes('hosting') && resources.fail) throw new Error('offline');
          return;
        default: assert.fail(cmd);
      }
    },
  };
  return { io, events, resources };
}

test('provisions missing services once and retries after a partial deploy', async () => {
  const { io, events, resources } = fixture();
  const state = { projectId };
  await provision(state, io, true);
  assert.equal(state.uid, uid);
  assert.equal(state.site, site);
  assert.ok(events.includes('firestore:databases:create (default) --location asia-south1'));
  resources.fail = true;
  await assert.rejects(deploy(state, io, 'abc'), /Hosting/);
  assert.equal(state.deployed, undefined);
  resources.fail = false;
  await provision(state, io, false);
  await deploy(state, io, 'abc');
  assert.equal(state.deployed, 'abc');
  assert.equal(events.filter(e => typeof e === 'string' && e.startsWith('apps:create')).length, 1);
  assert.ok(events.indexOf('build') < events.indexOf('deploy --only firestore:rules'));
});
test('canceling an existing project leaves all services untouched', async () => {
  const { io, events } = fixture(true);
  io.confirm = async () => false;
  await assert.rejects(provision({ projectId }, io, false), /ancel/);
  assert.equal(events.includes('hosting:sites:list'), false);
  assert.equal(events.some(e => typeof e === 'string' && /create|deploy/.test(e)), false);
});
test('reuse existing resources and reject changed site before deployment', async () => {
  const { io, events } = fixture(true);
  const state = { projectId };
  await provision(state, io, false);
  assert.equal(events.some(e => typeof e === 'string' && /create|locations/.test(e)), false);
  await assert.rejects(deploy({ ...state, site: 'different' }, io, 'abc'), /site/i);
  assert.equal(events.includes('build'), false);
});

test('the production bundle ignores local Vite project overrides', async t => {
  const { mkdtempSync, readdirSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const { execFileSync } = await import('node:child_process');
  const dir = mkdtempSync(join(tmpdir(), 'orbit-build-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = buildSettings(config, installed, { ...process.env, VITE_FIREBASE_OWNER_EMAIL: 'stale@example.org' });
  execFileSync(process.execPath, ['scripts/build.js', dir], { env, stdio: 'pipe' });
  const js = readdirSync(join(dir, 'assets')).filter(f => f.endsWith('.js'))
    .map(f => readFileSync(join(dir, 'assets', f), 'utf8')).join('');
  assert.ok(js.includes(projectId) && js.includes(uid));
  assert.ok(!js.includes('stale@example.org'));
  assert.ok(!js.includes('VITE_FIREBASE_OWNER_EMAIL='));
});

test('partial Cloud project creation gives a safe way to resume without adopting a taken ID', async () => {
  const { io, events } = fixture();
  io.run = async () => { throw new Error('Firebase setup failed'); };
  await assert.rejects(provision({ projectId }, io, true), /projects:addfirebase example-project/);
  assert.deepEqual(events, []);
});
