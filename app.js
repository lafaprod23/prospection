'use strict';
/* Prospection de nuit — version mobile gratuite.
   Commerces: OpenStreetMap (Overpass). IA: Gemini (palier gratuit). Données: stockées sur ton téléphone. */

const KEY = 'pn_data_v1';
const OVERPASS = [
  'https://overpass-api.de/api/interpreter', 'https://lz4.overpass-api.de/api/interpreter', 'https://z.overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.openstreetmap.fr/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
const STATUSES = ['nouveau', 'contacté', 'répondu', 'client', 'rejeté'];

const GROUPS = {
  'Restaurants, cafés, bars': ['["amenity"~"^(restaurant|cafe|bar|pub|fast_food|ice_cream|biergarten)$"]'],
  'Beauté et bien-être': ['["shop"~"^(hairdresser|beauty|cosmetics|massage|tattoo|nail)$"]', '["leisure"~"^(spa|sauna)$"]'],
  'Santé': ['["amenity"~"^(dentist|doctors|clinic|veterinary)$"]', '["healthcare"]'],
  'Sport et loisirs': ['["leisure"~"^(fitness_centre|sports_centre|dance|yoga)$"]'],
  'Auto': ['["shop"~"^(car|car_repair|car_parts|tyres)$"]'],
  'Commerces de détail': ['["shop"]'],
  'Hébergement, culture, événements': ['["tourism"~"^(hotel|motel|guest_house|attraction|museum|gallery)$"]', '["amenity"~"^(events_venue|theatre|nightclub|community_centre|arts_centre)$"]'],
  'Immobilier et services': ['["office"~"^(estate_agent|lawyer|accountant|insurance|company)$"]'],
  'Construction et métiers': ['["craft"]'],
};
const CAT_FR = {
  restaurant: 'Restaurant', cafe: 'Café', bar: 'Bar', pub: 'Pub', fast_food: 'Restauration rapide',
  ice_cream: 'Crèmerie', hairdresser: 'Salon de coiffure', beauty: 'Salon de beauté', massage: 'Massothérapie',
  tattoo: 'Tatouage', dentist: 'Clinique dentaire', doctors: 'Clinique médicale', clinic: 'Clinique',
  veterinary: 'Vétérinaire', fitness_centre: "Centre d'entraînement", sports_centre: 'Centre sportif',
  dance: 'École de danse', yoga: 'Yoga', car: 'Concessionnaire auto', car_repair: 'Garage', estate_agent: 'Immobilier',
  hotel: 'Hôtel', motel: 'Motel', events_venue: "Salle d'événements", theatre: 'Théâtre', craft: 'Métier / artisan',
};
const EXCLUDE = ['mcdonald', 'tim hortons', 'starbucks', 'subway', 'walmart', 'costco', 'canadian tire', 'couche-tard',
  'iga', 'metro', 'maxi', 'super c', 'jean coutu', 'pharmaprix', 'uniprix', 'brunet', 'dollarama', 'rona', 'home depot',
  'bmr', 'a&w', 'harvey', 'st-hubert', 'pizza hut', 'domino', 'burger king', 'kfc', 'wendy', 'popeyes', 'second cup',
  'ultramar', 'esso', 'shell', 'petro-canada', 'desjardins', 'banque', 'bmo', 'rbc', 'scotiabank', 'cibc'];

function defaults() {
  return {
    settings: {
      geminiKey: '', model: '', models: [], useTools: true, perRun: 10, delaySec: 8, includeNoContact: false,
      areas: ['Drummondville'], groups: Object.keys(GROUPS), exclude: EXCLUDE, vouvoiement: true,
      profile: {
        business_name: 'La Maison RDP', website: 'https://www.lamaisonrdp.com',
        services: 'Enregistrement (studio audio), montage vidéo, création de Reels et contenu web pour les entreprises et créateurs de Drummondville.',
        offer: "Offre d'entrée: un premier Reel ou une capsule vidéo à prix d'essai (à ajuster).",
        tone: 'Chaleureux, direct, humain, québécois naturel. Pas de jargon marketing.',
        signature: 'Prénom Nom\nLa Maison RDP\n819 000-0000\nwww.lamaisonrdp.com',
      },
    },
    prospects: [], seen: {}, comboIdx: 0, nextN: 1, lastRun: null,
  };
}
function loadState() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { /* ignore */ }
  const d = defaults();
  return { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}), profile: { ...d.settings.profile, ...((s.settings || {}).profile || {}) } } };
}
let S = loadState();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Stockage plein: exporte une sauvegarde (Réglages)'); }
}

