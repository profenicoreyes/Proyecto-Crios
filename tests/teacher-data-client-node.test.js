'use strict';

// Teacher data client: envelope, token, retries with the same request, token refresh.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repo = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const context = { window: {}, console, Promise, Object, Array, String, Number, Boolean, Error, JSON, Math, Date, setTimeout };
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(repo, 'js/auth/teacher-data-client.js'), 'utf8'), context);
const api = context.window.CRIOS_TEACHER_DATA;

let total = 0;
let failed = 0;
function ok(value, message) { total += 1; if (!value) { failed += 1; console.error('FAIL ' + message); } }

function session(tokens) {
  const asked = [];
  return { asked, getIdToken(force) { asked.push(Boolean(force)); return Promise.resolve(force ? tokens.fresh : tokens.cached); } };
}
function reply(request, success, data, error) {
  return { text: () => Promise.resolve(JSON.stringify({ protocolVersion: '1.0', operation: request.operation, requestId: request.requestId, success, data: success ? data : null, error: success ? null : error })) };
}

(async function() {
  // Envelope and data
  const sent = [];
  const s1 = session({ cached: 'tok-1', fresh: 'tok-2' });
  const client = api.createTeacherDataClient({ endpoint: 'https://example.test/exec', session: s1, sleep: () => Promise.resolve(), fetchImpl: (url, init) => {
    const body = JSON.parse(init.body); sent.push({ url, init, body });
    const r = body.teacherRequest;
    if (r.operation === 'listItems') return Promise.resolve(reply(r, true, { kind: 'campaign', items: [{ itemId: 'c1', title: 'Uno' }] }));
    return Promise.resolve(reply(r, true, { itemId: r.payload.itemId, updatedAt: 'now' }));
  } });
  const items = await client.list('campaign');
  ok(items.length === 1 && items[0].title === 'Uno', 'list returns the items');
  const r0 = sent[0].body.teacherRequest;
  ok(Object.keys(sent[0].body).join() === 'teacherRequest' && r0.protocolVersion === '1.0' && r0.operation === 'listItems' && r0.idToken === 'tok-1', 'request envelope carries the token');
  ok(sent[0].init.method === 'POST' && sent[0].init.headers['Content-Type'] === 'text/plain;charset=utf-8', 'plain text POST avoids CORS preflight');
  const saved = await client.save('campaign', { title: 'Nueva', data: { a: 1 } });
  ok(/^campaign-/.test(sent[1].body.teacherRequest.payload.itemId) && saved.itemId === sent[1].body.teacherRequest.payload.itemId, 'new items are named by the client');
  await client.save('campaign', { itemId: 'c1', title: 'Uno', data: {}, expectedUpdatedAt: 'v1' });
  ok(sent[2].body.teacherRequest.payload.itemId === 'c1' && sent[2].body.teacherRequest.payload.expectedUpdatedAt === 'v1', 'existing items keep their id and version');

  // Retry transient errors with the same requestId
  let calls = 0; const ids = [];
  const retrying = api.createTeacherDataClient({ endpoint: 'https://example.test/exec', session: session({ cached: 't' }), sleep: () => Promise.resolve(), fetchImpl: (url, init) => {
    calls += 1; const r = JSON.parse(init.body).teacherRequest; ids.push(r.requestId);
    if (calls === 1) return Promise.reject(new Error('offline'));
    if (calls === 2) return Promise.resolve(reply(r, false, null, { code: 'SERVER_BUSY', message: 'busy', retryable: true }));
    return Promise.resolve(reply(r, true, { uid: 'u' }));
  } });
  const who = await retrying.whoami();
  ok(who.uid === 'u' && calls === 3 && new Set(ids).size === 1, 'transient failures retry with the same requestId');

  // Non retryable errors surface at once
  let conflictCalls = 0;
  const conflicting = api.createTeacherDataClient({ endpoint: 'https://example.test/exec', session: session({ cached: 't' }), sleep: () => Promise.resolve(), fetchImpl: (url, init) => {
    conflictCalls += 1; const r = JSON.parse(init.body).teacherRequest;
    return Promise.resolve(reply(r, false, null, { code: 'CONFLICT', message: 'changed', retryable: false, data: { updatedAt: 'v9' } }));
  } });
  let conflict = null;
  try { await conflicting.save('campaign', { itemId: 'c1', title: 'x', data: {} }); } catch (error) { conflict = error; }
  ok(conflict && conflict.code === 'CONFLICT' && conflict.data.updatedAt === 'v9' && conflictCalls === 1, 'conflicts are not retried');

  // Expired token is refreshed once
  const s2 = session({ cached: 'old', fresh: 'new' });
  const refreshing = api.createTeacherDataClient({ endpoint: 'https://example.test/exec', session: s2, sleep: () => Promise.resolve(), fetchImpl: (url, init) => {
    const r = JSON.parse(init.body).teacherRequest;
    return Promise.resolve(r.idToken === 'new' ? reply(r, true, { uid: 'u' }) : reply(r, false, null, { code: 'AUTH_INVALID', message: 'expired', retryable: false }));
  } });
  ok((await refreshing.whoami()).uid === 'u' && JSON.stringify(s2.asked) === '[false,true]', 'expired token is refreshed once');

  // Signed out
  const signedOut = api.createTeacherDataClient({ endpoint: 'https://example.test/exec', session: { getIdToken: () => Promise.resolve(null) }, fetchImpl: () => { throw new Error('should not fetch'); } });
  let authError = null;
  try { await signedOut.list('campaign'); } catch (error) { authError = error; }
  ok(authError && authError.code === 'AUTH_REQUIRED', 'signed-out teacher is asked to sign in without calling the server');

  // Mismatched response
  const mismatched = api.createTeacherDataClient({ endpoint: 'https://example.test/exec', session: session({ cached: 't' }), sleep: () => Promise.resolve(), fetchImpl: () => Promise.resolve({ text: () => Promise.resolve(JSON.stringify({ requestId: 'other', operation: 'whoami', success: true, data: {} })) }) });
  let mismatch = null;
  try { await mismatched.whoami(); } catch (error) { mismatch = error; }
  ok(mismatch && mismatch.code === 'INVALID_RESPONSE', 'a response for another request is rejected');

  console.log((failed ? 'FAIL' : 'PASS') + ' teacher-data-client ' + (total - failed) + '/' + total);
  process.exit(failed ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(1); });
