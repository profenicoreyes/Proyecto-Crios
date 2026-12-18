// T2: simulación liviana de una clase entera contra Apps Script, sin navegadores.
// Reproduce las llamadas que hace el juego (mismos tiempos que el cliente real, medidos en T1 h9):
//   docente: crea sala, latido cada 2 min, lista cada ~33 s, estado de juego cada ~65 s, "Iniciar juego".
//   alumno: ingresa, lee la sala, guarda resultados (grupo PRUEBA T1), consulta la sala de espera
//           cada 60-75 s, y tras el inicio: latido cada 2 min, estado de juego cada ~75 s,
//           resultados cada ~5 min y una misión completada.
// Uso: node CRIOS-T2-class-sim.mjs --players 25 --minutes 12 --join-window 180 --out <carpeta>
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, a) => (v.startsWith('--') ? acc.concat([[v.slice(2), a[i + 1]]]) : acc), []));
const PLAYERS = Number(args.players || 25);
const MINUTES = Number(args.minutes || 12);
const JOIN_WINDOW_S = Number(args['join-window'] || 180);
const OUT = args.out || '.';
const ROOMS_EP = args['rooms-ep'] || 'https://script.google.com/macros/s/AKfycbwq4tKzIuPfJJ2tOEAHpEhLsg7tmWvPYQ5fJ8jLgo74lo1BT0Fw_eNgtE53VsMb_e33bA/exec';
const RESULTS_EP = 'https://script.google.com/macros/s/AKfycbwnoHvlD8xAtDHhcymZxfrt9TlKSx86F-sAECTfj1Y8mAOYDbtnFCLfKPeUVxzr8bwEyA/exec';
const CAMPAIGN = 'campaign-3114c328-41b5-4d93-a84c-0d3680b7a16c';
const PUBLICATION = '751301b3-1b21-419d-a1e1-1cfc1191c0f9';
const RUN = 't2-' + new Date().toISOString().replace(/[:.]/g, '').slice(0, 15);
const TIMEOUT_MS = 30000;
const t0 = Date.now();
const endAt = t0 + MINUTES * 60000;
fs.mkdirSync(OUT, {recursive: true});
const logFile = path.join(OUT, 'calls.jsonl');
const calls = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const jitter = (base, spread) => base + Math.random() * spread;
const token = () => crypto.randomBytes(32).toString('hex');
let started = false;
let roomId = null;
const events = [];
function event(text) { const line = `${((Date.now() - t0) / 1000).toFixed(0)}s ${text}`; events.push(line); console.log(line); }

async function timedFetch(url, body) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify(body), signal: ctl.signal});
    const text = await r.text();
    try { return {json: JSON.parse(text)}; } catch { return {nonjson: text.slice(0, 120)}; }
  } catch (error) {
    const cause = error && error.cause && (error.cause.code || error.cause.name);
    return {transport: (error.name || 'Error') + (cause ? '/' + cause : '')};
  } finally { clearTimeout(timer); }
}

async function call(role, op, payload, {retries = []} = {}) {
  const requestId = `${RUN}-${role}-${op}-${crypto.randomUUID()}`;
  for (let attempt = 0; ; attempt += 1) {
    const start = Date.now();
    const res = await timedFetch(ROOMS_EP, {liveRoomRequest: {protocolVersion: '1.0', operation: op, requestId, payload}});
    const ms = Date.now() - start;
    let outcome; let code = '-';
    if (res.transport) { outcome = 'transport'; code = res.transport; }
    else if (res.nonjson) { outcome = 'nonjson'; code = res.nonjson.replace(/\s+/g, ' ').slice(0, 40); }
    else if (res.json.success === true) outcome = 'ok';
    else { outcome = res.json.error && res.json.error.retryable ? 'retryable' : 'error'; code = res.json.error ? res.json.error.code : 'NO_ERROR'; }
    const rec = {t: Math.round((start - t0) / 1000), role, op, outcome, code, ms, attempt};
    calls.push(rec); fs.appendFileSync(logFile, JSON.stringify(rec) + '\n');
    const retryable = outcome === 'transport' || outcome === 'retryable';
    if (outcome === 'ok' || !retryable || attempt >= retries.length) return res.json && res.json.success ? res.json.data : null;
    await sleep(retries[attempt]);
  }
}

async function saveResults(role, session, estado) {
  const start = Date.now();
  const res = await timedFetch(RESULTS_EP, {
    idSesion: session.id, nombre: `PRUEBA T2 ${role} ${RUN}`, personaje: `T2-${role}`, grupo: 'PRUEBA T1', variante: 'A',
    horaInicio: session.inicio, horaFin: '', tiempoSegundos: Math.round((Date.now() - session.inicioMs) / 1000),
    respuestas: {misiones: {}, final: {}, pantallas: [], estado}, aciertos: 0, intentos: 0, pistas: 0, puntaje: '', notaSugerida: '',
    devolucion: 'Sesión en curso', version: 'T2', campana: {id: CAMPAIGN, titulo: 'PRUEBA T2'}
  });
  const ms = Date.now() - start;
  const ok = res.json && res.json.ok === true;
  const rec = {t: Math.round((start - t0) / 1000), role, op: 'guardarResultados', outcome: ok ? 'ok' : (res.transport ? 'transport' : 'error'), code: ok ? res.json.accion : (res.transport || (res.json && res.json.error) || 'nonjson').toString().slice(0, 60), ms, attempt: 0};
  calls.push(rec); fs.appendFileSync(logFile, JSON.stringify(rec) + '\n');
}

async function loop(fn, everyMs, spreadMs) {
  while (Date.now() < endAt) { await sleep(jitter(everyMs, spreadMs)); if (Date.now() >= endAt) break; await fn(); }
}