/* ---------- utilitaires ---------- */
const $ = (id) => document.getElementById(id);
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lines = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2200); }
const RUN = { active: false, stop: false, log: [] };
function log(m) { RUN.log.push(new Date().toLocaleTimeString('fr-CA') + ' ' + m); if (RUN.log.length > 80) RUN.log.shift(); paintRun(); }
async function sleep(ms) { const end = Date.now() + ms; while (Date.now() < end && !RUN.stop) await new Promise((r) => setTimeout(r, 250)); }
function fatal(msg) { const e = new Error(msg); e.fatal = true; return e; }
function fbUrl(v) { v = String(v || '').trim(); if (!v) return ''; return v.startsWith('http') ? v : 'https://www.facebook.com/' + v.replace(/^@/, ''); }
function igUrl(v) { v = String(v || '').trim(); if (!v) return ''; return v.startsWith('http') ? v : 'https://www.instagram.com/' + v.replace(/^@/, ''); }
function webUrl(v) { v = String(v || '').trim(); if (!v) return ''; return v.startsWith('http') ? v : 'https://' + v; }
function messengerUrl(fb) {
  if (!fb) return '';
  const p = fb.replace(/^https?:\/\/[^/]+\//, '').split(/[/?#]/)[0];
  return !p || ['profile.php', 'pages', 'people', 'p'].includes(p) ? fb : 'https://m.me/' + p;
}
function isSocial(u) { return /facebook\.com|instagram\.com|tiktok\.com|linkedin\.com/i.test(u || ''); }

/* ---------- OpenStreetMap ---------- */
function overpassQuery(area, filters) {
  const a = String(area).replace(/["\\]/g, '');
  const parts = filters.map((f) => `nwr${f}["name"](area.a);`).join('');
  return `[out:json][timeout:40][maxsize:67108864];area["boundary"="administrative"]["name"="${a}"]->.a;(${parts});out tags center 150;`;
}
async function overpass(q) {
  const errs = [];
  for (const u of OVERPASS) {
    try {
      const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) });
      const txt = await r.text();
      if (!r.ok) throw new Error('code ' + r.status);
      if (txt.trimStart()[0] !== '{') { // page d'erreur (XML/HTML) au lieu de JSON
        const msg = txt.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').match(/(runtime error[^.]*|timed out|too busy|rate_limited|parse error[^.]*)/i);
        throw new Error(msg ? msg[0].trim() : 'réponse illisible');
      }
      const j = JSON.parse(txt);
      if (j.remark && /error|timed out|out of memory/i.test(j.remark) && !(j.elements || []).length) throw new Error(j.remark.slice(0, 80));
      return j.elements || [];
    } catch (e) { errs.push(new URL(u).hostname + ': ' + e.message); await sleep(1500); }
  }
  throw new Error(errs.join(' | '));
}
function fromOsm(el, cfg) {
  const t = el.tags || {};
  const name = (t.name || '').trim();
  if (!name) return null;
  const low = name.toLowerCase();
  if (cfg.exclude.some((x) => x && low.includes(x.toLowerCase()))) return null;
  let cat = '';
  for (const k of ['amenity', 'shop', 'leisure', 'craft', 'office', 'tourism', 'healthcare']) {
    if (t[k]) { cat = CAT_FR[t[k]] || String(t[k]).replace(/_/g, ' '); if (cat === 'yes') cat = k; break; }
  }
  const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
  const p = {
    osm: el.type + '/' + el.id, name, category: cat,
    address: [street, t['addr:city']].filter(Boolean).join(', '),
    phone: t.phone || t['contact:phone'] || '',
    website: webUrl(t.website || t['contact:website'] || t.url),
    email: String(t.email || t['contact:email'] || '').split(';')[0].trim(),
    facebook: fbUrl(t.facebook || t['contact:facebook']),
    instagram: igUrl(t.instagram || t['contact:instagram']),
  };
  if (isSocial(p.website)) { // « site » qui est en fait une page sociale
    if (/facebook/i.test(p.website) && !p.facebook) p.facebook = p.website;
    if (/instagram/i.test(p.website) && !p.instagram) p.instagram = p.website;
    p.website = '';
  }
  const contactable = p.phone || p.website || p.email || p.facebook || p.instagram;
  if (!contactable && !cfg.includeNoContact) return null;
  return p;
}
function newProspect(base) {
  return {
    n: S.nextN++, status: 'nouveau', score: 0, analyzed: false, attempts: 0, analysis: null, drafts: null,
    notes: '', created: new Date().toISOString(), contactedAt: null, emailGuess: false, ...base,
  };
}
async function discover(n) {
  const cfg = S.settings;
  const combos = [];
  for (const g of Object.keys(GROUPS).filter((g) => cfg.groups.includes(g))) for (const a of cfg.areas) combos.push([g, a]);
  if (!combos.length) throw new Error('Aucune catégorie ou ville choisie (Réglages).');
  let found = 0;
  for (let i = 0; i < Math.min(combos.length, 4) && found < n && !RUN.stop; i++) {
    const [g, a] = combos[S.comboIdx % combos.length];
    S.comboIdx = (S.comboIdx + 1) % combos.length; save();
    log(`Recherche: ${g} — ${a}`);
    try {
      const els = await overpass(overpassQuery(a, GROUPS[g]));
      if (!els.length) log('Aucun résultat (vérifie le nom exact de la ville dans Réglages).');
      for (const el of els) {
        const p = fromOsm(el, cfg);
        if (!p || S.seen[p.osm]) continue;
        S.seen[p.osm] = 1;
        S.prospects.push(newProspect(p));
        found++;
      }
      save();
    } catch (e) {
      log('OpenStreetMap est indisponible en ce moment (' + e.message.slice(0, 160) + '). Réessaie dans quelques minutes, ou ajoute des prospects avec le bouton +.');
      break;
    }
    await sleep(1500);
  }
  return found;
}

