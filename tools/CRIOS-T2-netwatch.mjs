// Mide cada segundo la conexión de esta PC mientras corre T2: búsqueda DNS de script.google.com
// y conexión TCP (puerto 443) a script.google.com, a 1.1.1.1 y a 8.8.8.8.
// Uso: node CRIOS-T2-netwatch.mjs --minutes 13 --out <archivo.jsonl>
import dns from 'node:dns/promises';
import net from 'node:net';
import fs from 'node:fs';
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, l) => (v.startsWith('--') ? a.concat([[v.slice(2), l[i + 1]]]) : a), []));
const endAt = Date.now() + Number(args.minutes || 13) * 60000;
const out = args.out || 'netwatch.jsonl';
const t0 = Date.now();
function connect(host) {
  return new Promise(resolve => {
    const start = Date.now();
    const s = net.connect({host, port: 443});
    const done = r => { s.destroy(); resolve(r); };
    s.setTimeout(5000, () => done('timeout'));
    s.once('connect', () => done(Date.now() - start));
    s.once('error', e => done(e.code || 'error'));
  });
}
async function lookup() {
  const start = Date.now();
  try { await Promise.race([dns.lookup('script.google.com'), new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 5000))]); return Date.now() - start; }
  catch (e) { return e.code || e.message; }
}
while (Date.now() < endAt) {
  const tick = Date.now();
  const [d, g, c, q] = await Promise.all([lookup(), connect('script.google.com'), connect('1.1.1.1'), connect('8.8.8.8')]);
  fs.appendFileSync(out, JSON.stringify({t: Math.round((tick - t0) / 1000), dns: d, google: g, cf: c, g8: q}) + '\n');
  await new Promise(r => setTimeout(r, Math.max(0, 1000 - (Date.now() - tick))));
}
