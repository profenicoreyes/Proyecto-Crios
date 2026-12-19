/* CRIOS Studio — connects the teacher session to Mis campañas */
(function(){
  'use strict';
  function start(){
    var container = document.getElementById('myCampaigns');
    var session = window.CRIOS_TEACHER_SESSION;
    var central = typeof CRIOS_CONFIG !== 'undefined' ? CRIOS_CONFIG : window.CRIOS_CONFIG;
    if (!container || !session || !window.CRIOS_TEACHER_DATA || !window.CRIOS_STUDIO_MY_CAMPAIGNS || !central || !central.publicationEndpoint) return;
    var client = window.CRIOS_TEACHER_DATA.createTeacherDataClient({endpoint: central.publicationEndpoint, session: session});
    window.CRIOS_TEACHER_DATA_CLIENT = client;
    window.CRIOS_STUDIO_MY_CAMPAIGNS.createMyCampaignsPanel({
      container: container,
      session: session,
      client: client,
      draft: window.CRIOS_CAMPAIGN_DRAFT,
      onDraftLoaded: function(){ if (window.CRIOS_STUDIO && typeof window.CRIOS_STUDIO.refresh === 'function') window.CRIOS_STUDIO.refresh(); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
