// Détecte les nouveaux badges et mobis de Habbo.fr en comparant les données officielles (gamedata).
// Aucune dépendance : Node 20+. Écrit nouveautes.json (lu par le forum) et data/known.json (mémoire).
import fs from 'node:fs';

const BASE = 'https://www.habbo.fr/gamedata/';
const KEEP = 80; // nombre d'éléments récents conservés par catégorie
const now = new Date().toISOString();

const get = async (p) => {
  const r = await fetch(BASE + p, { headers: { 'user-agent': 'republiqueforum-nouveautes/1.0' } });
  if (!r.ok) throw new Error(p + ' -> HTTP ' + r.status);
  return r.text();
};

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

const texts = await get('external_flash_texts/0');
const T = {};
for (const l of texts.split('\n')) { const i = l.indexOf('='); if (i > 0) T[l.slice(0, i)] = l.slice(i + 1).trim(); }

const badges = {};
for (const k in T) if (k.startsWith('badge_name_')) badges[k.slice(11)] = T[k];

const furni = JSON.parse(await get('furnidata_json/1'));
const items = [];
for (const kind of ['roomitemtypes', 'wallitemtypes']) {
  const arr = (furni[kind] && (furni[kind].furnitype || furni[kind])) || [];
  for (const f of arr) items.push({ id: f.id, c: f.classname, r: f.revision, w: kind === 'wallitemtypes' ? 1 : 0 });
}
if (Object.keys(badges).length < 1000 || items.length < 1000) throw new Error('Données incomplètes, abandon.');

const nameOf = (c) => T['furni_' + c + '_name'] || T['furni_' + c.split('*')[0] + '_name'] || '';
const descOf = (c) => T['furni_' + c + '_desc'] || T['furni_' + c.split('*')[0] + '_desc'] || '';

fs.mkdirSync('data', { recursive: true });
const known = readJSON('data/known.json', null);
const out = readJSON('nouveautes.json', { badges: [], furnis: [] });

if (!known) {
  // Première exécution : on mémorise tout l'existant sans le déclarer « nouveau ».
  const ids = items.map((i) => i.id).sort((a, b) => a - b);
  // Pour que le widget ne soit pas vide, on montre les mobis les plus récents (ID les plus élevés).
  const seed = items.slice().sort((a, b) => b.id - a.id).slice(0, 40);
  out.furnis = seed.map((i) => ({ id: i.id, c: i.c, r: i.r, w: i.w, n: nameOf(i.c), t: null }));
  out.badges = [];
  out.start = now;
  fs.writeFileSync('data/known.json', JSON.stringify({ b: Object.keys(badges), f: ids, since: now }));
} else {
  const kb = new Set(known.b), kf = new Set(known.f);
  const nb = Object.keys(badges).filter((c) => !kb.has(c));
  const nf = items.filter((i) => !kf.has(i.id));
  out.badges = nb.map((c) => ({ c, n: badges[c], d: T['badge_desc_' + c] || '', t: now }))
    .concat(out.badges || []).slice(0, KEEP);
  out.furnis = nf.sort((a, b) => b.id - a.id)
    .map((i) => ({ id: i.id, c: i.c, r: i.r, w: i.w, n: nameOf(i.c), d: descOf(i.c), t: now }))
    .concat(out.furnis || []).slice(0, KEEP);
  known.b = Object.keys(badges); known.f = items.map((i) => i.id).sort((a, b) => a - b);
  fs.writeFileSync('data/known.json', JSON.stringify(known));
  console.log('nouveaux badges:', nb.length, '| nouveaux mobis:', nf.length);
}
// Liste de départ (8 derniers badges publiés, d'après habbgames.fr au 10/12/2026), affichée tant que
// le script n'a pas détecté de nouveaux badges. Les vrais nouveaux badges passent devant.
const SEED = ['X2619', 'X2602', 'FI033', 'NB255', 'BR680', 'FI499', 'DE47L', 'PTF98'];
{
  const have = new Set(out.badges.map((b) => b.c));
  for (const c of SEED) if (!have.has(c)) out.badges.push({ c, n: badges[c] || '', d: T['badge_desc_' + c] || '', t: null });
  out.badges = out.badges.slice(0, KEEP);
}
out.updated = now;
out.img = {
  badge: 'https://images.habbo.com/c_images/album1584/{c}.gif',
  furni: 'https://images.habbo.com/dcr/hof_furni/{r}/{c}_icon.png',
};
fs.writeFileSync('nouveautes.json', JSON.stringify(out));
