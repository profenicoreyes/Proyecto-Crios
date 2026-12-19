'use strict';

// Teacher sign-in: own named Firebase app, Google provider, state changes and ID tokens.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repo = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const context = { window: {}, console, Promise, Object, Array, String, Number, Boolean, Error, JSON, setTimeout };
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(repo, 'js/auth/teacher-auth.js'), 'utf8'), context);
const api = context.window.CRIOS_TEACHER_AUTH;

let total = 0;
let failed = 0;
function ok(value, message) { total += 1; if (!value) { failed += 1; console.error('FAIL ' + message); } }

function fakeFirebase(options) {
  const opts = options || {};
  const apps = {};
  const calls = { initialized: [], providers: [], popups: 0, signOuts: 0 };
  function Provider() { calls.providers.push(this); this.params = null; }
  Provider.prototype.setCustomParameters = function(params) { this.params = params; };
  const firebase = {
    calls,
    app(name) { if (!apps[name]) throw new Error('no app'); return apps[name]; },
    initializeApp(config, name) {
      calls.initialized.push({ config, name });
      let listener = null;
      const auth = {
        currentUser: opts.user || null,
        onAuthStateChanged(fn) { listener = fn; fn(auth.currentUser); },
        signInWithPopup(provider) {
          calls.popups += 1;
          if (opts.popupFails) return Promise.reject(new Error('popup closed'));
          auth.currentUser = { uid: 'teacher-1', email: 'docente@example.edu', displayName: 'Docente Uno', getIdToken: (force) => Promise.resolve('token-' + (force ? 'fresh' : 'cached')) };
          listener(auth.currentUser);
          return Promise.resolve({ user: auth.currentUser });
        },
        signOut() { calls.signOuts += 1; auth.currentUser = null; listener(null); return Promise.resolve(); }
      };
      apps[name] = { auth: () => auth };
      return apps[name];
    },
    auth: { GoogleAuthProvider: Provider }
  };
  firebase.auth = Object.assign(function() {}, { GoogleAuthProvider: Provider });
  return firebase;
}

const config = { apiKey: 'k', authDomain: 'd', projectId: 'p', appId: 'a', databaseURL: 'x' };

(async function() {
  // Missing configuration: unavailable, never throws.
  const noConfig = api.createTeacherAuth({ firebaseConfig: { apiKey: 'k' } });
  await noConfig.connect();
  ok(noConfig.getState().status === 'UNAVAILABLE' && noConfig.getState().error === 'CONFIG_MISSING', 'incomplete config reports unavailable');

  // SDK failure: unavailable, and connect can be retried.
  let loads = 0;
  const failing = api.createTeacherAuth({ firebaseConfig: config, loadFirebase: () => { loads += 1; return Promise.reject(new Error('offline')); } });
  await failing.connect();
  ok(failing.getState().status === 'UNAVAILABLE' && failing.getState().error === 'SDK_UNAVAILABLE', 'SDK failure reports unavailable');
  await failing.connect();
  ok(loads === 2, 'a failed SDK load can be retried');

  // Normal flow.
  const firebase = fakeFirebase();
  const auth = api.createTeacherAuth({ firebaseConfig: config, firebase });
  const seen = [];
  auth.onChange((state) => seen.push(state.status));
  await auth.connect();
  ok(firebase.calls.initialized.length === 1 && firebase.calls.initialized[0].name === 'crios-teacher-auth', 'uses its own named app, apart from realtime');
  ok(auth.getState().status === 'SIGNED_OUT', 'starts signed out');
  ok((await auth.getIdToken()) === null, 'no token while signed out');
  const teacher = await auth.signIn();
  ok(teacher && teacher.uid === 'teacher-1' && teacher.name === 'Docente Uno', 'sign-in returns the teacher');
  ok(firebase.calls.providers.length === 1 && firebase.calls.providers[0].params.prompt === 'select_account', 'Google provider lets the teacher choose the account');
  ok(auth.getState().status === 'SIGNED_IN' && auth.getState().teacher.email === 'docente@example.edu', 'state is signed in');
  ok(Object.isFrozen(auth.getState().teacher), 'teacher is frozen');
  ok((await auth.getIdToken()) === 'token-cached' && (await auth.getIdToken(true)) === 'token-fresh', 'ID token available, refresh on demand');
  await auth.signOut();
  ok(auth.getState().status === 'SIGNED_OUT' && firebase.calls.signOuts === 1, 'sign-out returns to signed out');
  ok(JSON.stringify(seen) === JSON.stringify(['LOADING', 'SIGNED_OUT', 'SIGNED_IN', 'SIGNED_OUT']), 'listeners see every change ' + JSON.stringify(seen));
  await auth.connect();
  ok(firebase.calls.initialized.length === 1, 'connect is idempotent');

  // Existing session is restored.
  const restored = api.createTeacherAuth({ firebaseConfig: config, firebase: fakeFirebase({ user: { uid: 'teacher-2', email: 'b@example.edu', displayName: '' } }) });
  await restored.connect();
  ok(restored.getState().status === 'SIGNED_IN' && restored.getState().teacher.uid === 'teacher-2', 'previous session is restored');

  // Popup closed: error surfaces, state stays signed out.
  const closed = api.createTeacherAuth({ firebaseConfig: config, firebase: fakeFirebase({ popupFails: true }) });
  let rejected = false;
  try { await closed.signIn(); } catch (error) { rejected = true; }
  ok(rejected && closed.getState().status === 'SIGNED_OUT', 'closed popup rejects and keeps signed out');

  // Sign-in errors are explained in Spanish.
  ok(/no está activado/.test(api.signInErrorMessage({ code: 'auth/operation-not-allowed' })), 'disabled provider is explained');
  ok(/Dominios autorizados/.test(api.signInErrorMessage({ code: 'auth/unauthorized-domain' })), 'unauthorized domain is explained');
  ok(/auth\/other/.test(api.signInErrorMessage({ code: 'auth/other' })), 'unknown code is shown');

  console.log((failed ? 'FAIL' : 'PASS') + ' teacher-auth ' + (total - failed) + '/' + total);
  process.exit(failed ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(1); });
