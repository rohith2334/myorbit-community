// The same checked-in rules template serves the private CI and local installations.
export function renderRules(template, uid) {
  const marker = "request.auth.token.email == 'REPLACE_WITH_OWNER_EMAIL'";
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid) ||
      template.split(marker).length !== 2 || !template.includes('request.auth.uid == uid')) {
    throw new Error('Invalid owner UID or unexpected Firestore template.');
  }
  return template.replace(marker, "request.auth.uid == '" + uid + "'");
}

export function buildSettings(sdk, state, env = process.env) {
  if (!sdk || sdk.projectId !== state.projectId || sdk.appId !== state.appId) {
    throw new Error('The Firebase app does not match the saved project and app ID.');
  }
  const settings = {
    VITE_FIREBASE_PROJECT_ID: sdk.projectId,
    VITE_FIREBASE_APP_ID: sdk.appId,
    VITE_FIREBASE_AUTH_DOMAIN: sdk.authDomain,
    VITE_FIREBASE_MESSAGING_SENDER_ID: sdk.messagingSenderId,
    VITE_FIREBASE_API_KEY: sdk.apiKey,
    VITE_FIREBASE_OWNER_UID: state.uid,
  };
  if (Object.values(settings).some(v => typeof v !== 'string' || !v.trim())) {
    throw new Error('Incomplete Firebase configuration.');
  }
  if (sdk.storageBucket) settings.VITE_FIREBASE_STORAGE_BUCKET = sdk.storageBucket;
  const clean = Object.entries(env).filter(([key]) => !key.toUpperCase().startsWith('VITE_'));
  return { ...Object.fromEntries(clean), ...settings, NODE_ENV: 'production' };
}

export async function authenticate(key, { email, password, create }, request = fetch) {
  const operation = create ? 'signUp' : 'signInWithPassword';
  const url = 'https://identitytoolkit.googleapis.com/v1/accounts:' + operation + '?key=' + encodeURIComponent(key);
  const response = await request(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const result = await response.json();
  if (response.ok && result.localId) return result.localId;
  const hints = {
    EMAIL_EXISTS: 'Account exists. Choose Sign in next time.',
    WEAK_PASSWORD: 'Choose a stronger password.',
    INVALID_LOGIN_CREDENTIALS: 'Check the owner email and password.',
    OPERATION_NOT_ALLOWED: 'Enable Email/Password in Firebase Authentication.',
    TOO_MANY_ATTEMPTS_TRY_LATER: 'Too many attempts. Try again later.',
  };
  throw new Error(hints[result.error?.message?.split(' ')[0]] || 'Firebase could not authenticate the owner. Check the sign-in settings and credentials.');
}

export function validProject(id) {
  return typeof id === 'string' && /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(id);
}

async function defaultSite(io, project) {
  const { sites } = await io.run(['hosting:sites:list'], project);
  const site = sites.find(s => s.type === 'DEFAULT_SITE');
  if (!site && sites.length) throw new Error('Cannot identify the default Hosting site.');
  return site?.name.split('/').pop();
}

async function database(io, project) {
  const list = await io.run(['firestore:databases:list'], project);
  const db = list.find(d => d.name.endsWith('/databases/(default)'));
  if (db && db.type !== 'FIRESTORE_NATIVE') throw new Error('The default database must use Firestore Native mode.');
  return db;
}

async function configuration(io, state) {
  const { sdkConfig } = await io.run(['apps:sdkconfig', 'WEB', state.appId], state.projectId);
  if (sdkConfig?.appId !== state.appId || sdkConfig?.projectId !== state.projectId || !sdkConfig?.apiKey) {
    throw new Error('Web app does not belong to the selected project.');
  }
  return sdkConfig;
}

async function confirm(io, message) {
  if (!await io.confirm(message)) throw new Error('Canceled. You can resume with npm run setup.');
}

export async function provision(state, io, create) {
  const id = state.projectId;
  if (!validProject(id)) throw new Error('Invalid project ID.');
  if (create) {
    await confirm(io, 'Create ' + id + ' with a web app, Hosting, email sign-in and Firestore?');
    try {
      await io.run(['projects:create', id, '--display-name', 'MyOrbit']);
    } catch (error) {
      throw new Error(error.message + '\nCheck https://console.cloud.google.com/home/dashboard?project=' + id +
        '\nOnly if this attempt created that Cloud project and Firebase activation failed, review any terms at ' +
        'https://console.firebase.google.com/ and run npx firebase projects:addfirebase ' + id +
        '. Then run npm run setup and choose the existing project. For a taken ID, use a different name.');
    }
    io.save(state);
  } else {
    const projects = await io.run(['projects:list']);
    if (!projects.some(project => project.projectId === id)) throw new Error('Project unavailable to this account.');
    // Even listing Hosting sites can enable the API in a fresh project.
    await confirm(io, 'Use ' + id + ' only for MyOrbit and allow Firebase to enable its Hosting API?');
  }
  let site = await defaultSite(io, id);
  if (state.site && site !== state.site) throw new Error('The saved Hosting site has changed.');
  if (!create) {
    await confirm(io, 'Allow email sign-in and replacement of (default) Firestore rules and Hosting at ' +
      (site || id) + '.web.app. Cancel for a shared project.');
  }
  if (!site) {
    await io.run(['hosting:sites:create', id], id);
    site = await defaultSite(io, id);
    if (!site) throw new Error('Create a default site in Firebase Hosting, then retry.');
  }
  state.site = site;
  io.save(state);
  const apps = await io.run(['apps:list', 'WEB'], id);
  if (state.appId && !apps.some(app => app.appId === state.appId)) throw new Error('Saved web app missing.');
  if (!state.appId) {
    if (!apps.length) state.appId = (await io.run(['apps:create', 'WEB', 'MyOrbit'], id)).appId;
    else if (apps.length === 1) state.appId = apps[0].appId;
    else state.appId = await io.choose('Web app', apps.map(app => ({
      name: (app.displayName || 'Web') + ' (' + app.appId + ')', value: app.appId,
    })));
    io.save(state);
  }
  const sdk = await configuration(io, state);
  if (!await database(io, id)) {
    const regions = await io.run(['firestore:locations'], id);
    const location = await io.choose('Choose the permanent Firestore location', regions.map(region => ({
      name: region.locationId + (region.displayName ? ' — ' + region.displayName : ''), value: region.locationId,
    })));
    await confirm(io, 'Create (default) Firestore in ' + location + ' for ' + id + '?');
    await io.run(['firestore:databases:create', '(default)', '--location', location], id);
  }
  if (!state.uid) {
    await io.run(['deploy', '--only', 'auth'], id);
    state.uid = await io.owner(sdk.apiKey);
    io.save(state);
  }
}

export async function deploy(state, io, revision) {
  const { projectId, site, uid, appId } = state;
  if (!validProject(projectId) || !uid || !appId || !site) throw new Error('Incomplete setup. Run npm run setup.');
  if (site !== await defaultSite(io, projectId)) throw new Error('Saved site differs from default Hosting site.');
  if (!await database(io, projectId)) throw new Error('Default Firestore database missing.');
  const sdk = await configuration(io, state);
  await io.build(buildSettings(sdk, state), state);
  await io.run(['deploy', '--only', 'firestore:rules'], projectId);
  try {
    await io.run(['deploy', '--only', 'hosting'], projectId);
  } catch (error) {
    throw new Error('Firestore rules deployed. Hosting failed. Rerun the command to retry. ' + error.message);
  }
  state.deployed = revision;
  io.save(state);
}
