import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { confirm, input, password, select } from '@inquirer/prompts';
import { provision, deploy, authenticate, renderRules, validProject } from './installation.js';
import { checkClone, update } from './update.js';

const [command, option] = process.argv.slice(2);
const file = '.myorbit/installation.json';
const firebase = resolve('node_modules/firebase-tools/lib/bin/firebase.js');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const ask = message => confirm({ message, default: false });
const choose = (message, choices) => select({ message, choices });

function node(args, options = {}) {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit', ...options });
  if (result.status !== 0) throw new Error('Command failed. Check the output above and retry.');
}

function save(state) {
  mkdirSync('.myorbit', { recursive: true, mode: 0o700 });
  writeFileSync(file + '.tmp', JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
  renameSync(file + '.tmp', file);
}

function readState() {
  if (!existsSync(file)) return {};
  const state = JSON.parse(readFileSync(file, 'utf8'));
  if (!validProject(state.projectId) ||
    (state.site && !/^[a-z0-9-]{1,63}$/.test(state.site)) ||
    (state.appId && !/^[\w:-]+$/.test(state.appId)) ||
    (state.deployed && !/^[a-f0-9]{40}$/.test(state.deployed))) {
    throw new Error('Invalid installation file. Restore a known good copy.');
  }
  return state;
}

function firebaseIO(cwd) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(FIREBASE_|GOOGLE_APPLICATION_CREDENTIALS|GCLOUD_PROJECT|GOOGLE_CLOUD_PROJECT|CLOUDSDK_|FIRESTORE_|VITE_)/i.test(key)));
  const config = JSON.parse(readFileSync('firebase.json', 'utf8'));
  const writeConfig = data => writeFileSync(join(cwd, 'firebase.json'), JSON.stringify(data));
  writeConfig({ auth: { providers: { emailPassword: true } } });

  function run(args, project) {
    const flags = project ? ['--project', project] : [];
    console.log('Firebase · ' + args[0] + (project ? ' · ' + project : ''));
    const result = spawnSync(process.execPath, [firebase, ...args, ...flags, '--non-interactive', '--json'], {
      cwd, env, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
    });
    let data;
    try { data = JSON.parse(result.stdout); } catch { /* Keep raw CLI diagnostics out of the terminal. */ }
    if (result.status !== 0 || data?.status !== 'success') {
      const consolePath = project ? 'project/' + project + '/' : '';
      const section = args[0].startsWith('firestore:') ? 'firestore' :
        args.includes('auth') ? 'authentication/providers' : args[0].startsWith('hosting:') ? 'hosting' : '';
      const hint = args[0] === 'projects:create' ? 'Choose a globally unique ID or select an existing project.' :
        'Check login, permissions and service setup, then retry.';
      const detail = typeof data?.error === 'string' ? data.error.split('\n')[0].slice(0, 250) : '';
      throw new Error([args[0] + ' failed.', detail, hint, 'https://console.firebase.google.com/' + consolePath + section].join(' '));
    }
    return data.result;
  }

  function build(settings, state) {
    const rules = renderRules(readFileSync('firestore.rules', 'utf8'), state.uid);
    writeFileSync(join(cwd, 'firestore.rules'), rules);
    writeConfig({
      firestore: { rules: 'firestore.rules' },
      hosting: { ...config.hosting, site: state.site, public: 'dist' },
    });
    node(['scripts/build.js', join(cwd, 'dist')], { env: settings });
  }

  async function owner(key) {
    const create = await choose('MyOrbit owner account', [
      { name: 'Create account', value: true }, { name: 'Sign in to my existing account', value: false },
    ]);
    const email = (await input({ message: 'Owner email', required: true })).trim();
    const secret = await password({ message: 'Owner password', mask: '*' });
    if (create && secret !== await password({ message: 'Repeat password', mask: '*' })) {
      throw new Error('Passwords differ. Run setup again.');
    }
    return authenticate(key, { email, password: secret, create });
  }

  return { login: () => node([firebase, 'login'], { cwd, env }), run, build, owner, save, confirm: ask, choose };
}

async function main() {
  if (option === '--help') {
    console.log('npm run setup   Create or select a dedicated Firebase project and deploy.\n' +
      'npm run update  Fetch community main and redeploy to the saved project.');
    return;
  }
  if (!process.stdin.isTTY) throw new Error('Run this command in an interactive terminal.');
  checkClone(git);
  const state = readState();
  if (command === 'update') {
    return update(state, {
      git, confirm: ask,
      fetch: () => {
        git('fetch', '--no-tags', 'origin', 'refs/heads/main');
        return git('rev-parse', 'FETCH_HEAD');
      },
      install: () => node([process.env.npm_execpath, 'ci']),
      restart: () => node(['scripts/cli.js', 'redeploy']),
    });
  }
  if (command !== 'setup' && command !== 'redeploy') throw new Error('Unknown command.');
  const cwd = mkdtempSync(join(tmpdir(), 'myorbit-'));
  try {
    const io = firebaseIO(cwd);
    io.login();
    if (command === 'setup') {
      let create = false;
      if (!state.projectId) {
        create = await choose('Use a dedicated Firebase project for MyOrbit', [
          { name: 'Create a new project', value: true },
          { name: 'Select an existing project', value: false },
        ]);
        if (create) {
          state.projectId = await input({
            message: 'New project ID', validate: id => validProject(id) || 'Use 6–30 lowercase letters, digits and hyphens. Start with a letter and end with a letter or digit.',
          });
        } else {
          const projects = await io.run(['projects:list']);
          if (!projects.length) throw new Error('No Firebase projects found. Create a project with npm run setup.');
          state.projectId = await choose('Project', projects.map(p => ({ name: p.projectId, value: p.projectId })));
        }
      }
      await provision(state, io, create);
      if (!await ask('Deploy rules and site to ' + state.projectId + ' at https://' + state.site + '.web.app?')) return;
    } else if (!state.deployed) throw new Error('Complete npm run setup first.');
    await deploy(state, io, git('rev-parse', 'HEAD'));
    console.log('MyOrbit is ready at https://' + state.site + '.web.app');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error.name === 'ExitPromptError' ? 'Canceled.' : error.message);
  process.exitCode = 1;
});