/* ---------- Gemini ---------- */
const JSON_SHAPE = `{
  "resume": "2 phrases max: ce que fait l'entreprise et sa présence en ligne",
  "besoins_video": ["2 à 4 observations concrètes et vérifiables sur ses besoins vidéo/contenu"],
  "score": 0,
  "raison_score": "1 phrase",
  "angle": "l'accroche choisie, en 1 phrase",
  "canal_recommande": "courriel | messenger | instagram | telephone",
  "courriel": {"objet": "...", "corps": "..."},
  "dm": "message court pour Messenger/Instagram",
  "script_appel": "3 à 5 lignes pour un appel",
  "courriels_trouves": [],
  "reseaux": {"facebook": null, "instagram": null},
  "limites": "ce que tu n'as pas pu vérifier"
}`;
function buildSystem(cfg) {
  const p = cfg.profile;
  const adresse = cfg.vouvoiement ? 'vouvoie (vous)' : 'tutoie (tu)';
  return `Tu es l'assistant de prospection de ${p.business_name}, à Drummondville (Québec).

CE QU'ON VEND
${p.services}
Offre / angle commercial: ${p.offer}
Site: ${p.website}

TA TÂCHE
On te donne les données d'une entreprise locale. Tu évalues si elle est un bon prospect pour nos services vidéo/audio/contenu, puis tu rédiges des messages que le propriétaire de ${p.business_name} enverra LUI-MÊME à la main.

RÈGLES STRICTES
- Si un site web est fourni, consulte-le (et cherche sur le web si tu as cet outil) pour repérer: courriels affichés, liens Facebook/Instagram, présence de vidéo, activité récente. Si tu n'arrives pas à le consulter, écris-le dans "limites" et ne devine rien.
- N'invente JAMAIS un fait. Interdit d'écrire « j'ai vu votre dernière vidéo » ou de citer un produit, un événement ou un prix que tu n'as pas vérifié. En cas de doute, reste général ou mets null.
- "courriels_trouves": uniquement des adresses que tu as réellement vues affichées. Sinon liste vide.
- Messages écrits par le propriétaire (« je »), en français québécois naturel, ton: ${p.tone}. Tu ${adresse} le destinataire.
- Courriel: 90 à 140 mots, objet court et non vendeur. DM: 35 à 60 mots. Pas de « j'espère que ce message vous trouve bien », pas de flatterie générique, pas de jargon, pas de promesses chiffrées, pas de prix sauf si l'offre ci-dessus en mentionne un.
- Chaque message contient UNE idée concrète adaptée à CE commerce et UN seul appel à l'action léger (en discuter 10 minutes, envoyer un exemple, passer les voir).
- Le courriel se termine par la signature suivante, puis cette ligne: « Si ce n'est pas pertinent, répondez simplement « non merci » et je ne vous écrirai plus. »
Signature:
${p.signature}
- Score 0-100: 80+ = excellent fit (secteur visuel, peu ou pas de vidéo, entreprise active, facile à joindre); 50-79 = correct; moins de 50 = faible.
- "reseaux": une URL Facebook/Instagram seulement si elle apparaît dans les données ou ce que tu as consulté; sinon null.
- Réponds avec UN SEUL objet JSON valide, sans texte avant ou après, de cette forme:
${JSON_SHAPE}`;
}
function buildUser(p) {
  return "Données de l'entreprise:\n" + JSON.stringify({
    nom: p.name, categorie: p.category, adresse: p.address, telephone: p.phone, site_web: p.website || null,
    courriel_connu: p.email || null, facebook: p.facebook || null, instagram: p.instagram || null,
    notes_du_proprietaire: p.notes || '',
  }, null, 1);
}
function extractJson(text) {
  if (!text) throw new Error('réponse vide');
  text = text.replace(/^```(?:json)?|```$/gm, '').trim();
  let start = text.indexOf('{');
  while (start !== -1) {
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; }
      else if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) { try { return JSON.parse(text.slice(start, i + 1)); } catch (e) { break; } }
    }
    start = text.indexOf('{', start + 1);
  }
  throw new Error('aucun JSON valide dans la réponse');
}
async function gemini(system, user, tools) {
  const { geminiKey: key, model } = S.settings;
  if (!key || !model) throw fatal('Clé Gemini ou modèle manquant (Réglages).');
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: { temperature: 0.7, maxOutputTokens: 8192 },
  };
  if (tools) body.tools = [{ url_context: {} }, { google_search: {} }];
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(`${GEMINI}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body),
    });
    if (r.ok) {
      const j = await r.json();
      const text = ((j.candidates || [])[0]?.content?.parts || []).map((p) => p.text || '').join('');
      if (!text) throw new Error('Réponse vide' + (j.promptFeedback?.blockReason ? ' (' + j.promptFeedback.blockReason + ')' : ''));
      return text;
    }
    const e = await r.json().catch(() => ({}));
    const msg = e.error?.message || r.statusText;
    if (r.status === 429) {
      if (/PerDay|daily/i.test(JSON.stringify(e))) throw fatal('Quota quotidien Gemini atteint. Reprends demain.');
      const m = /"retryDelay":\s*"(\d+(?:\.\d+)?)s"/.exec(JSON.stringify(e));
      const wait = Math.min(90, (m ? parseFloat(m[1]) : 30) + 2);
      log(`Limite de vitesse atteinte, pause de ${Math.round(wait)} s…`);
      await sleep(wait * 1000);
      if (RUN.stop) throw fatal('Arrêté.');
      continue;
    }
    if (r.status === 403 || (r.status === 400 && /API key/i.test(msg))) throw fatal('Clé Gemini refusée: ' + msg);
    if (r.status >= 500) { await sleep(5000); continue; }
    const er = new Error(msg); er.status = r.status; throw er;
  }
  throw new Error('Gemini indisponible après plusieurs essais');
}
async function geminiJson(system, user) {
  if (S.settings.useTools) {
    try { return extractJson(await gemini(system, user, true)); }
    catch (e) { if (e.fatal) throw e; log('Outils web indisponibles ou réponse illisible, nouvel essai sans…'); }
  }
  return extractJson(await gemini(system, user, false));
}
function cleanResult(r) {
  let score = parseInt(r.score, 10); if (!(score >= 0)) score = 0; score = Math.min(100, score);
  const m = r.courriel || {};
  const emails = (r.courriels_trouves || []).map(String).filter((e) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(e));
  const socials = {};
  const rs = r.reseaux || {};
  if (typeof rs.facebook === 'string' && /^https?:\/\/.*facebook\.com/i.test(rs.facebook)) socials.facebook = rs.facebook;
  if (typeof rs.instagram === 'string' && /^https?:\/\/.*instagram\.com/i.test(rs.instagram)) socials.instagram = rs.instagram;
  return {
    score, emails, socials,
    drafts: { email_subject: String(m.objet || ''), email_body: String(m.corps || ''), dm: String(r.dm || ''), call_script: String(r.script_appel || '') },
    analysis: {
      resume: r.resume || '', besoins_video: (r.besoins_video || []).map(String).slice(0, 6), raison_score: r.raison_score || '',
      angle: r.angle || '', canal: r.canal_recommande || '', limites: r.limites || '',
    },
  };
}
async function analyzeProspect(p) {
  const r = cleanResult(await geminiJson(buildSystem(S.settings), buildUser(p)));
  Object.assign(p, { score: r.score, analysis: r.analysis, drafts: r.drafts, analyzed: true, analyzedAt: new Date().toISOString() });
  if (!p.email && r.emails[0]) { p.email = r.emails[0]; p.emailGuess = true; }
  if (!p.facebook && r.socials.facebook) p.facebook = r.socials.facebook;
  if (!p.instagram && r.socials.instagram) p.instagram = r.socials.instagram;
}
async function loadModels() {
  const key = S.settings.geminiKey;
  if (!key) throw new Error("Entre d'abord ta clé Gemini.");
  const r = await fetch(`${GEMINI}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
  if (!r.ok) throw new Error('Clé refusée ou service indisponible (' + r.status + ')');
  const list = ((await r.json()).models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => m.name.replace('models/', '')).filter((n) => /^gemini/.test(n));
  S.settings.models = list;
  if (!list.includes(S.settings.model)) S.settings.model = pickDefault(list);
  save();
  return list;
}
function pickDefault(list) {
  const ver = (n) => parseFloat((/(\d+(?:\.\d+)?)/.exec(n) || [0, 0])[1]);
  const flash = list.filter((n) => /flash/.test(n) && !/(lite|image|tts|live|audio|thinking|preview|exp|latest|robotics|computer)/.test(n));
  flash.sort((a, b) => ver(b) - ver(a));
  return flash[0] || list[0] || '';
}

