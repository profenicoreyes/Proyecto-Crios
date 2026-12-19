/* CRIOS Teacher Auth — mounts the sign-in bar where the page asks for it */
(function(){
  'use strict';

  // Any element with data-crios-teacher-auth gets the sign-in bar. The session
  // is shared through window.CRIOS_TEACHER_SESSION so other modules (Mis
  // campañas, clases, historial) can ask for the teacher and an ID token.
  function start(){
    var api = window.CRIOS_TEACHER_AUTH;
    var central = typeof CRIOS_CONFIG !== 'undefined' ? CRIOS_CONFIG : window.CRIOS_CONFIG;
    var config = central && central.realtime && central.realtime.firebase;
    if (!api || window.CRIOS_TEACHER_SESSION) return;
    var session = api.createTeacherAuth({firebaseConfig: config});
    window.CRIOS_TEACHER_SESSION = session;
    var containers = document.querySelectorAll('[data-crios-teacher-auth]');
    for (var i = 0; i < containers.length; i += 1) api.mountTeacherAuthBar(containers[i], session, document);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
