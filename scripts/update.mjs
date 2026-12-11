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
// --- Niveaux de succès (ACH_*) : les textes ne contiennent qu'un modèle par succès (« Bavard stylé %roman% »),
// donc on repère les nouveaux niveaux en testant l'existence de leurs images, comme le font les fansites.
const IMG = 'https://images.habbo.com/c_images/album1584/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
const roman = (n) => { let r = ''; for (const [v, s] of ROMAN) while (n >= v) { r += s; n -= v; } return r; };
const exists = async (code) => {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(IMG + code + '.gif', { method: 'HEAD' });
      if (r.status === 200) return true;
      if (r.status === 404 || r.status === 403) return false;
    } catch {}
    await sleep(500 * (i + 1));
  }
  throw new Error('image inaccessible : ' + code);
};
const achName = (code) => {
  const m = code.match(/^(ACH_.+?)(\d+)$/);
  if (!m) return badges[code] || '';
  return (badges[m[1]] || '').replace('%roman%', roman(+m[2])).replace('%limit%', m[2]).trim();
};
const achDesc = (code) => {
  const m = code.match(/^(ACH_.+?)(\d+)$/);
  return m ? (T['badge_desc_' + m[1]] || '').replace(/\s*%limit%/, '').trim() : (T['badge_desc_' + code] || '');
};

const achState = readJSON('data/ach.json', null);
const firstAch = !achState;
const levels = achState ? achState.a : {};
const bases = Object.keys(badges).filter((c) => c.startsWith('ACH_') && !/\d$/.test(c));
const achNew = [];
let achOk = true;
try {
  const queue = bases.slice();
  const worker = async () => {
    while (queue.length) {
      const base = queue.pop();
      let max = levels[base] || 0, n = max + 1, miss = 0;
      const maxMiss = firstAch ? 3 : 2;
      while (miss < maxMiss && n <= 120) {
        if (await exists(base + n)) {
          miss = 0;
          if (n > max) { max = n; if (!firstAch) achNew.push({ c: base + n, n: achName(base + n), d: achDesc(base + n), t: now }); }
        } else miss++;
        n++;
      }
      levels[base] = max;
    }
  };
  await Promise.all(Array.from({ length: 24 }, worker));
} catch (e) { achOk = false; console.log('Succès : abandon (' + e.message + ')'); }
if (achOk) {
  fs.writeFileSync('data/ach.json', JSON.stringify({ a: levels, since: achState ? achState.since : now }));
  console.log('succès : ' + bases.length + ' modèles, ' + achNew.length + ' nouveau(x) niveau(x)' + (firstAch ? ' (état initial)' : ''));
  if (achNew.length) out.badges = achNew.sort((a, b) => b.c.localeCompare(a.c)).concat(out.badges || []).slice(0, KEEP);
}

// Liste de départ (8 derniers badges publiés, d'après habbgames.fr au 11/12/2026), affichée tant que
// le script n'a pas détecté de nouveaux badges. Les vrais nouveaux badges passent devant.
// Au premier passage de la détection des succès, la liste de départ est remplacée par celle-ci.
const SEED = ['ACH_ChatStyleOwner2', 'DE11C', 'ES85E', 'X2611', 'X2620', 'X2621', 'X2622', 'X2619'];
{
  if (firstAch && achOk) out.badges = [];
  const have = new Set(out.badges.map((b) => b.c));
  for (const c of SEED) if (!have.has(c)) out.badges.push({ c, n: achName(c), d: achDesc(c), t: c === 'ACH_ChatStyleOwner2' ? '2026-12-11T02:20:38.000Z' : null });
  out.badges = out.badges.slice(0, KEEP);
}
// Complète les noms manquants (les textes officiels arrivent parfois après les données des mobis).
for (const f of out.furnis) if (!f.n) { f.n = nameOf(f.c); if (!f.d) f.d = descOf(f.c); }
for (const b of out.badges) if (!b.n) { b.n = achName(b.c); if (!b.d) b.d = achDesc(b.c); }
{
  // On ne change la date de mise à jour que si le contenu a changé (évite un enregistrement à chaque passage).
  const prev = readJSON('nouveautes.json', {});
  const sig = (o) => JSON.stringify([o.badges, o.furnis]);
  out.updated = prev.updated && sig(prev) === sig(out) ? prev.updated : now;
}
out.img = {
  badge: 'https://images.habbo.com/c_images/album1584/{c}.gif',
  furni: 'https://images.habbo.com/dcr/hof_furni/{r}/{c}_icon.png',
};
fs.writeFileSync('nouveautes.json', JSON.stringify(out));