/* ---------- exécution ---------- */
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen');
    else if (wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { /* non supporté */ }
}
document.addEventListener('visibilitychange', () => { if (RUN.active && document.visibilityState === 'visible') keepAwake(true); });

async function runBatch(n) {
  if (RUN.active) return;
  if (!S.settings.geminiKey || !S.settings.model) { toast('Ajoute ta clé Gemini dans Réglages'); location.hash = '#reglages'; return; }
  RUN.active = true; RUN.stop = false; RUN.log = []; paintRun(); keepAwake(true);
  let found = 0, done = 0;
  try {
    log('Début. Garde l\'écran allumé et l\'app ouverte.');
    found = await discover(n);
    const todo = S.prospects.filter((p) => !p.analyzed && p.attempts < 3).slice(0, n);
    log(`${found} nouveau(x) trouvé(s). Analyse de ${todo.length} prospect(s)…`);
    for (const p of todo) {
      if (RUN.stop) break;
      log('Analyse: ' + p.name);
      try { await analyzeProspect(p); done++; }
      catch (e) { log('Erreur: ' + e.message); if (e.fatal) break; p.attempts++; }
      save(); paintRun();
      await sleep(S.settings.delaySec * 1000);
    }
    log(RUN.stop ? 'Arrêté.' : `Terminé: ${done} analysé(s).`);
  } catch (e) { log('Erreur: ' + e.message); }
  finally {
    RUN.active = false; S.lastRun = { at: new Date().toISOString(), found, done }; save(); keepAwake(false); render();
  }
}
function paintRun() {
  const b = $('runbox');
  if (!RUN.active && !RUN.log.length) { b.innerHTML = ''; return; }
  b.innerHTML = `<div class="run">${RUN.active ? '⏳ En cours…' : 'Dernière exécution'}
    ${RUN.active ? '<button data-act="stop" style="margin-left:8px">Arrêter</button>' : '<button data-act="clearlog" style="margin-left:8px">Fermer</button>'}
    <div class="log">${h(RUN.log.join('\n'))}</div></div>`;
  const l = b.querySelector('.log'); if (l) l.scrollTop = l.scrollHeight;
}

