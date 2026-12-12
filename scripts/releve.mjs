// Relevé hebdomadaire des variables Wired (points, réputation, pointage) -> releves.json
// Lu par le formulaire de notation du forum. Aucune dépendance : Node 20+.
import fs from 'node:fs';

const QG = { base: 'https://www.habbo.fr/api/public/rooms/17397649', cle: 'bVQdhlZTSkljfJqJj1G478VK-u0DGKSwOENOlkpp31Y' };
const CM = { base: 'https://www.habbo.fr/api/public/rooms/46225556', cle: 'vQ7zx7vgzQtWcILD_CwxqwXR-ml3h-zMyiFRWxqOHSo' };
// Même ordre que le formulaire (ORDRE)
const VARS = [
  ['2_pointscmgrade', QG], ['2_pointspngrade', QG], ['2_pointsgngrade', QG], ['2_pointschugrade', QG],
  ['reputationcm', QG], ['reputationgn', QG], ['3_pointsgeneral', QG],
  ['5_pointagepointcm', CM], ['pointagepointpn', QG], ['pointagepointgn', QG], ['reputationpn', QG],
];
const KEEP = 30; // relevés conservés (un par jour, environ un mois)
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(src, nom, page) {
  const url = `${src.base}/variables/user/${nom}/users?order_by=value&order_dir=desc&page=${page}&size=100`;
  for (let essai = 1; essai <= 7; essai++) {
    const r = await fetch(url, { headers: { 'X-Wired-Read-Key': src.cle, 'user-agent': 'republiqueforum-releve/1.0' } });
    if (r.ok) return r.json();
    if (![429, 503].includes(r.status)) throw new Error(`${nom} -> HTTP ${r.status}`);
    await pause(1500 * essai);
  }
  throw new Error(`${nom} : trop de requêtes`);
}

async function lire(src, nom) {
  const out = {};
  for (let page = 1; page <= 40; page++) {
    const items = (await api(src, nom, page)).items || [];
    let dernier = 1;
    for (const it of items) {
      const v = Number(it.variable ? it.variable.value : it.value) || 0;
      dernier = v;
      if (v !== 0) out[String(it.user.name).toLowerCase()] = v;
    }
    if (items.length !== 100 || dernier === 0) break;
    await pause(350);
  }
  return out;
}

// Passage planifié : on saute si un relevé date de moins de 3 h (les deux horaires d'été/hiver peuvent se suivre).
if (process.env.SKIP_IF_RECENT) {
  try {
    const l = JSON.parse(fs.readFileSync('releves.json', 'utf8')).releves.slice(-1)[0];
    if (l && Date.now() - l.t < 3 * 3600000) { console.log('relevé récent, on saute'); process.exit(0); }
  } catch {}
}
const t = Date.now();
const v = {};
for (const [nom, src] of VARS) { v[nom] = await lire(src, nom); await pause(350); }
const nb = Object.entries(v).map(([k, o]) => `${k} ${Object.keys(o).length}`).join(', ');
if (Object.keys(v['2_pointsgngrade']).length < 20) throw new Error('Données incomplètes, abandon. ' + nb);

let releves = [];
try { releves = JSON.parse(fs.readFileSync('releves.json', 'utf8')).releves || []; } catch {}
releves.push({ t, v });
releves = releves.slice(-KEEP);
fs.writeFileSync('releves.json', JSON.stringify({ maj: t, releves }));
console.log('relevé OK', new Date(t).toISOString(), nb);
