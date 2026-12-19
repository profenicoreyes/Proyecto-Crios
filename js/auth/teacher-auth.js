/* CRIOS Teacher Auth — teacher sign-in with Google through Firebase Authentication */
(function(){
  'use strict';

  // Teachers sign in with Google in Studio and in the host console. Students
  // never sign in. This uses its own named Firebase app, apart from the
  // anonymous app the live-room realtime transport uses, so one never signs
  // the other out.

  var VERSION = '1.0.0';
  var APP_NAME = 'crios-teacher-auth';
  var SDK_URLS = Object.freeze([
    'https://www.gstatic.com/firebasejs/12.16.0/firebase-app-compat.js',
    'https://www.gstatic.com/firebasejs/12.16.0/firebase-auth-compat.js'
  ]);
  var REQUIRED_CONFIG = Object.freeze(['apiKey', 'authDomain', 'projectId', 'appId']);
  var STATUS = Object.freeze({LOADING: 'LOADING', SIGNED_OUT: 'SIGNED_OUT', SIGNED_IN: 'SIGNED_IN', UNAVAILABLE: 'UNAVAILABLE'});

  // Always adds a fresh tag: a tag already on the page may have failed before
  // this ran, and its load or error event would never fire again.
  function loadScript(url, documentRef, timeoutMs){
    return new Promise(function(resolve, reject){
      var doc = documentRef || window.document;
      if (!doc) { reject(new Error('Document is unavailable.')); return; }
      var script = doc.createElement('script');
      var timer = setTimeout(function(){ reject(new Error('Timed out loading ' + url)); }, timeoutMs || 15000);
      script.addEventListener('load', function(){ clearTimeout(timer); resolve(); });
      script.addEventListener('error', function(){ clearTimeout(timer); reject(new Error('Could not load ' + url)); });
      script.src = url;
      script.async = false;
      (doc.head || doc.body).appendChild(script);
    });
  }

  function sdkReady(api){
    return Boolean(api && typeof api.initializeApp === 'function' && typeof api.auth === 'function' && api.auth.GoogleAuthProvider);
  }

  function defaultLoader(){
    if (sdkReady(window.firebase)) return Promise.resolve(window.firebase);
    var appReady = window.firebase && typeof window.firebase.initializeApp === 'function';
    return (appReady ? Promise.resolve() : loadScript(SDK_URLS[0])).then(function(){ return loadScript(SDK_URLS[1]); }).then(function(){
      if (!sdkReady(window.firebase)) throw new Error('Firebase Auth SDK is incomplete.');
      return window.firebase;
    });
  }

  function completeConfig(config){
    return Boolean(config && typeof config === 'object' && REQUIRED_CONFIG.every(function(name){
      return typeof config[name] === 'string' && config[name].trim() !== '';
    }));
  }

  function teacherFromUser(user){
    if (!user || typeof user.uid !== 'string' || !user.uid) return null;
    return Object.freeze({
      uid: user.uid,
      email: typeof user.email === 'string' ? user.email : '',
      name: typeof user.displayName === 'string' ? user.displayName : '',
      photoUrl: typeof user.photoURL === 'string' ? user.photoURL : ''
    });
  }

  // options: {firebaseConfig, loadFirebase?, firebase?}
  function createTeacherAuth(options){
    var opts = options && typeof options === 'object' ? options : {};
    var config = opts.firebaseConfig;
    var listeners = [];
    var state = {status: STATUS.LOADING, teacher: null, error: null};
    var authPromise = null;
    var auth = null;

    function emit(next){
      state = Object.freeze({status: next.status, teacher: next.teacher || null, error: next.error || null});
      listeners.slice().forEach(function(listener){ try { listener(state); } catch (ignore) {} });
    }

    function connect(){
      if (authPromise) return authPromise;
      if (!completeConfig(config)) {
        emit({status: STATUS.UNAVAILABLE, error: 'CONFIG_MISSING'});
        authPromise = Promise.resolve(null);
        return authPromise;
      }
      var loader = typeof opts.loadFirebase === 'function' ? opts.loadFirebase : (opts.firebase ? function(){ return Promise.resolve(opts.firebase); } : defaultLoader);
      authPromise = Promise.resolve().then(loader).then(function(firebase){
        var app = null;
        try { app = firebase.app(APP_NAME); } catch (ignoreMissing) {}
        if (!app) app = firebase.initializeApp(config, APP_NAME);
        auth = app.auth();
        auth.onAuthStateChanged(function(user){
          var teacher = teacherFromUser(user);
          emit({status: teacher ? STATUS.SIGNED_IN : STATUS.SIGNED_OUT, teacher: teacher});
        });
        return auth;
      }).catch(function(){
        emit({status: STATUS.UNAVAILABLE, error: 'SDK_UNAVAILABLE'});
        authPromise = null;
        return null;
      });
      return authPromise;
    }

    function signIn(){
      return connect().then(function(currentAuth){
        if (!currentAuth) throw Object.assign(new Error('Sign-in is unavailable.'), {code: 'AUTH_UNAVAILABLE'});
        var firebase = opts.firebase || window.firebase;
        var provider = new firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({prompt: 'select_account'});
        return currentAuth.signInWithPopup(provider).then(function(result){
          return teacherFromUser(result && result.user) || teacherFromUser(currentAuth.currentUser);
        });
      });
    }

    function signOut(){
      return connect().then(function(currentAuth){ return currentAuth ? currentAuth.signOut() : null; });
    }

    // Fresh ID token for server requests; null when signed out.
    function getIdToken(forceRefresh){
      return connect().then(function(currentAuth){
        var user = currentAuth && currentAuth.currentUser;
        return user ? user.getIdToken(Boolean(forceRefresh)) : null;
      });
    }

    function onChange(listener){
      if (typeof listener !== 'function') throw new Error('listener must be a function.');
      listeners.push(listener);
      try { listener(state); } catch (ignore) {}
      return function(){ listeners = listeners.filter(function(item){ return item !== listener; }); };
    }

    function getState(){ return state; }

    return Object.freeze({connect: connect, signIn: signIn, signOut: signOut, getIdToken: getIdToken, onChange: onChange, getState: getState});
  }

  // Firebase error codes a teacher can act on, in plain Spanish.
  var SIGN_IN_MESSAGES = Object.freeze({
    'auth/operation-not-allowed': 'El inicio con Google no está activado en Firebase (Authentication > Método de acceso > Google).',
    'auth/configuration-not-found': 'El inicio con Google no está activado en Firebase (Authentication > Método de acceso > Google).',
    'auth/unauthorized-domain': 'Este sitio no está autorizado en Firebase (Authentication > Configuración > Dominios autorizados).',
    'auth/popup-blocked': 'El navegador bloqueó la ventana de Google. Permití las ventanas emergentes para este sitio.',
    'auth/popup-closed-by-user': 'Se cerró la ventana de Google antes de terminar.',
    'auth/cancelled-popup-request': 'Se cerró la ventana de Google antes de terminar.',
    'auth/network-request-failed': 'No hay conexión con Google. Revisá internet y probá de nuevo.'
  });

  function signInErrorMessage(error){
    var code = error && typeof error.code === 'string' ? error.code : '';
    if (SIGN_IN_MESSAGES[code]) return SIGN_IN_MESSAGES[code];
    return 'No se pudo iniciar sesión' + (code ? ' (' + code + ')' : '') + '. Probá de nuevo.';
  }

  // Small sign-in bar: a button when signed out, name and "Salir" when signed in.
  function mountTeacherAuthBar(container, teacherAuth, documentRef){
    var doc = documentRef || window.document;
    if (!container || !teacherAuth) throw new Error('container and teacherAuth are required.');
    container.classList.add('crios-teacher-auth');
    var label = doc.createElement('span');
    label.className = 'crios-teacher-auth__label';
    var button = doc.createElement('button');
    button.type = 'button';
    button.className = 'crios-teacher-auth__button';
    container.appendChild(label);
    container.appendChild(button);

    function render(current){
      container.dataset.status = current.status;
      if (current.status === STATUS.SIGNED_IN) {
        label.textContent = current.teacher.name || current.teacher.email;
        button.textContent = 'Salir';
        button.disabled = false;
      } else if (current.status === STATUS.SIGNED_OUT) {
        label.textContent = 'Docente sin sesión';
        button.textContent = 'Iniciar sesión con Google';
        button.disabled = false;
      } else if (current.status === STATUS.UNAVAILABLE) {
        label.textContent = 'Inicio de sesión no disponible';
        button.textContent = 'Reintentar';
        button.disabled = false;
      } else {
        label.textContent = 'Conectando…';
        button.textContent = 'Iniciar sesión con Google';
        button.disabled = true;
      }
    }

    button.addEventListener('click', function(){
      var current = teacherAuth.getState();
      button.disabled = true;
      var action = current.status === STATUS.SIGNED_IN ? teacherAuth.signOut() :
        current.status === STATUS.UNAVAILABLE ? teacherAuth.connect() : teacherAuth.signIn();
      Promise.resolve(action).catch(function(error){ label.textContent = signInErrorMessage(error); })
        .then(function(){ button.disabled = false; });
    });

    var unsubscribe = teacherAuth.onChange(render);
    teacherAuth.connect();
    return Object.freeze({destroy: function(){ unsubscribe(); container.innerHTML = ''; }});
  }

  window.CRIOS_TEACHER_AUTH = Object.freeze({VERSION: VERSION, STATUS: STATUS, APP_NAME: APP_NAME, createTeacherAuth: createTeacherAuth, signInErrorMessage: signInErrorMessage, mountTeacherAuthBar: mountTeacherAuthBar});
})();