/* ---------- vues ---------- */
const scoreCls = (s) => (s >= 80 ? 's-hi' : s >= 50 ? 's-mid' : 's-lo');
function counts() {
  const c = { en_attente: 0 }; STATUSES.forEach((s) => (c[s] = 0));
  S.prospects.forEach((p) => { c[p.status]++; if (!p.analyzed && p.attempts < 3) c.en_attente++; });
  return c;
}
function viewList(mode, q) {
  const c = counts();
  let items = S.prospects.slice();
  if (mode === 'todo') items = items.filter((p) => p.status === 'nouveau' && p.analyzed);
  else if (STATUSES.includes(mode)) items = items.filter((p) => p.status === mode);
  if (q) { const ql = q.toLowerCase(); items = items.filter((p) => (p.name + ' ' + p.category + ' ' + p.address).toLowerCase().includes(ql)); }
  items.sort((a, b) => b.score - a.score || b.n - a.n);
  const chip = (m, label) => `<a class="chip ${mode === m ? 'on' : ''}" href="#${m}">${label}</a>`;
  const noKey = !S.settings.geminiKey ? '<div class="warn">Pour commencer: va dans <a href="#reglages">Réglages</a> et ajoute ta clé Gemini gratuite.</div>' : '';
  const last = S.lastRun ? `<div class="mut">Dernière recherche: ${h(new Date(S.lastRun.at).toLocaleString('fr-CA'))} — ${S.lastRun.found} nouveaux, ${S.lastRun.done} analysés</div>` : '';
  return `${noKey}
  <div class="row"><h1>${mode === 'todo' ? 'À contacter' : 'Prospects'}</h1>
    <div class="row" style="gap:6px"><input type="number" id="runN" value="${S.settings.perRun}" min="1" max="50" style="width:72px" aria-label="Nombre">
    <button class="primary" data-act="run" ${RUN.active ? 'disabled' : ''}>Lancer</button></div></div>${last}
  <div class="chips">${chip('todo', `À contacter · ${S.prospects.filter((p) => p.status === 'nouveau' && p.analyzed).length}`)}
    ${STATUSES.slice(1).map((s) => chip(s, `${s[0].toUpperCase() + s.slice(1)} · ${c[s]}`)).join('')}
    ${c.en_attente ? `<span class="chip">⏳ ${c.en_attente} en attente d'analyse</span>` : ''}</div>
  <input id="q" placeholder="Rechercher…" value="${h(q || '')}" data-act-input="search">
  ${items.map((p) => `<a href="#p-${p.n}" style="color:inherit"><div class="card"><div class="row"><b>${h(p.name)}</b>
    ${p.analyzed ? `<span class="badge ${scoreCls(p.score)}">${p.score}</span>` : '<span class="badge">en attente</span>'}</div>
    <div class="mut">${h(p.category)}${p.address ? ' · ' + h(p.address) : ''}</div>
    ${p.analysis?.resume ? `<div style="margin-top:6px">${h(p.analysis.resume)}</div>` : ''}
    <div class="mut" style="margin-top:6px">${p.email ? '✉️ ' : ''}${p.facebook ? 'f ' : ''}${p.instagram ? '📷 ' : ''}${p.phone ? '📞 ' : ''}${p.status !== 'nouveau' ? '· ' + p.status : ''}</div></div></a>`).join('')
    || '<div class="card mut">Rien ici pour l\'instant. Appuie sur « Lancer » pour chercher et analyser des commerces.</div>'}`;
}
function viewDetail(n) {
  const p = S.prospects.find((x) => x.n === n);
  if (!p) return '<p>Prospect introuvable. <a href="#todo">Retour</a></p>';
  const a = p.analysis || {}, d = p.drafts || {};
  const msgr = messengerUrl(p.facebook);
  const mailto = p.email ? `mailto:${p.email}?subject=${encodeURIComponent(d.email_subject || '')}&body=${encodeURIComponent(d.email_body || '')}` : '';
  return `<a href="#todo" class="mut">← Retour</a>
  <div class="row"><h1>${h(p.name)}</h1>${p.analyzed ? `<span class="badge ${scoreCls(p.score)}">Score ${p.score}</span>` : ''}</div>
  <div class="mut">${h(p.category)}${p.address ? ' · ' + h(p.address) : ''}</div>
  <div class="btns">${p.website ? `<a class="btn" href="${h(p.website)}" target="_blank" rel="noopener">Site web</a>` : ''}
    ${p.phone ? `<a class="btn" href="tel:${h(p.phone)}">📞 ${h(p.phone)}</a>` : ''}
    ${p.facebook ? `<a class="btn" href="${h(p.facebook)}" target="_blank" rel="noopener">Facebook</a>` : ''}
    ${p.instagram ? `<a class="btn" href="${h(p.instagram)}" target="_blank" rel="noopener">Instagram</a>` : ''}
    <a class="btn" href="https://www.google.com/maps/search/${encodeURIComponent(p.name + ' ' + (p.address || 'Drummondville'))}" target="_blank" rel="noopener">Google Maps</a></div>
  ${!p.analyzed ? `<div class="card">⏳ Analyse en attente${p.attempts >= 3 ? ' (3 échecs — vérifie ta clé Gemini)' : ''}.
    <div class="btns"><button class="primary" data-act="reanalyze" data-n="${p.n}" ${RUN.active ? 'disabled' : ''}>Analyser maintenant</button></div></div>` : `
  <div class="card"><h2>Analyse</h2><div>${h(a.resume)}</div>
    ${a.besoins_video?.length ? `<ul>${a.besoins_video.map((b) => `<li>${h(b)}</li>`).join('')}</ul>` : ''}
    ${a.angle ? `<div><b>Angle:</b> ${h(a.angle)}</div>` : ''}${a.raison_score ? `<div class="mut">Score: ${h(a.raison_score)}</div>` : ''}
    ${a.canal ? `<div class="mut">Canal recommandé: ${h(a.canal)}</div>` : ''}${a.limites ? `<div class="mut">Limites: ${h(a.limites)}</div>` : ''}</div>
  <div class="card"><h2>✉️ Courriel</h2>
    ${p.email ? `<div class="mut">${h(p.email)}${p.emailGuess ? ' (trouvé par l\'IA — à vérifier)' : ''}</div>` : '<div class="mut">Aucun courriel trouvé.</div>'}
    <label for="es">Objet</label><input id="es" value="${h(d.email_subject)}">
    <label for="eb">Message</label><textarea id="eb" style="min-height:230px">${h(d.email_body)}</textarea>
    <div class="btns"><button data-act="copy" data-id="eb">Copier le message</button>
    ${mailto ? `<a class="btn primary" id="mailto" href="${h(mailto)}">Ouvrir dans mon courriel</a>` : ''}</div></div>
  <div class="card"><h2>💬 Messenger / Instagram</h2><textarea id="dm">${h(d.dm)}</textarea>
    <div class="btns"><button data-act="copy" data-id="dm">Copier le message</button>
    ${msgr ? `<a class="btn primary" href="${h(msgr)}" target="_blank" rel="noopener">Ouvrir Messenger</a>` : ''}
    ${p.instagram ? `<a class="btn primary" href="${h(p.instagram)}" target="_blank" rel="noopener">Ouvrir Instagram</a>` : ''}</div></div>
  <div class="card"><h2>📞 Appel</h2><textarea id="cs">${h(d.call_script)}</textarea></div>
  <div class="card"><h2>Notes</h2><textarea id="nt" style="min-height:70px">${h(p.notes)}</textarea>
    <div class="btns"><button class="primary" data-act="savedraft" data-n="${p.n}">Enregistrer</button>
    <button data-act="reanalyze" data-n="${p.n}" ${RUN.active ? 'disabled' : ''}>↻ Refaire l'analyse</button></div></div>`}
  <div class="card"><h2>Statut: ${h(p.status)}</h2><div class="btns">
    ${STATUSES.filter((s) => s !== p.status).map((s) => `<button data-act="status" data-n="${p.n}" data-s="${s}">${s === 'nouveau' ? 'Remettre à nouveau' : 'Marquer ' + s}</button>`).join('')}</div>
    ${p.contactedAt ? `<div class="mut">Contacté le ${h(new Date(p.contactedAt).toLocaleString('fr-CA'))}</div>` : ''}
    <div class="btns"><button data-act="delete" data-n="${p.n}" style="color:var(--bad)">Supprimer</button></div></div>`;
}
function viewAdd() {
  return `<h1>Ajouter un prospect</h1><p class="mut">Pour une entreprise trouvée ailleurs. Elle est analysée tout de suite.</p>
  <div class="card"><label>Nom *</label><input id="a_name"><label>Type d'entreprise</label><input id="a_cat" placeholder="ex.: salon de coiffure">
  <div class="grid2"><div><label>Site web</label><input id="a_web" placeholder="https://"></div><div><label>Téléphone</label><input id="a_tel"></div>
  <div><label>Page Facebook</label><input id="a_fb"></div><div><label>Instagram</label><input id="a_ig"></div></div>
  <label>Notes</label><textarea id="a_nt" style="min-height:80px"></textarea>
  <div class="btns"><button class="primary" data-act="add">Ajouter et analyser</button></div></div>`;
}
function viewSettings() {
  const s = S.settings, p = s.profile;
  const ck = (id, v, label) => `<label class="ck"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}> ${label}</label>`;
  return `<h1>Réglages</h1>
  <div class="card"><h2>1. Clé Gemini (gratuite)</h2>
    <p class="mut">Va sur <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>, connecte-toi avec ton compte Google, crée une clé et colle-la ici. Elle reste sur ton téléphone.</p>
    <input id="s_key" type="password" value="${h(s.geminiKey)}" placeholder="AIza…" autocomplete="off">
    <div class="btns"><button data-act="testkey">Tester la clé et charger les modèles</button></div>
    <label for="s_model">Modèle</label>
    <select id="s_model">${(s.models.length ? s.models : [s.model]).filter(Boolean).map((m) => `<option ${m === s.model ? 'selected' : ''}>${h(m)}</option>`).join('') || '<option value="">(teste la clé d\'abord)</option>'}</select>
    ${ck('s_tools', s.useTools, "Laisser l'IA consulter le site web du commerce et chercher sur le web (meilleur, mais plus lent et soumis aux limites gratuites)")}</div>
  <div class="card"><h2>2. Ton entreprise</h2>
    <label>Nom</label><input id="p_business_name" value="${h(p.business_name)}">
    <label>Site web</label><input id="p_website" value="${h(p.website)}">
    <label>Services offerts</label><textarea id="p_services">${h(p.services)}</textarea>
    <label>Offre / angle commercial</label><textarea id="p_offer">${h(p.offer)}</textarea>
    <label>Ton des messages</label><textarea id="p_tone" style="min-height:60px">${h(p.tone)}</textarea>
    <label>Signature (ton nom, ton numéro)</label><textarea id="p_signature" style="min-height:90px">${h(p.signature)}</textarea>
    ${ck('s_vous', s.vouvoiement, 'Vouvoyer les prospects')}</div>
  <div class="card"><h2>3. Recherche</h2>
    <div class="grid2"><div><label>Prospects par lancement</label><input type="number" id="s_per" value="${s.perRun}" min="1" max="50"></div>
    <div><label>Pause entre analyses (sec)</label><input type="number" id="s_delay" value="${s.delaySec}" min="2" max="60"></div></div>
    <label>Villes (une par ligne, nom exact comme sur OpenStreetMap)</label><textarea id="s_areas" style="min-height:70px">${h(s.areas.join('\n'))}</textarea>
    <label>Catégories</label>${Object.keys(GROUPS).map((g, i) => ck('g_' + i, s.groups.includes(g), h(g))).join('')}
    ${ck('s_nocontact', s.includeNoContact, 'Inclure les commerces sans aucune coordonnée')}
    <label>Noms à ignorer (chaînes)</label><textarea id="s_excl" style="min-height:100px">${h(s.exclude.join('\n'))}</textarea></div>
  <div class="btns"><button class="primary" data-act="savesettings">Enregistrer</button></div>
  <div class="card"><h2>Sauvegarde</h2><p class="mut">Tes données sont dans ce navigateur. Exporte une copie de temps en temps.</p>
    <div class="btns"><button data-act="export">Exporter</button><label class="btn" style="margin:0">Importer<input type="file" id="imp" accept=".json" hidden></label></div></div>`;
}

/* ---------- rendu et événements ---------- */
let curMode = 'todo', curQ = '';
function render() {
  const hash = location.hash.replace('#', '') || 'todo';
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('on', a.dataset.nav === hash.split('-')[0] || (a.dataset.nav === 'todo' && (STATUSES.includes(hash)))));
  let html;
  if (hash.startsWith('p-')) html = viewDetail(parseInt(hash.slice(2), 10));
  else if (hash === 'ajouter') html = viewAdd();
  else if (hash === 'reglages') html = viewSettings();
  else { curMode = hash === 'tous' ? 'tous' : hash; html = viewList(curMode, curQ); }
  $('app').innerHTML = html;
  paintRun();
}
window.addEventListener('hashchange', () => { curQ = ''; render(); window.scrollTo(0, 0); });

const val = (id) => ($(id) ? $(id).value : '');
document.addEventListener('input', (e) => {
  if (e.target.id === 'q') { curQ = e.target.value; const pos = curQ.length; render(); const q = $('q'); q.focus(); q.setSelectionRange(pos, pos); }
});
document.addEventListener('change', async (e) => {
  if (e.target.id !== 'imp' || !e.target.files[0]) return;
  try {
    const data = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(data.prospects)) throw new Error('fichier invalide');
    S = { ...defaults(), ...data }; save(); toast('Importé ✓'); render();
  } catch (err) { toast('Import impossible: ' + err.message); }
});
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act, n = parseInt(b.dataset.n, 10);
  const p = S.prospects.find((x) => x.n === n);
  if (act === 'run') { const k = Math.max(1, Math.min(50, parseInt(val('runN'), 10) || S.settings.perRun)); runBatch(k); }
  else if (act === 'stop') { RUN.stop = true; }
  else if (act === 'clearlog') { RUN.log = []; paintRun(); }
  else if (act === 'copy') {
    try { await navigator.clipboard.writeText(val(b.dataset.id)); toast('Copié ✓'); } catch (err) { const t = $(b.dataset.id); t.select(); toast('Sélectionné: copie manuellement'); }
  }
  else if (act === 'status' && p) {
    p.status = b.dataset.s; if (p.status === 'contacté') p.contactedAt = new Date().toISOString();
    save(); if (p.status === 'contacté' || p.status === 'rejeté') location.hash = '#todo'; else render();
  }
  else if (act === 'savedraft' && p) {
    Object.assign(p.drafts, { email_subject: val('es'), email_body: val('eb'), dm: val('dm'), call_script: val('cs') });
    p.notes = val('nt'); save(); toast('Enregistré ✓'); render();
  }
  else if (act === 'delete' && p) { if (confirm('Supprimer ce prospect?')) { S.prospects = S.prospects.filter((x) => x !== p); save(); location.hash = '#todo'; } }
  else if (act === 'reanalyze' && p) {
    if (RUN.active) return;
    RUN.active = true; RUN.stop = false; RUN.log = []; keepAwake(true); log('Analyse: ' + p.name); render();
    try { await analyzeProspect(p); log('Terminé.'); } catch (err) { log('Erreur: ' + err.message); p.attempts++; }
    RUN.active = false; save(); keepAwake(false); render();
  }
  else if (act === 'add') {
    const name = val('a_name').trim(); if (!name) { toast('Le nom est requis'); return; }
    const np = newProspect({ osm: 'man:' + Date.now(), name, category: val('a_cat').trim(), phone: val('a_tel').trim(), website: webUrl(val('a_web')),
      facebook: fbUrl(val('a_fb')), instagram: igUrl(val('a_ig')), email: '', address: '', notes: val('a_nt').trim() });
    S.prospects.push(np); S.seen[np.osm] = 1; save(); location.hash = '#p-' + np.n;
    if (S.settings.geminiKey && !RUN.active) { RUN.active = true; RUN.stop = false; RUN.log = []; keepAwake(true); log('Analyse: ' + np.name); render();
      try { await analyzeProspect(np); log('Terminé.'); } catch (err) { log('Erreur: ' + err.message); np.attempts++; }
      RUN.active = false; save(); keepAwake(false); render(); }
  }
  else if (act === 'testkey') {
    S.settings.geminiKey = val('s_key').trim(); save();
    b.disabled = true; b.textContent = 'Test en cours…';
    try { const l = await loadModels(); toast(`Clé valide ✓ (${l.length} modèles)`); } catch (err) { toast(err.message); }
    render();
  }
  else if (act === 'savesettings') {
    const s = S.settings;
    s.geminiKey = val('s_key').trim(); s.model = val('s_model') || s.model; s.useTools = $('s_tools').checked; s.vouvoiement = $('s_vous').checked;
    s.perRun = Math.max(1, Math.min(50, parseInt(val('s_per'), 10) || 10)); s.delaySec = Math.max(2, Math.min(60, parseInt(val('s_delay'), 10) || 8));
    s.areas = lines(val('s_areas')); s.exclude = lines(val('s_excl')); s.includeNoContact = $('s_nocontact').checked;
    s.groups = Object.keys(GROUPS).filter((g, i) => $('g_' + i).checked);
    for (const k of Object.keys(s.profile)) if ($('p_' + k)) s.profile[k] = val('p_' + k).trim();
    save(); toast('Réglages enregistrés ✓');
  }
  else if (act === 'export') {
    const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'prospection-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
  }
});

if (typeof window !== 'undefined') window.PN = { get S() { return S; }, runBatch, extractJson, overpassQuery, fromOsm, cleanResult, pickDefault, messengerUrl, RUN };
render();