async function host() {
  const me = {participantId: `host-${RUN}`, capabilityToken: token()};
  const created = await call('host', 'createLiveRoom', {campaignId: CAMPAIGN, publicationId: PUBLICATION, ...me}, {retries: [2000, 5000]});
  if (!created) { event('ABORT host could not create room'); process.exit(2); }
  roomId = created.room.roomId; event(`room created ${roomId}`);
  const p = {roomId, ...me};
  const startAfterMs = (JOIN_WINDOW_S + 45) * 1000;
  await Promise.all([
    loop(() => call('host', 'heartbeatLiveRoom', p), 120000, 0),
    loop(() => call('host', 'getLiveRoomRoster', p), 30000, 6000),
    loop(() => call('host', 'getLiveRoomGameState', p), 60000, 10000),
    (async () => {
      await sleep(startAfterMs - (Date.now() - t0));
      // Como en la consola real: 2 reintentos automáticos y, si falla, el docente vuelve a tocar el botón a los ~10 s.
      for (let press = 1; press <= 4 && !started; press += 1) {
        const s = await call('host', 'startLiveRoom', p, {retries: [2000, 5000]});
        started = Boolean(s); event(`startLiveRoom press ${press} ${started ? 'ok' : 'FAILED'}`);
        if (!started) await sleep(10000);
      }
    })()
  ]);
}

async function player(n) {
  const role = `p${String(n).padStart(2, '0')}`;
  while (!roomId) await sleep(500);
  await sleep(Math.random() * JOIN_WINDOW_S * 1000);
  const me = {roomId, participantId: `player-${RUN}-${n}`, capabilityToken: token()};
  const session = {id: `${RUN}-${role}`, inicio: new Date().toISOString(), inicioMs: Date.now()};
  // Como el cliente real (v1.8.0): 6 reintentos con hasta +50 % al azar.
  const joined = await call(role, 'joinLiveRoom', me, {retries: [1000, 2000, 4000, 8000, 12000, 16000].map(d => d + Math.floor(d * 0.5 * Math.random()))});
  if (!joined) { event(`${role} JOIN FAILED`); return; }
  event(`${role} joined`);
  // Como el cliente real: el latido cada 2 min arranca al ingresar, no al empezar el juego.
  const heartbeats = loop(() => call(role, 'heartbeatLiveRoom', me), 120000, 0);
  await call(role, 'getLiveRoom', {roomId});
  await saveResults(role, session, 'EN CURSO');
  const waitStart = Date.now();
  while (!started && Date.now() < endAt) {
    // Espera la consulta de respaldo (60-75 s) o la señal del docente, lo que llegue primero.
    const pollAt = Date.now() + jitter(60000, 15000);
    while (!started && Date.now() < pollAt) await sleep(500);
    if (started) break;
    const s = await call(role, 'getLiveRoomStart', {roomId});
    if (s && s.start && s.start.started) break;
  }
  // El aviso principal llega por Firebase; aquí se toma "started" del docente cuando ocurre.
  while (!started && Date.now() < endAt) await sleep(1000);
  event(`${role} released after waiting ${Math.round((Date.now() - waitStart) / 1000)}s`);
  await sleep(Math.random() * 8000);
  let completed = false;
  await Promise.all([
    heartbeats,
    loop(async () => {
      const gs = await call(role, 'getLiveRoomGameState', me);
      if (!completed && gs && Math.random() < 0.35) {
        const g = gs.gameState || {};
        const missionId = g.currentMissionId || (Array.isArray(g.missionOrder) ? g.missionOrder.find(m => !(g.completedMissionIds || []).includes(m)) : null);
        if (missionId) { completed = true; await call(role, 'completeLiveRoomMission', {...me, missionId}); }
      }
    }, 70000, 15000),
    loop(() => saveResults(role, session, 'EN CURSO'), 280000, 40000)
  ]);
}

function pct(a, q) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; }
function summary() {
  const byOp = {};
  for (const c of calls) (byOp[c.op] ||= []).push(c);
  const lines = [`RUN ${RUN} players=${PLAYERS} minutes=${MINUTES} joinWindow=${JOIN_WINDOW_S}s calls=${calls.length}`];
  const all = calls.filter(c => c.outcome === 'ok').map(c => c.ms);
  lines.push(`ALL ok=${all.length} p50=${pct(all, .5)} p95=${pct(all, .95)} max=${Math.max(0, ...all)} notOk=${calls.length - all.length}`);
  for (const [op, list] of Object.entries(byOp)) {
    const ok = list.filter(c => c.outcome === 'ok').map(c => c.ms);
    const bad = {}; for (const c of list) if (c.outcome !== 'ok') bad[`${c.outcome}:${c.code}`] = (bad[`${c.outcome}:${c.code}`] || 0) + 1;
    lines.push(`  ${op.padEnd(24)} n=${String(list.length).padStart(4)} ok=${String(ok.length).padStart(4)} p50=${pct(ok, .5)} p95=${pct(ok, .95)} max=${Math.max(0, ...ok)} ${JSON.stringify(bad)}`);
  }
  const perMin = {}; for (const c of calls) { const m = Math.floor(c.t / 60); perMin[m] = (perMin[m] || 0) + 1; }
  lines.push('calls/min ' + JSON.stringify(perMin));
  return lines.join('\n');
}

const players = Array.from({length: PLAYERS}, (_, i) => player(i + 1));
await Promise.all([host(), ...players]);
const text = summary();
fs.writeFileSync(path.join(OUT, 'summary.txt'), text + '\n\nEVENTS\n' + events.join('\n') + '\n');
console.log(text);
