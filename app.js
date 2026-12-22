'use strict';
/* Prospection de nuit — version mobile gratuite.
   Commerces: OpenStreetMap (Overpass). IA: Gemini (palier gratuit). Données: sur ton téléphone. */

const APP_VERSION = '3.0.0', APP_DATE = '2026-12-22';
const KEY = 'pn_data_v1';
const OVERPASS = [
  'https://overpass-api.de/api/interpreter', 'https://lz4.overpass-api.de/api/interpreter', 'https://z.overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.openstreetmap.fr/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
const STATUSES = ['nouveau', 'contacté', 'répondu', 'client', 'rejeté'];
const PIPE = ['nouveau', 'contacté', 'répondu', 'client'];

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
const TONES = {
  chaleureux: 'chaleureux et personnel',
  direct: 'direct et efficace: va droit au but, sans détour',
  court: 'très court: courriel de 60 à 80 mots, DM de 25 à 40 mots',
  decontracte: 'décontracté et léger, avec un brin d\'humour sobre',
};

function defaults() {
  return {
    settings: {
      geminiKey: '', model: '', models: [], useTools: false, autoModel: true, perRun: 10, delaySec: 12, dailyGoal: 5,
      includeNoContact: false, newDays: 180, autoDeep: true, webModel: '', tone: 'chaleureux',
      areas: ['Drummondville'], groups: Object.keys(GROUPS), exclude: EXCLUDE, vouvoiement: true,
      profile: {
        business_name: 'Studio RDP', website: 'https://www.lamaisonrdp.com',
        pitch: "On fait du montage vidéo, des Reels et du contenu web pour les entreprises d'ici.",
        services: 'Enregistrement (studio audio), montage vidéo, création de Reels et contenu web pour les entreprises et créateurs de Drummondville.',
        offer: "Offre d'entrée: un premier Reel ou une capsule vidéo à prix d'essai (à ajuster).",
        tone: 'Chaleureux, direct, humain, québécois naturel. Pas de jargon marketing.',
      },
    },
    prospects: [], seen: {}, comboIdx: 0, nextN: 1, lastRun: null, agents: [], activeAgent: '',
  };
}
function normalize(s) {
  const d = defaults();
  return { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}), profile: { ...d.settings.profile, ...((s.settings || {}).profile || {}) } } };
}
function loadState() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { /* ignore */ }
  return normalize(s);
}
let S = loadState();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Stockage plein: exporte une sauvegarde (Réglages)'); }
}

/* ---------- utilitaires ---------- */
const $ = (id) => document.getElementById(id);
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lines = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
const wc = (s) => (String(s || '').trim() ? String(s).trim().split(/\s+/).length : 0);
const ver = (n) => parseFloat((/(\d+(?:\.\d+)?)/.exec(n) || [0, 0])[1]);
let toastT;
function toast(msg, ms = 2400) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
const RUN = { active: false, stop: false, log: [], total: 0, done: 0, label: '' };
function log(m) { RUN.log.push(new Date().toLocaleTimeString('fr-CA') + ' ' + m); if (RUN.log.length > 80) RUN.log.shift(); paintRun(); }
async function sleep(ms) { const end = Date.now() + ms; while (Date.now() < end && !RUN.stop) await new Promise((r) => setTimeout(r, 250)); }
function fatal(msg, modelIssue) { const e = new Error(msg); e.fatal = true; e.modelIssue = !!modelIssue; return e; }
const FB_BAD = ['sharer', 'sharer.php', 'share', 'share.php', 'dialog', 'tr', 'plugins', 'login', 'login.php', 'groups', 'events', 'watch', 'hashtag', 'search', 'policies', 'policy.php', 'privacy', 'help', 'photo', 'photo.php', 'photos', 'reel', 'story.php', 'marketplace', 'home.php', 'l.php', 'business', 'legal', 'permalink.php', 'wix', 'wordpress', 'squarespace', 'shopify'];
const IG_BAD = ['p', 'reel', 'reels', 'explore', 'stories', 'accounts', 'tv', 'direct', 'about', 'legal', 'privacy', 'developer', 'web', 'share', 'popular', 'wix', 'wordpressdotcom', 'squarespace', 'shopify'];
function igHandle(v) {
  v = String(v || '').trim();
  const m = /(?:instagram\.com|ig\.me\/m)\/([^/?#\s]+)/i.exec(v);
  if (!m && /[/:]/.test(v)) return '';
  const x = (m ? m[1] : v).replace(/^@/, '');
  return /^[a-z0-9._]{1,30}$/i.test(x) && !IG_BAD.includes(x.toLowerCase()) ? x : '';
}
function igUrl(v) { const x = igHandle(v); return x ? 'https://www.instagram.com/' + x + '/' : ''; }
function igDmUrl(v) { const x = igHandle(v); return x ? 'https://ig.me/m/' + x : ''; }
function fbUrl(v) {
  v = String(v || '').trim(); if (!v) return '';
  const m = /(?:facebook\.com|fb\.com|m\.me)\/([^\s"'<>)\]]+)/i.exec(v);
  if (!m) return /^@?[\p{L}0-9.\-]{3,}$/u.test(v) ? 'https://www.facebook.com/' + v.replace(/^@/, '') : '';
  const path = m[1], seg = path.split(/[/?#]/).filter(Boolean);
  if (!seg.length || FB_BAD.includes(seg[0].toLowerCase())) return '';
  if (/^profile\.php/i.test(seg[0])) { const id = /[?&]id=(\d+)/.exec(path); return id ? 'https://www.facebook.com/profile.php?id=' + id[1] : ''; }
  const keep = ['pages', 'people', 'p'].includes(seg[0].toLowerCase()) ? path.split(/[?#]/)[0].replace(/\/$/, '') : seg[0];
  return 'https://www.facebook.com/' + keep;
}
const plain = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const normName = (x) => plain(x).replace(/drummondville|\binc\b|\bltee\b/g, '').replace(/[^a-z0-9]/g, '');
const GENERIC = ['les', 'des', 'the', 'and', 'chez', 'aux', 'drummondville', 'inc', 'ltee', 'restaurant', 'salon', 'cafe', 'coiffure', 'garage', 'centre', 'clinique', 'boutique', 'studio', 'resto', 'bar', 'quebec'];
// Le nom du compte ressemble-t-il au nom du commerce?
function looksLike(name, url) {
  const acc = plain(decodeURIComponent(String(url).replace(/^https?:\/\/[^/]+\//, ''))).replace(/[^a-z0-9]/g, '');
  const full = normName(name);
  if (!acc || !full) return false;
  if (acc.includes(full) || (acc.length >= 4 && full.includes(acc.replace('drummondville', '')) && acc.replace('drummondville', '').length >= 4)) return true;
  return plain(name).split(/[^a-z0-9]+/).some((w) => w.length >= 4 && !GENERIC.includes(w) && acc.includes(w));
}
function webUrl(v) { v = String(v || '').trim(); if (!v) return ''; return v.startsWith('http') ? v : 'https://' + v; }
function messengerUrl(fb) {
  if (!fb) return '';
  const p = fb.replace(/^https?:\/\/[^/]+\//, '').split(/[/?#]/)[0];
  return !p || ['profile.php', 'pages', 'people', 'p'].includes(p) ? fb : 'https://m.me/' + p;
}
function isSocial(u) { return /facebook\.com|instagram\.com|tiktok\.com|linkedin\.com/i.test(u || ''); }
function hue(s) { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) % 360; return x; }
function initials(s) { const w = String(s).replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/); return ((w[0] || '?')[0] + (w[1] ? w[1][0] : '')).toUpperCase(); }
function shortAddr(a) { return String(a || '').split(',')[0]; }

const ICONS = {
  home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  mail: '<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>',
  msg: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
  insta: '<rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/>',
  globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  back: '<polyline points="15 18 9 12 15 6"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m5 0V4a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2v2"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
};
const ic = (n, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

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
      if (txt.trimStart()[0] !== '{') {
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
function fromOsm(el, cfg, allowNoContact = false) {
  const t = el.tags || {};
  const name = (t.name || '').trim();
  if (!name) return null;
  const low = name.toLowerCase();
  if (cfg.exclude.some((x) => x && low.includes(x.toLowerCase()))) return null;
  let cat = '';
  for (const k of ['amenity', 'shop', 'leisure', 'craft', 'office', 'tourism', 'healthcare']) {
    const tv = [t[k], t['construction:' + k], t['proposed:' + k]].find((x) => x && x !== 'construction' && x !== 'vacant');
    if (tv) { cat = CAT_FR[tv] || String(tv).replace(/_/g, ' '); if (cat === 'yes') cat = k; break; }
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
  if (isSocial(p.website)) {
    if (/facebook/i.test(p.website) && !p.facebook) p.facebook = fbUrl(p.website);
    if (/instagram/i.test(p.website) && !p.instagram) p.instagram = igUrl(p.website);
    p.website = '';
  }
  const contactable = p.phone || p.website || p.email || p.facebook || p.instagram;
  if (!contactable && !cfg.includeNoContact && !allowNoContact) return null;
  return p;
}

/* ---------- messages « modèle » (fonctionne sans IA) et score estimé ---------- */
const HOOKS = [
  [/caf[eé]|restaurant|bar\b|pub|brasserie|boulanger|p[aâ]tisserie|cr[eè]merie|traiteur|restauration|biergarten/i, "un Reel de 20 secondes qui fait saliver: l'ambiance, vos plats signature, l'équipe en action"],
  [/coiff|beaut|esth[eé]t|spa|massage|tatou|ongle|barbier|cosm[eé]t|sauna/i, 'un Reel « avant / après » qui montre votre travail et donne envie de réserver'],
  [/entra[iî]nement|fitness|yoga|danse|sport|gym|crossfit|pilates|boxe/i, "un Reel d'une séance qui donne le goût de s'inscrire dès cette semaine"],
  [/auto|garage|carross|concession|pneu|m[eé]canique/i, 'une courte vidéo qui présente votre atelier et vos services (ou un véhicule vedette)'],
  [/immobil|courtier/i, 'une visite vidéo verticale de vos propriétés, idéale pour Instagram et Facebook'],
  [/h[oô]tel|motel|auberge|g[iî]te|salle|[eé]v[eé]nement|th[eé][aâ]tre|mus[eé]e|galerie|attraction|nightclub/i, "une vidéo qui fait vivre l'expérience du lieu avant même d'y mettre les pieds"],
  [/clinique|dent|m[eé]dic|v[eé]t[eé]rin|chiro|optom|physio|sant[eé]/i, "une courte capsule qui présente l'équipe et rassure les nouveaux clients"],
  [/construc|entrepren|paysag|menuis|plomb|[eé]lectric|toit|r[eé]no|m[eé]tier|artisan/i, 'une vidéo de chantier « avant / après » qui prouve la qualité de votre travail'],
  [/magasin|boutique|v[eê]tement|fleur|bijou|meuble|d[eé]co|librairie|shop/i, "un Reel qui met en valeur vos nouveautés et l'ambiance de votre boutique"],
];
const DEFAULT_HOOK = 'un court Reel qui présente ce qui vous distingue de vos concurrents';
function hookFor(p) {
  const txt = `${p.category || ''} ${p.name || ''}`;
  const m = HOOKS.find(([re]) => re.test(txt));
  return { hook: m ? m[1] : DEFAULT_HOOK, matched: !!m };
}
function heuristicScore(p) {
  let s = 48;
  if (hookFor(p).matched) s += 10;
  if (p.facebook || p.instagram) s += 8;
  if (p.phone) s += 5;
  if (p.email) s += 5;
  if (!p.website) s += 6;
  s += { ouvre_bientot: 16, recent: 12, carte: 4 }[p.newKind] || 0;
  return Math.max(20, Math.min(p.newKind ? 88 : 78, s));
}
const DEFAULT_AGENT = { name: 'Alexandre Laforce', role: 'Studio RDP', email: 'info@lamaisonrdp.com', phone: '', website: 'www.lamaisonrdp.com' };
const LEGACY_SIG = 'Prénom Nom\nLa Maison RDP\n819 000-0000\nwww.lamaisonrdp.com';
function uid(pfx) { return pfx + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function buildSig(a) { return [a.name, a.role, a.phone, a.email, a.website].map((x) => String(x || '').trim()).filter(Boolean).join('\n'); }
function agentLabel(a) { return a.role ? `${a.name} ${/^[aeiouyhéèêàâîôû]/i.test(a.role) ? "d'" : 'de '}${a.role}` : a.name; }
function activeAgent() { return S.agents.find((a) => a.id === S.activeAgent) || S.agents[0]; }
function agentOf(p) { return S.agents.find((a) => a.id === p.agentId) || activeAgent(); }
function localDrafts(p, cfg = S.settings, agent = agentOf(p)) {
  const pf = cfg.profile, v = cfg.vouvoiement;
  const T = (a, b) => (v ? a : b);
  const hk = hookFor(p).hook.replace(/vous|votre|vos/g, (m) => (v ? m : { vous: 'te', votre: 'ton', vos: 'tes' }[m]));
  const who = agentLabel(agent);
  const intro = `Je suis ${who}, ici à Drummondville. ${pf.pitch}`.trim();
  const nl = p.newKind === 'ouvre_bientot' ? `J'ai vu que ${p.name} s'apprête à ouvrir: félicitations pour le projet!` : p.newKind === 'recent' ? `J'ai vu que ${p.name} a ouvert récemment: félicitations!` : '';
  const email_body = `Bonjour,

${intro}

${nl ? nl + ' Les premières semaines sont le meilleur moment pour se faire connaître.\n\n' : ''}En découvrant ${p.name}, je me suis dit qu'${hk} pourrait vraiment ${T('vous démarquer', 'te démarquer')}.

${T('Seriez-vous ouvert', 'Serais-tu ouvert')} à en discuter 10 minutes cette semaine? ${T('Je peux aussi vous envoyer', "Je peux aussi t'envoyer")} un petit exemple avant.

${agent.signature}

${T('Si ce n\'est pas pertinent, répondez simplement « non merci » et je ne vous écrirai plus.', 'Si ce n\'est pas pertinent, réponds simplement « non merci » et je ne t\'écrirai plus.')}`;
  const dm = `Bonjour! Je suis ${who}, ici à Drummondville. ${nl || `J'ai découvert ${p.name}.`} Je pense qu'${hk} pourrait ${T('vous', 'te')} faire beaucoup de bien. ${T('Ça vous dirait que je vous envoie', "Ça te dirait que je t'envoie")} un petit exemple?`;
  const call_script = `1. « Bonjour, ici ${who}, à Drummondville. ${T('Je vous dérange 30 secondes?', 'Je te dérange 30 secondes?')} »
2. « ${nl || `J'ai découvert ${p.name}.`} Je pensais à ${hk}. »
3. « ${T('Ça vous intéresserait que je vous envoie', "Ça t'intéresserait que je t'envoie")} un exemple par courriel ou Messenger? »
4. Si non: « Aucun problème, bonne journée! » — Si oui: noter son courriel et mettre le prospect à « contacté ».`;
  return { email_subject: `Un Reel pour ${p.name}?`, email_body, dm, call_script, source: 'modele', at: new Date().toISOString() };
}
function newProspect(base) {
  const p = {
    n: S.nextN++, agentId: activeAgent().id, status: 'nouveau', score: 0, ai: false, attempts: 0, analysis: null, drafts: null,
    notes: '', created: new Date().toISOString(), contactedAt: null, emailGuess: false, ...base,
  };
  p.drafts = localDrafts(p);
  p.score = heuristicScore(p);
  return p;
}
// Migration: prospecteur par défaut, « Studio RDP », messages modèle pour les anciennes données
function migrate() {
  const pf = S.settings.profile;
  if (pf.business_name === 'La Maison RDP') pf.business_name = 'Studio RDP';
  let oldSigs = [];
  if (!S.agents || !S.agents.length) {
    const legacy = String(pf.signature || '').trim();
    const a = { id: uid('a_'), ...DEFAULT_AGENT };
    a.signature = legacy && !/Prénom Nom/.test(legacy) ? legacy.replace(/La Maison RDP/g, 'Studio RDP') : buildSig(a);
    S.agents = [a]; S.activeAgent = a.id;
    oldSigs = [LEGACY_SIG, legacy].filter(Boolean);
  }
  if (!S.agents.some((x) => x.id === S.activeAgent)) S.activeAgent = S.agents[0].id;
  const first = S.agents[0].id;
  S.prospects.forEach((p) => {
    if (!p.agentId) p.agentId = first;
    if (p.ai === undefined) p.ai = !!p.analyzed;
    if (!p.drafts) { p.drafts = localDrafts(p); if (!p.ai) p.score = heuristicScore(p); return; }
    if (oldSigs.length) {
      if (p.drafts.source === 'modele' && !p.drafts.edited) { p.drafts = localDrafts(p); return; }
      for (const sg of oldSigs) if (p.drafts.email_body && p.drafts.email_body.includes(sg)) p.drafts.email_body = p.drafts.email_body.replace(sg, agentOf(p).signature);
    }
    ['email_subject', 'email_body', 'dm', 'call_script'].forEach((k) => { if (p.drafts[k]) p.drafts[k] = p.drafts[k].replace(/La Maison RDP/g, 'Studio RDP'); });
  });
}
migrate();
save();

const RANK = { nouveau: 0, rejeté: 1, contacté: 2, répondu: 3, client: 4 };
const nameKey = (p) => String(p.name || '').toLowerCase().replace(/[^a-z0-9]/g, '') + '|' + String(p.phone || '').replace(/\D/g, '');
/* Fusionne un fichier exporté par un autre prospecteur: ajoute ses nouveaux prospects et
   garde, pour les doublons, le statut le plus avancé (donc « déjà contacté » l'emporte). */
function mergeData(raw) {
  const d = normalize(raw), idMap = {};
  for (const a of d.agents || []) {
    const same = S.agents.find((x) => x.id === a.id)
      || S.agents.find((x) => x.name.trim().toLowerCase() === a.name.trim().toLowerCase() && (x.email || '').toLowerCase() === (a.email || '').toLowerCase());
    if (same) idMap[a.id] = same.id; else { S.agents.push({ ...a }); idMap[a.id] = a.id; }
  }
  const byOsm = new Map(S.prospects.map((p) => [p.osm, p])), byKey = new Map(S.prospects.map((p) => [nameKey(p), p]));
  let added = 0, upd = 0;
  for (const ip of d.prospects) {
    const aid = idMap[ip.agentId] || ip.agentId;
    const lp = byOsm.get(ip.osm) || byKey.get(nameKey(ip));
    if (!lp) {
      const np = { ...ip, n: S.nextN++, agentId: aid };
      S.prospects.push(np); byOsm.set(np.osm, np); byKey.set(nameKey(np), np); S.seen[np.osm] = 1; added++;
    } else if ((RANK[ip.status] || 0) > (RANK[lp.status] || 0)) {
      Object.assign(lp, { status: ip.status, contactedAt: ip.contactedAt || lp.contactedAt, contactedBy: ip.contactedBy || lp.contactedBy, agentId: aid || lp.agentId });
      if (ip.notes && ip.notes !== lp.notes) lp.notes = [lp.notes, ip.notes].filter(Boolean).join('\n— ');
      upd++;
    }
  }
  Object.keys(d.seen || {}).forEach((k) => { S.seen[k] = 1; });
  return { added, upd };
}
function swapAgent(p, id) {
  const oldA = agentOf(p), nw = S.agents.find((x) => x.id === id);
  if (!p || !nw || nw.id === oldA.id) return;
  p.agentId = id;
  const dr = p.drafts;
  if (dr && dr.source === 'modele' && !dr.edited) p.drafts = localDrafts(p);
  else if (dr && dr.email_body && dr.email_body.includes(oldA.signature)) dr.email_body = dr.email_body.replace(oldA.signature, nw.signature);
  else toast('Pense à changer la signature dans le courriel', 3500);
  save(); render();
}
function refreshAgentDrafts(a, oldSig) {
  let n = 0;
  S.prospects.filter((p) => p.agentId === a.id && p.status === 'nouveau').forEach((p) => {
    const dr = p.drafts;
    if (!dr) return;
    if (dr.source === 'modele' && !dr.edited) { p.drafts = localDrafts(p); n++; }
    else if (oldSig && dr.email_body && dr.email_body.includes(oldSig)) { dr.email_body = dr.email_body.replace(oldSig, a.signature); n++; }
  });
  return n;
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
        if (S.prospects.some((x) => normName(x.name) && normName(x.name) === normName(p.name) && (!x.address || !p.address || x.address === p.address))) continue;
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
const MSG_SHAPE = `{
  "courriel": {"objet": "...", "corps": "..."},
  "dm": "message court pour Messenger/Instagram",
  "script_appel": "3 à 5 lignes pour un appel",
  "angle": "l'idée concrète retenue, en 1 phrase"
}`;
function rulesBlock(cfg, agent) {
  const p = cfg.profile;
  const adresse = cfg.vouvoiement ? 'vouvoie (vous)' : 'tutoie (tu)';
  return `CE QU'ON VEND
${p.services}
Ce qu'on dit en une phrase: ${p.pitch}
Offre / angle commercial: ${p.offer}
Site: ${p.website}

RÈGLES D'ÉCRITURE
- Les messages sont écrits par ${agentLabel(agent)} (« je »), en français québécois naturel, style: ${p.tone}. Tu ${adresse} le destinataire.
- N'invente JAMAIS un fait. Interdit d'écrire « j'ai vu votre dernière vidéo » ou de citer un produit, un événement ou un prix que tu n'as pas vérifié. Reste concret mais honnête: décris une IDÉE de vidéo adaptée à CE type de commerce, pas un constat inventé.
- Courriel: 90 à 140 mots, objet court et non vendeur. DM: 35 à 60 mots. Pas de « j'espère que ce message vous trouve bien », pas de flatterie générique, pas de jargon, pas de promesses chiffrées, pas de prix sauf si l'offre ci-dessus en mentionne un.
- Chaque message contient UNE idée concrète adaptée à CE commerce (en citant son nom) et UN seul appel à l'action léger (en discuter 10 minutes, envoyer un exemple, passer les voir).
- Le courriel se termine par la signature suivante, puis cette ligne: « Si ce n'est pas pertinent, répondez simplement « non merci » et je ne vous écrirai plus. »
Signature:
${agent.signature}`;
}
function buildSystem(cfg, web, agent) {
  return `Tu es l'assistant de prospection de ${cfg.profile.business_name}, à Drummondville (Québec).

TA TÂCHE
On te donne les données d'une entreprise locale. Tu évalues si elle est un bon prospect pour nos services vidéo/audio/contenu, puis tu rédiges les messages d'approche que ${agent.name} enverra personnellement, à la main.

${rulesBlock(cfg, agent)}
- ${web ? "Consulte le site web fourni (et cherche sur le web) pour repérer courriels affichés, liens Facebook/Instagram, présence de vidéo, activité récente. Si tu n'arrives pas à le consulter, écris-le dans \"limites\"." : "Tu n'as PAS accès au web: base-toi uniquement sur les données fournies, et écris dans \"limites\" ce que tu n'as pas pu vérifier."}
- "courriels_trouves": uniquement des adresses réellement vues. Sinon liste vide.
- Score 0-100: 80+ = excellent fit (secteur visuel, peu ou pas de vidéo, entreprise active, facile à joindre); 50-79 = correct; moins de 50 = faible.
- "reseaux": une URL Facebook/Instagram seulement si elle apparaît dans les données ou ce que tu as consulté; sinon null.
- Réponds avec UN SEUL objet JSON valide, sans texte avant ou après, de cette forme:
${JSON_SHAPE}`;
}
function buildMsgSystem(cfg, opts, agent) {
  const tone = TONES[opts.tone] || TONES.chaleureux;
  return `Tu rédiges des messages d'approche personnalisés pour ${cfg.profile.business_name}, à Drummondville (Québec). ${agent.name} les enverra lui-même à la main.

${rulesBlock(cfg, agent)}
- Ton demandé pour CE message: ${tone}.
${opts.instruction ? `- Consigne spéciale du propriétaire (prioritaire): ${opts.instruction}\n` : ''}- Réponds avec UN SEUL objet JSON valide, sans texte avant ou après, de cette forme:
${MSG_SHAPE}`;
}
function prospectData(p) {
  return {
    nom: p.name, categorie: p.category, adresse: p.address, telephone: p.phone, site_web: p.website || null,
    courriel_connu: p.email || null, facebook: p.facebook || null, instagram: p.instagram || null,
    notes_du_proprietaire: p.notes || '',
    nouveaute: ['ouvre_bientot', 'recent'].includes(p.newKind) ? {
      statut: p.newKind === 'recent' ? 'ouvert récemment' : 'ouvre bientôt', date: p.newDate || null, indice: p.newNote || '',
      consigne: "Tu peux féliciter pour l'ouverture et proposer du contenu de lancement. N'affirme aucune date ni autre détail.",
    } : undefined,
    analyse_precedente: p.ai && p.analysis ? { resume: p.analysis.resume, besoins_video: p.analysis.besoins_video, angle: p.analysis.angle } : undefined,
  };
}
const buildUser = (p) => "Données de l'entreprise:\n" + JSON.stringify(prospectData(p), null, 1);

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
const LAST = { sources: [], grounded: false };
async function gemini(system, user, tools, model, maxAttempts = 3) {
  const key = S.settings.geminiKey;
  if (!key || !model) throw fatal('Clé Gemini ou modèle manquant (Réglages).');
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: { temperature: 0.8, maxOutputTokens: 8192 },
  };
  if (tools) body.tools = Array.isArray(tools) ? tools.map((k) => ({ [k]: {} })) : [{ url_context: {} }, { google_search: {} }];
  let lastRate = '';
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const r = await fetch(`${GEMINI}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body),
    });
    if (r.ok) {
      const j = await r.json();
      const gm = (j.candidates || [])[0]?.groundingMetadata || {};
      LAST.sources = (gm.groundingChunks || []).map((c) => c.web).filter((w) => w && /^https?:/.test(w.uri || ''));
      LAST.grounded = LAST.sources.length > 0;
      const text = ((j.candidates || [])[0]?.content?.parts || []).map((p) => p.text || '').join('');
      if (!text) throw new Error('Réponse vide' + (j.promptFeedback?.blockReason ? ' (' + j.promptFeedback.blockReason + ')' : ''));
      return text;
    }
    const e = await r.json().catch(() => ({}));
    const msg = e.error?.message || r.statusText;
    if (r.status === 429) {
      const raw = JSON.stringify(e);
      const ids = [...new Set([...raw.matchAll(/"quotaId":\s*"([^"]+)"/g)].map((m) => m[1]))].join(', ');
      if (/PerDay|daily/i.test(raw)) throw fatal(`Quota quotidien atteint pour ${model} (${ids || 'par jour'}).`, true);
      if (/limit:\s*0\b/.test(raw)) throw fatal(`${model} n'est pas offert gratuitement (limite 0).`, true);
      const m = /"retryDelay":\s*"(\d+(?:\.\d+)?)s"/.exec(raw);
      const wait = Math.min(90, (m ? parseFloat(m[1]) : 30) + 2);
      lastRate = ids || String(msg).slice(0, 120);
      if (attempt + 1 >= maxAttempts) break;
      log(`Limite atteinte sur ${model}, pause de ${Math.round(wait)} s…`);
      await sleep(wait * 1000);
      if (RUN.stop) throw fatal('Arrêté.');
      continue;
    }
    if (r.status === 404) { const er = new Error(`Modèle introuvable: ${model}`); er.modelIssue = true; throw er; }
    if (r.status === 403 || (r.status === 400 && /API key/i.test(msg))) throw fatal('Clé Gemini refusée: ' + msg);
    if (r.status >= 500) { await sleep(5000); continue; }
    const er = new Error(msg); er.status = r.status; throw er;
  }
  const er = new Error(`Limite de vitesse atteinte sur ${model} (${lastRate}).`);
  er.rate = true; throw er;
}
function modelChain() {
  const cur = S.settings.model, list = S.settings.models || [];
  const rank = (n) => (/lite/.test(n) ? 0 : 1);
  const alt = list.filter((n) => n !== cur && /flash/.test(n) && !/(image|tts|live|audio|thinking|preview|exp|latest|robotics|computer|embedding)/.test(n))
    .sort((a, b) => rank(a) - rank(b) || ver(b) - ver(a));
  return [cur, ...alt].slice(0, 3).filter(Boolean);
}
async function geminiJson(system, user, tools) {
  const chain = modelChain();
  let lastErr;
  for (let i = 0; i < chain.length; i++) {
    const m = chain[i];
    const more = S.settings.autoModel && i < chain.length - 1;
    try {
      let out;
      if (tools) {
        try { out = extractJson(await gemini(system, user, true, m, more ? 1 : 3)); }
        catch (e) { if ((e.fatal && !e.modelIssue) || e.rate || e.modelIssue) throw e; log('Outils web indisponibles ou réponse illisible, nouvel essai sans…'); }
      }
      if (!out) out = extractJson(await gemini(system, user, false, m, more ? 1 : 3));
      if (m !== S.settings.model) { S.settings.model = m; save(); log('Modèle utilisé désormais: ' + m); }
      return out;
    } catch (e) {
      lastErr = e;
      if ((e.rate || e.modelIssue) && more) { log(`${e.message} Je passe au modèle ${chain[i + 1]}…`); continue; }
      throw e;
    }
  }
  throw lastErr;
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
// Recherche web obligatoire: on n'accepte jamais une réponse « de mémoire », elle inventerait des liens.
async function geminiWeb(system, user) {
  const first = S.settings.webModel;
  const chain = [...new Set([...(first ? [first] : []), ...modelChain()])].slice(0, 4);
  let lastErr;
  for (const m of chain) {
    if (RUN.stop) throw fatal('Arrêté.');
    try {
      const text = await gemini(system, user, ['google_search'], m, 1);
      if (!LAST.grounded) throw new Error("l'IA n'a pas fait de recherche web");
      const out = extractJson(text);
      S.settings.webModel = m;
      return out;
    } catch (e) {
      if (e.fatal && !e.modelIssue) throw e;
      lastErr = e; log(`Recherche web avec ${m}: ${e.message}`);
    }
  }
  const er = new Error('Recherche web IA indisponible: ' + (lastErr ? lastErr.message : 'aucun modèle'));
  er.web = true; er.quota = !!(lastErr && (lastErr.rate || lastErr.modelIssue)); throw er;
}

// Lit la page d'accueil du commerce (service gratuit r.jina.ai) et en extrait les vrais liens.
async function readSite(url) {
  let best = '';
  for (const headers of [{ 'X-Return-Format': 'html' }, {}]) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 25000);
    try {
      const r = await fetch('https://r.jina.ai/' + url, { headers, signal: ctl.signal });
      if (r.ok) best = await r.text();
      if (/facebook\.com|instagram\.com/i.test(best)) break;
    } catch (e) { /* on tente l'autre format */ } finally { clearTimeout(to); }
  }
  return best;
}
function linksFrom(text) {
  const t = String(text || '').replace(/\\\//g, '/').replace(/&amp;/g, '&');
  const uniq = (a) => [...new Map(a.filter(Boolean).map((x) => [x.toLowerCase(), x])).values()];
  const grab = (re, fn) => uniq([...t.matchAll(re)].map((m) => fn(m[0])));
  return {
    facebook: grab(/(?:facebook\.com|fb\.com|m\.me)\/[^\s"'<>)\]\\]+/gi, fbUrl),
    instagram: grab(/instagram\.com\/[^\s"'<>)\]\\]+/gi, igUrl),
    emails: uniq([...t.matchAll(/mailto:([^\s"'<>)\]?]+@[^\s"'<>)\]?]+\.[a-z]{2,})/gi)].map((m) => m[1])).filter((e) => !/example|sentry|wix/i.test(e)),
  };
}
function addCand(p, k, url) {
  if (!url || p[k] === url) return;
  p.cand = p.cand || {};
  p.cand[k] = [...new Set([...(p.cand[k] || []), url])].slice(0, 3);
}
function setSocial(p, k, url, src) { p[k] = url; p.socialSrc = { ...(p.socialSrc || {}), [k]: src }; if (p.cand) delete p.cand[k]; }
function cityOf(p) { return S.settings.areas.find((a) => plain(p.address).includes(plain(a))) || S.settings.areas[0] || 'Drummondville'; }

async function siteContacts(p) {
  if (!p.website || p.siteRead) return;
  const text = await readSite(p.website);
  if (!text) { log(`Site de ${p.name}: lecture impossible.`); return; }
  p.siteRead = true;
  const l = linksFrom(text);
  for (const k of ['facebook', 'instagram']) {
    if (p[k] || !l[k].length) continue;
    const good = l[k].find((u) => looksLike(p.name, u)) || (l[k].length === 1 ? l[k][0] : '');
    if (good) { setSocial(p, k, good, 'site'); log(`${p.name}: ${k} trouvé sur son site.`); } else l[k].forEach((u) => addCand(p, k, u));
  }
  if (!p.email && l.emails[0]) { p.email = l.emails[0]; p.emailGuess = false; }
}

async function deepContacts(p, useAi = true) {
  await siteContacts(p);
  if ((p.facebook && p.instagram) || !useAi || !S.settings.geminiKey || RUN.stop) { save(); return; }
  const city = cityOf(p);
  const sys = `Tu trouves les pages publiques OFFICIELLES d'un commerce. Utilise la recherche Google plusieurs fois, par exemple:
- "${p.name}" ${city} instagram
- site:instagram.com ${p.name} ${city}
- "${p.name}" ${city} facebook
- site:facebook.com ${p.name} ${city}
Essaie aussi le nom sans accents, sans espaces ou abrégé, et le nom avec le type de commerce.
RÈGLES: donne seulement une adresse vue dans les résultats de recherche. N'invente et ne devine JAMAIS une adresse. Attention aux homonymes d'autres villes. Pas de profil personnel: seulement la page du commerce.
confiance "haute" = le nom ET la ville ou l'adresse concordent. "moyenne" = le nom concorde mais la ville n'est pas confirmée. Sinon null.
Réponds uniquement avec ce JSON: {"facebook":{"url":"","confiance":"haute|moyenne"}|null,"instagram":{"url":"","confiance":"haute|moyenne"}|null,"site_web":""|null,"courriel":""|null,"telephone":""|null,"note":"une phrase"}`;
  const r = await geminiWeb(sys, JSON.stringify({ nom: p.name, type: p.category, adresse: p.address, ville: city, telephone: p.phone, site_web: p.website, facebook_connu: p.facebook || null, instagram_connu: p.instagram || null }));
  for (const [k, clean] of [['facebook', fbUrl], ['instagram', igUrl]]) {
    const o = r[k], raw = o && typeof o.url === 'string' ? o.url : '';
    const u = /facebook\.com|fb\.com|instagram\.com/i.test(raw) ? clean(raw) : '';
    if (!u || p[k]) continue;
    if (/haute/i.test(o.confiance || '') && looksLike(p.name, u)) setSocial(p, k, u, 'ia'); else addCand(p, k, u);
  }
  const mail = String(r.courriel || '').trim();
  if (!p.email && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(mail)) { p.email = mail; p.emailGuess = true; }
  if (!p.phone && String(r.telephone || '').replace(/\D/g, '').length >= 10) { p.phone = String(r.telephone); p.phoneGuess = true; }
  if (!p.website && /^https?:\/\/[^\s]+\.[a-z]/i.test(r.site_web || '') && !isSocial(r.site_web)) {
    p.website = r.site_web; p.websiteGuess = true;
    if (!p.facebook || !p.instagram) await siteContacts(p);
  }
  p.deepDone = true; p.socialNote = String(r.note || '').slice(0, 200);
  if (!p.ai) p.score = heuristicScore(p);
  save();
}
const needSocial = (p) => p.status === 'nouveau' && !p.deepDone && (!p.facebook || !p.instagram);
async function deepBatch(n) {
  const todo = S.prospects.filter(needSocial).sort((a, b) => b.score - a.score).slice(0, n);
  RUN.total = todo.length; let found = 0, ai = !!S.settings.geminiKey;
  if (!todo.length) { log('Tous les prospects ont déjà été vérifiés.'); return 0; }
  for (const p of todo) {
    if (RUN.stop) break;
    const before = !!p.facebook + !!p.instagram;
    log('Réseaux sociaux: ' + p.name);
    try { await deepContacts(p, ai); }
    catch (e) { if (e.fatal) throw e; log(e.message); if (e.quota) { ai = false; log('Je continue sans IA: lecture des sites web seulement.'); } }
    const now = !!p.facebook + !!p.instagram; found += now - before;
    log(now > before ? `✓ ${p.name}: ${now - before} page(s) trouvée(s)` : p.cand && Object.keys(p.cand).length ? `${p.name}: page possible à confirmer` : `${p.name}: rien trouvé`);
    RUN.done++; save(); paintRun();
    if (ai && RUN.done < todo.length) await sleep(Math.max(12, S.settings.delaySec) * 1000);
  }
  log(`${found} page(s) ajoutée(s).`);
  return found;
}

// ---------- entreprises nouvelles ou à venir ----------
const NEW_LBL = { ouvre_bientot: 'Ouvre bientôt', recent: 'Ouvert récemment', carte: 'Nouveau sur la carte' };
function newOsmQuery(area, since) {
  const f = [];
  for (const k of ['shop', 'amenity', 'craft', 'office', 'leisure', 'tourism']) {
    f.push(`nwr["construction:${k}"]["name"](area.a);`, `nwr["proposed:${k}"]["name"](area.a);`, `nwr["${k}"]["name"](newer:"${since}")(area.a);`);
  }
  f.push('nwr["opening_date"]["name"](area.a);');
  return `[out:json][timeout:60][maxsize:67108864];area["boundary"="administrative"]["name"="${area.replace(/["\\]/g, '')}"]->.a;(${f.join('')});out center meta 400;`;
}
function classifyNew(el, days, now = Date.now()) {
  const t = el.tags || {}, lim = now - days * 864e5;
  const od = /^\d{4}(-\d{2}){0,2}$/.test(t.opening_date || '') ? t.opening_date : '';
  if (od) {
    const d = Date.parse(od.length === 4 ? od + '-12-31' : od.length === 7 ? od + '-28' : od);
    if (d > now) return { newKind: 'ouvre_bientot', newDate: od, newNote: "Date d'ouverture indiquée sur OpenStreetMap" };
    return d >= lim ? { newKind: 'recent', newDate: od, newNote: "Date d'ouverture indiquée sur OpenStreetMap" } : null;
  }
  const ts = Date.parse(el.timestamp || '');
  if (Object.keys(t).some((k) => /^(construction|proposed):/.test(k))) return ts >= now - 730 * 864e5 ? { newKind: 'ouvre_bientot', newDate: '', newNote: 'En construction ou en projet sur OpenStreetMap' } : null;
  if (el.version === 1 && ts >= lim) {
    if (t.amenity && !t.shop && !CAT_FR[t.amenity]) return null;
    return { newKind: 'carte', newDate: '', newNote: 'Ajouté récemment sur OpenStreetMap: peut être nouveau, ou simplement ajouté à la carte' };
  }
  return null;
}
function markNew(p, info) {
  Object.assign(p, info);
  if (!p.ai) p.score = heuristicScore(p);
  if (p.drafts?.source === 'modele' && !p.drafts.edited) p.drafts = localDrafts(p);
}
async function newFromOsm() {
  const cfg = S.settings, since = new Date(Date.now() - cfg.newDays * 864e5).toISOString().slice(0, 19) + 'Z';
  let found = 0;
  for (const a of cfg.areas) {
    if (RUN.stop) break;
    log('Nouveautés sur la carte: ' + a);
    for (const el of await overpass(newOsmQuery(a, since))) {
      const info = classifyNew(el, cfg.newDays);
      const b = info && fromOsm(el, cfg, true);
      if (!b) continue;
      info.newSource = 'https://www.openstreetmap.org/' + b.osm;
      const old = S.prospects.find((x) => x.osm === b.osm || (normName(x.name) && normName(x.name) === normName(b.name)));
      if (old) { if (!old.newKind && old.status === 'nouveau') { markNew(old, info); found++; } continue; }
      if (S.seen[b.osm]) continue;
      S.seen[b.osm] = 1; S.prospects.push(newProspect({ ...b, ...info })); found++;
    }
    save();
  }
  log(`${found} nouveauté(s) sur la carte.`);
  return found;
}
async function newFromWeb(n = 10) {
  const cfg = S.settings, today = new Date().toLocaleDateString('fr-CA', { dateStyle: 'long' }), months = Math.max(1, Math.round(cfg.newDays / 30));
  const sys = `Tu repères les commerces NOUVEAUX dans une région du Québec pour un studio vidéo local. Date d'aujourd'hui: ${today}.
Fais plusieurs recherches Google, par exemple: "nouveau commerce" ${cfg.areas[0]}, "ouvre ses portes" ${cfg.areas[0]}, "ouverture prochaine" ${cfg.areas[0]}, "nouveau restaurant" ${cfg.areas[0]}, "coming soon" ${cfg.areas[0]}, "inauguration" ${cfg.areas[0]}, et les nouvelles locales (L'Express de Drummondville, Vingt55, chambre de commerce).
Garde seulement: les commerces ouverts depuis moins de ${months} mois, ou dont l'ouverture est annoncée. Vérifie la DATE de l'article: ignore les vieux articles et les déménagements anciens. Ignore les grandes chaînes et les projets sans nom.
N'invente rien: chaque commerce doit venir d'un résultat de recherche. Aucun nom de personne privée. Liste vide si tu ne trouves rien.
Réponds uniquement avec ce JSON (maximum ${n}): {"entreprises":[{"nom":"","type":"","adresse":"","statut":"ouvre_bientot|recent","date_ouverture":"","preuve":"ce que dit la source, en une phrase courte dans tes mots","source_url":"","site_web":null,"facebook":null,"instagram":null}]}`;
  log('Recherche web des nouvelles entreprises…');
  const r = await geminiWeb(sys, 'Villes: ' + cfg.areas.join(', ') + '. Déjà connus, à ne pas répéter: ' + (S.prospects.filter((p) => p.newKind).slice(-40).map((p) => p.name).join(', ') || 'aucun'));
  const src = LAST.sources; let found = 0;
  for (const e of Array.isArray(r.entreprises) ? r.entreprises.slice(0, n) : []) {
    const name = String(e?.nom || '').trim(), key = normName(name);
    if (!key || !e.preuve || cfg.exclude.some((x) => x && name.toLowerCase().includes(x.toLowerCase()))) continue;
    const info = {
      newKind: e.statut === 'ouvre_bientot' ? 'ouvre_bientot' : 'recent', newDate: String(e.date_ouverture || '').slice(0, 40), newNote: String(e.preuve).slice(0, 240),
      newSource: /^https?:\/\/[^\s"<>]+$/.test(e.source_url || '') ? e.source_url : (src[0] || {}).uri || '', newWeb: true,
    };
    const old = S.prospects.find((x) => normName(x.name) === key);
    if (old) { if (old.status === 'nouveau' && !old.newWeb) { markNew(old, info); found++; } continue; }
    if (S.seen['web/' + key]) continue;
    S.seen['web/' + key] = 1;
    const p = newProspect({ osm: 'web/' + key, name, category: String(e.type || '').slice(0, 60), address: String(e.adresse || '').slice(0, 120), phone: '', email: '', facebook: '', instagram: '',
      website: /^https?:\/\//.test(e.site_web || '') && !isSocial(e.site_web) ? e.site_web : '', ...info });
    addCand(p, 'facebook', /facebook\.com/i.test(e.facebook || '') ? fbUrl(e.facebook) : '');
    addCand(p, 'instagram', /instagram\.com/i.test(e.instagram || '') ? igUrl(e.instagram) : '');
    S.prospects.push(p); found++;
  }
  log(`${found} nouveauté(s) sur le web.`); save();
  return found;
}
async function findNew() {
  let found = 0, errs = 0;
  try { found += await newFromOsm(); } catch (e) { errs++; log('Carte indisponible: ' + e.message.slice(0, 160)); }
  if (S.settings.geminiKey && !RUN.stop) { try { found += await newFromWeb(); } catch (e) { errs++; log(e.message); } }
  else if (!S.settings.geminiKey) log('Ajoute ta clé Gemini pour chercher aussi dans les nouvelles locales.');
  if (errs && !found) throw new Error('Recherche incomplète: voir le journal ci-dessus.');
  curFilter = 'new'; curSort = 'recent';
  toast(found ? `${found} nouveauté(s) trouvée(s)` : 'Rien de nouveau pour cette fois', 4000);
  if (found) location.hash = '#tous';
}

async function analyzeProspect(p) {
  const web = !!S.settings.useTools;
  const r = cleanResult(await geminiJson(buildSystem(S.settings, web, agentOf(p)), buildUser(p), web));
  Object.assign(p, { score: r.score, analysis: r.analysis, ai: true, analyzedAt: new Date().toISOString() });
  const usable = r.drafts.email_body && r.drafts.dm;
  if (usable && !p.drafts?.edited) p.drafts = { ...r.drafts, source: 'ia', at: new Date().toISOString() };
  if (!p.email && r.emails[0]) { p.email = r.emails[0]; p.emailGuess = true; }
  addCand(p, 'facebook', p.facebook ? '' : fbUrl(r.socials.facebook));
  addCand(p, 'instagram', p.instagram ? '' : igUrl(r.socials.instagram));
}
/* Écrit (ou réécrit) les messages d'approche d'un prospect avec l'IA.
   opts: { tone, instruction, web, kinds: 'tous'|'courriel'|'dm'|'appel' } */
async function writeMessages(p, opts = {}) {
  const raw = await geminiJson(buildMsgSystem(S.settings, opts, agentOf(p)), buildUser(p), !!opts.web);
  const m = raw.courriel || {};
  const kinds = opts.kinds || 'tous';
  const d = { ...(p.drafts || localDrafts(p)) };
  let changed = 0;
  if ((kinds === 'tous' || kinds === 'courriel') && m.corps) { d.email_subject = String(m.objet || d.email_subject || ''); d.email_body = String(m.corps); changed++; }
  if ((kinds === 'tous' || kinds === 'dm') && raw.dm) { d.dm = String(raw.dm); changed++; }
  if ((kinds === 'tous' || kinds === 'appel') && raw.script_appel) { d.call_script = String(raw.script_appel); changed++; }
  if (!changed) throw new Error("L'IA n'a rien renvoyé d'utilisable. Réessaie.");
  d.source = 'ia'; d.edited = false; d.at = new Date().toISOString(); d.tone = opts.tone || S.settings.tone;
  p.drafts = d;
  if (raw.angle) p.analysis = { ...(p.analysis || {}), angle: String(raw.angle) };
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
  RUN.active = true; RUN.stop = false; RUN.log = []; RUN.total = 0; RUN.done = 0; RUN.label = 'Recherche de clients'; paintRun(); paintStatus(); keepAwake(true);
  let found = 0, done = 0;
  try {
    log("Début. Garde l'écran allumé et l'app ouverte.");
    found = await discover(n);
    const todo = S.prospects.filter((p) => !p.ai && p.attempts < 3).sort((a, b) => b.score - a.score).slice(0, n);
    RUN.total = todo.length;
    let deepAi = S.settings.autoDeep;
    log(`${found} nouveau(x) trouvé(s). Personnalisation IA de ${todo.length} prospect(s)…`);
    for (const p of todo) {
      if (RUN.stop) break;
      if (needSocial(p)) {
        log('Réseaux sociaux: ' + p.name);
        try { await deepContacts(p, deepAi); } catch (e) { log(e.message); if (e.quota) { deepAi = false; log('Je continue sans la recherche web IA.'); } if (e.fatal) break; }
        if (deepAi && p.deepDone) await sleep(Math.max(12, S.settings.delaySec) * 1000);
        if (RUN.stop) break;
      }
      log('Analyse: ' + p.name);
      try { await analyzeProspect(p); done++; RUN.done = done; }
      catch (e) { log('Erreur: ' + e.message); if (e.fatal || e.rate || e.modelIssue) break; p.attempts++; }
      save(); paintRun();
      await sleep(Math.max(12, S.settings.delaySec) * 1000);
    }
    log(RUN.stop ? 'Arrêté.' : `Terminé: ${done} prospect(s) personnalisé(s) par l'IA.`);
  } catch (e) { log('Erreur: ' + e.message); }
  finally {
    RUN.active = false; S.lastRun = { at: new Date().toISOString(), found, done }; save(); keepAwake(false); render();
  }
}
/* Exécute une tâche IA unique (un prospect) avec indicateur d'occupation */
async function busy(label, fn) {
  if (RUN.active) return false;
  RUN.active = true; RUN.stop = false; RUN.log = []; RUN.total = 0; RUN.done = 0; RUN.label = label; keepAwake(true); log(label); render();
  let ok = false;
  try { await fn(); ok = true; log('Terminé.'); }
  catch (e) { log('Erreur: ' + e.message); toast(e.message.slice(0, 140), 4200); }
  finally { RUN.active = false; save(); keepAwake(false); render(); }
  return ok;
}

/* ---------- affichage ---------- */
const scoreCls = (p) => (!p.ai ? 'na' : p.score >= 80 ? 'hi' : p.score >= 50 ? 'mid' : 'lo');
const ring = (p, big) => `<div class="ring ${scoreCls(p)} ${big ? 'lg' : ''}" style="--p:${p.score}" title="${p.ai ? 'Score IA' : 'Estimation (pas encore analysé par l\'IA)'}"><span>${p.score}</span></div>`;
const avatar = (p, big) => `<div class="avatar ${big ? 'lg' : ''}" style="background:linear-gradient(135deg,hsl(${hue(p.name)} 62% 46%),hsl(${(hue(p.name) + 40) % 360} 62% 36%))">${h(initials(p.name))}</div>`;
const srcTag = (p) => (p.drafts?.source === 'ia' ? '<span class="tag ai">✨ Messages IA</span>' : '<span class="tag tpl">Messages modèle</span>');
const sameDay = (iso) => iso && new Date(iso).toDateString() === new Date().toDateString();
function counts() {
  const c = { attente: 0, new: S.prospects.filter((p) => p.newKind).length, nosoc: S.prospects.filter((p) => !p.facebook && !p.instagram).length }; STATUSES.forEach((s) => (c[s] = 0));
  S.prospects.forEach((p) => { c[p.status]++; if (!p.ai && p.attempts < 3) c.attente++; });
  return c;
}
function pcard(p) {
  const idea = p.analysis?.resume || 'Idée: ' + hookFor(p).hook;
  return `<a class="pc" href="#p-${p.n}"><div class="pcard">${avatar(p)}
    <div class="grow"><div class="nm">${h(p.name)}</div>${p.newKind ? `<span class="tag new">🆕 ${NEW_LBL[p.newKind]}</span>` : ''}
    <div class="mut">${h(p.category || 'Commerce')}${p.address ? ' · ' + h(shortAddr(p.address)) : ''}${p.status !== 'nouveau' ? ' · ' + h(p.status) : ''}${S.agents.length > 1 ? ' · 👤 ' + h(agentOf(p).name) : ''}</div>
    <div class="rs">${h(idea)}</div>
    <div class="chan">${p.email ? ic('mail') : ''}${p.facebook ? ic('msg') : ''}${p.instagram ? ic('insta') : ''}${p.phone ? ic('phone') : ''}${p.website ? ic('globe') : ''}</div></div>
    ${ring(p)}</div></a>`;
}
const emptyArt = '<svg viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="34" cy="34" r="20" opacity=".5"/><path d="M50 50l16 16" opacity=".5"/><path d="M56 12a12 12 0 1 0 12 12 9 9 0 0 1-12-12z" stroke="#7c8cff"/></svg>';

function viewToday() {
  const c = counts(), s = S.settings;
  const ready = S.prospects.filter((p) => p.status === 'nouveau');
  const goal = Math.max(1, s.dailyGoal), doneToday = S.prospects.filter((p) => sameDay(p.contactedAt)).length;
  const hr = new Date().getHours();
  const hello = hr < 5 ? 'Bonne nuit 🌙' : hr < 12 ? 'Bonjour ☀️' : hr < 18 ? 'Bon après-midi 👋' : 'Bonsoir 🌆';
  const steps = [
    [!!s.geminiKey, 'Ajouter ta clé Gemini gratuite', '#reglages'],
    [!!activeAgent().phone, 'Ajouter ton numéro de téléphone dans ton profil de prospecteur', '#agents'],
    [!!S.lastRun, 'Lancer ta première recherche', null],
  ];
  const setup = steps.every((x) => x[0]) ? '' : `<div class="card"><h2>Pour bien démarrer</h2><ul class="todo">${steps.map((x) =>
    `<li class="${x[0] ? 'd' : ''}"><span class="c">${x[0] ? ic('check') : ''}</span>${x[2] && !x[0] ? `<a href="${x[2]}">${x[1]}</a>` : x[1]}</li>`).join('')}</ul></div>`;
  const last = S.lastRun ? `Dernière recherche: ${h(new Date(S.lastRun.at).toLocaleString('fr-CA', { dateStyle: 'medium', timeStyle: 'short' }))} · ${S.lastRun.found} nouveau(x)` : 'Aucune recherche pour l\'instant';
  const best = ready.sort((a, b) => b.score - a.score || b.n - a.n).slice(0, 8);
  return `<div class="view">
  <img class="banner" src="banner.png" alt="RDP AI — Prospection automatisée">
  <div class="card hero"><div class="row sb"><div><div class="mut tx2">${hello}</div><h1>${ready.length} prospect${ready.length > 1 ? 's' : ''} à contacter</h1>
    <div class="mut">Objectif du jour: ${doneToday} / ${goal} contactés</div></div>
    <div class="ring lg hi" style="--p:${Math.min(100, Math.round(doneToday / goal * 100))}"><span>${doneToday}</span></div></div>
    <div class="stats"><div class="stat"><b>${c['nouveau']}</b><span>Nouveaux</span></div><div class="stat"><b>${c['contacté']}</b><span>Contactés</span></div>
    <div class="stat"><b>${c['répondu']}</b><span>Réponses</span></div><div class="stat"><b>${c['client']}</b><span>Clients</span></div></div></div>
  ${setup}
  <div class="card"><div class="row sb"><div><h2>Trouver de nouveaux clients</h2><div class="mut">${last}</div></div>
    <div class="stepper"><button data-act="step" data-d="-5" aria-label="Moins">−</button><b id="runN">${s.perRun}</b><button data-act="step" data-d="5" aria-label="Plus">+</button></div></div>
    <label for="agentSel" style="margin-top:14px">Prospecteur</label>
    <div class="row"><select id="agentSel" class="grow">${S.agents.map((x) => `<option value="${x.id}" ${x.id === S.activeAgent ? 'selected' : ''}>${h(x.name)}</option>`).join('')}</select><a class="btn sm" href="#agents">Gérer</a></div>
    <div class="mut" style="margin-top:4px">Ses coordonnées et sa signature sont utilisées dans les messages.</div>
    <div class="btns"><button class="primary block" data-act="run" ${RUN.active ? 'disabled' : ''}>${ic('zap')} Lancer la recherche</button></div>
    <div class="mut" style="margin-top:8px">Garde l'écran allumé pendant la recherche. Les messages sont prêts tout de suite; l'IA les personnalise ensuite.${c.attente ? ` ${c.attente} prospect(s) en attente de personnalisation IA.` : ''}</div></div>
  <div class="card"><h2>🆕 Nouvelles entreprises</h2><div class="mut">Commerces ouverts depuis peu ou qui ouvrent bientôt: sur la carte et dans les nouvelles locales.</div>
    <div class="btns"><button class="primary" data-act="findnew" ${RUN.active ? 'disabled' : ''}>${ic('search')} Chercher les nouveautés</button>${c.new ? `<button data-act="shownew">Voir (${c.new})</button>` : ''}</div></div>
  <div class="card"><h2>Pages Facebook et Instagram</h2><div class="mut">${S.prospects.filter(needSocial).length} prospect(s) à vérifier. Je lis leur site web, puis l'IA cherche sur Google.</div>
    <div class="btns"><button data-act="deepall" ${RUN.active || !S.prospects.some(needSocial) ? 'disabled' : ''}>${ic('insta')} Trouver leurs pages (${Math.min(s.perRun, S.prospects.filter(needSocial).length)})</button></div></div>
  <div class="sec"><h2>Meilleures occasions</h2><a href="#tous" class="mut">Voir tout</a></div>
  ${best.map(pcard).join('') || `<div class="card empty">${emptyArt}<div><b>Aucun prospect pour l'instant</b></div><div class="mut">Appuie sur « Lancer la recherche » ou ajoute un commerce avec le bouton +.</div></div>`}</div>`;
}
const FILTERS = [['tous', 'Tous'], ['nouveau', 'À contacter'], ['contacté', 'Contactés'], ['répondu', 'Réponses'], ['client', 'Clients'], ['rejeté', 'Rejetés'], ['new', '🆕 Nouveautés'], ['nosoc', 'Sans réseaux']];
let curFilter = 'tous', curSort = 'score', curQ = '', curTab = 'email';
function listItems() {
  let items = S.prospects.slice();
  if (curFilter !== 'tous') items = items.filter((p) => (curFilter === 'new' ? p.newKind : curFilter === 'nosoc' ? !p.facebook && !p.instagram : p.status === curFilter));
  if (curQ) { const q = curQ.toLowerCase(); items = items.filter((p) => `${p.name} ${p.category} ${p.address}`.toLowerCase().includes(q)); }
  if (curSort === 'nom') items.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  else if (curSort === 'recent') items.sort((a, b) => b.n - a.n);
  else items.sort((a, b) => b.score - a.score || b.n - a.n);
  return items;
}
function plistHtml() {
  const items = listItems();
  return items.map(pcard).join('') || `<div class="card empty">${emptyArt}<div><b>Rien ici</b></div><div class="mut">Change le filtre ou lance une recherche.</div></div>`;
}
function viewList() {
  const c = counts();
  return `<div class="view"><h1>Prospects</h1>
  <div class="search" style="margin-top:12px">${ic('search')}<input id="q" placeholder="Rechercher un nom, un type, une rue…" value="${h(curQ)}"></div>
  <div class="chips">${FILTERS.map(([f, l]) => `<button class="chip ${curFilter === f ? 'on' : ''}" data-act="filter" data-f="${f}">${l}${f !== 'tous' ? ' · ' + c[f] : ' · ' + S.prospects.length}</button>`).join('')}</div>
  <div class="row sb"><span class="mut">Trier par</span><select id="sort" style="width:auto"><option value="score" ${curSort === 'score' ? 'selected' : ''}>Meilleur score</option><option value="recent" ${curSort === 'recent' ? 'selected' : ''}>Plus récents</option><option value="nom" ${curSort === 'nom' ? 'selected' : ''}>Nom</option></select></div>
  <div id="plist">${plistHtml()}</div></div>`;
}
function socialCard(p, hasKey) {
  const g = (site) => 'https://www.google.com/search?q=' + encodeURIComponent(`${p.name} ${cityOf(p)} ${site}`);
  const SRC = { site: 'trouvé sur son site web', ia: "trouvé par l'IA, à vérifier", moi: 'ajouté par toi' };
  const row = (k, label, ph) => `<label for="so_${k}">${label}${p[k] && p.socialSrc?.[k] ? ` · <span class="mut">${SRC[p.socialSrc[k]]}</span>` : ''}</label>
    <div class="row"><input id="so_${k}" class="grow" data-social="${k}" value="${h(p[k])}" placeholder="${ph}" autocapitalize="off" autocomplete="off"><a class="btn sm" href="${h(p[k] || g(k))}" target="_blank" rel="noopener">${p[k] ? 'Ouvrir' : 'Chercher'}</a></div>
    ${!p[k] ? (p.cand?.[k] || []).map((u) => `<div class="cand"><a class="grow" href="${h(u)}" target="_blank" rel="noopener">${h(u.replace('https://www.', ''))}</a><button class="sm" data-act="usecand" data-k="${k}" data-u="${h(u)}">C'est eux</button></div>`).join('') : ''}`;
  return `<div class="card"><h2>Réseaux sociaux</h2>${row('instagram', 'Instagram', '@compte ou lien')}${row('facebook', 'Facebook', 'Lien de la page')}
    ${p.socialNote ? `<div class="mut" style="margin-top:8px">${h(p.socialNote)}</div>` : ''}
    <div class="btns"><button class="${p.facebook && p.instagram ? '' : 'primary'}" data-act="deepone" data-n="${p.n}" ${RUN.active || (!hasKey && !p.website) ? 'disabled' : ''}>${ic('search')} Recherche approfondie</button></div>
    <div class="mut" style="margin-top:6px">Rien trouvé? Appuie sur « Chercher », puis colle le lien ici.</div></div>`;
}
function viewDetail(n) {
  const p = S.prospects.find((x) => x.n === n);
  if (!p) return '<div class="view"><p>Prospect introuvable. <a href="#todo">Retour</a></p></div>';
  const a = p.analysis || {}, d = p.drafts || localDrafts(p);
  const msgr = messengerUrl(p.facebook);
  const q = (cond, inner) => (cond ? inner : '');
  const hasKey = !!S.settings.geminiKey;
  const qa = (icon, label, attrs, on) => `<${attrs.startsWith('href') ? 'a' : 'button'} class="btn qa ${on ? '' : 'off'}" ${attrs}>${ic(icon)}<span>${label}</span></${attrs.startsWith('href') ? 'a' : 'button'}>`;
  return `<div class="view"><button class="back ghost sm" data-act="back" style="border:0;padding:4px 6px;min-height:32px">${ic('back', 's')} Retour</button>
  <div class="card hero"><div class="row">${avatar(p, true)}<div class="grow"><h1 style="font-size:22px">${h(p.name)}</h1>
    <div class="mut tx2">${h(p.category || 'Commerce')}${p.address ? ' · ' + h(p.address) : ''}</div></div>${ring(p, true)}</div>
    <div class="quick">
    ${qa('phone', 'Appeler', `href="tel:${h(p.phone)}"`, !!p.phone)}
    ${qa('mail', 'Courriel', 'data-act="mail"', !!p.email)}
    ${qa('msg', 'Messenger', `href="${h(msgr)}" target="_blank" rel="noopener"`, !!msgr)}
    ${qa('insta', 'Instagram', `href="${h(p.instagram)}" target="_blank" rel="noopener"`, !!p.instagram)}
    ${qa('globe', 'Site', `href="${h(p.website)}" target="_blank" rel="noopener"`, !!p.website)}
    ${qa('pin', 'Carte', `href="https://www.google.com/maps/search/${encodeURIComponent(p.name + ' ' + (p.address || 'Drummondville'))}" target="_blank" rel="noopener"`, true)}</div>
    ${q(p.email, `<div class="mut" style="margin-top:10px">${ic('mail', 's')} ${h(p.email)}${p.emailGuess ? ' · trouvé par l\'IA, à vérifier' : ''}</div>`)}
    ${q(p.phone, `<div class="mut">${ic('phone', 's')} ${h(p.phone)}</div>`)}</div>

  ${p.status !== 'nouveau' && p.contactedBy ? `<div class="warnbox">✅ Déjà ${h(p.status)} par <b>${h(p.contactedBy)}</b>${p.contactedAt ? ' le ' + h(new Date(p.contactedAt).toLocaleDateString('fr-CA', { dateStyle: 'medium' })) : ''}. Évite de le recontacter.</div>` : ''}
  ${p.newKind ? `<div class="card"><h2>🆕 ${NEW_LBL[p.newKind]}${p.newDate ? ' · ' + h(p.newDate) : ''}</h2><p>${h(p.newNote)}</p><div class="mut">À vérifier avant d'écrire.${p.newSource ? ` <a href="${h(p.newSource)}" target="_blank" rel="noopener">Voir la source</a>` : ''}</div></div>` : ''}
  ${socialCard(p, hasKey)}
  <div class="card"><div class="row sb"><h2>${p.ai ? 'Analyse IA' : 'Idée d\'approche'}</h2>${p.ai ? '<span class="tag ai">✨ IA</span>' : '<span class="tag tpl">Estimation</span>'}</div>
    ${p.ai ? `<p>${h(a.resume)}</p>${a.besoins_video?.length ? `<ul>${a.besoins_video.map((b) => `<li>${h(b)}</li>`).join('')}</ul>` : ''}
      ${a.angle ? `<p><b>Angle:</b> ${h(a.angle)}</p>` : ''}${a.raison_score ? `<div class="mut">Score ${p.score}: ${h(a.raison_score)}</div>` : ''}${a.limites ? `<div class="mut">Limites: ${h(a.limites)}</div>` : ''}`
      : `<p>${h(hookFor(p).hook.replace(/^./, (x) => x.toUpperCase()))}.</p><div class="mut">Score estimé selon le type de commerce et ses coordonnées. L'analyse IA l'affinera.</div>
      <div class="btns"><button class="primary" data-act="reanalyze" data-n="${p.n}" ${RUN.active || !hasKey ? 'disabled' : ''}>${ic('zap')} Analyser avec l'IA</button></div>`}</div>

  <div class="card"><div class="row sb"><h2>Messages d'approche</h2>${srcTag(p)}</div>
    <div class="row sb" style="margin:2px 0 8px"><span class="mut">Au nom de</span><select id="p_agent" style="width:auto;max-width:68%">${S.agents.map((x) => `<option value="${x.id}" ${x.id === agentOf(p).id ? 'selected' : ''}>${h(x.name)}</option>`).join('')}</select></div>
    <div class="seg" id="seg"><button data-act="tab" data-t="email" class="${curTab === 'email' ? 'on' : ''}">Courriel</button><button data-act="tab" data-t="dm" class="${curTab === 'dm' ? 'on' : ''}">Messenger / Insta</button><button data-act="tab" data-t="call" class="${curTab === 'call' ? 'on' : ''}">Appel</button></div>
    <div class="panel ${curTab === 'email' ? 'on' : ''}" data-p="email"><input id="es" data-field="email_subject" placeholder="Objet" value="${h(d.email_subject)}">
      <textarea id="eb" data-field="email_body" data-count="c_eb" style="min-height:260px;margin-top:8px">${h(d.email_body)}</textarea><div class="counter" id="c_eb">${wc(d.email_body)} mots</div>
      <div class="btns"><button class="primary" data-act="mail" ${p.email ? '' : 'disabled'}>${ic('send')} Ouvrir dans mon courriel</button><button data-act="copy" data-id="eb">${ic('copy')} Copier</button></div>
      ${p.email ? '' : '<div class="mut" style="margin-top:6px">Aucun courriel connu: copie le message et envoie-le par Messenger ou via le formulaire de son site.</div>'}</div>
    <div class="panel ${curTab === 'dm' ? 'on' : ''}" data-p="dm"><textarea id="dm" data-field="dm" data-count="c_dm" style="min-height:170px">${h(d.dm)}</textarea><div class="counter" id="c_dm">${wc(d.dm)} mots</div>
      <div class="btns">${q(msgr, `<button class="primary" data-act="copyopen" data-id="dm" data-url="${h(msgr)}">${ic('msg')} Copier et ouvrir Messenger</button>`)}
      ${q(p.instagram, `<button class="${msgr ? '' : 'primary'}" data-act="copyopen" data-id="dm" data-url="${h(igDmUrl(p.instagram) || p.instagram)}">${ic('insta')} Copier et écrire sur Instagram</button>`)}
      <button data-act="copy" data-id="dm">${ic('copy')} Copier</button></div></div>
    <div class="panel ${curTab === 'call' ? 'on' : ''}" data-p="call"><textarea id="cs" data-field="call_script" style="min-height:200px">${h(d.call_script)}</textarea>
      <div class="btns">${q(p.phone, `<a class="btn primary" href="tel:${h(p.phone)}">${ic('phone')} Appeler ${h(p.phone)}</a>`)}<button data-act="copy" data-id="cs">${ic('copy')} Copier</button></div></div>

    <div class="ai-box"><div class="row sb"><b>✨ Écrire avec l'IA</b>${d.edited ? '<span class="tag">Modifié par toi</span>' : ''}</div>
      <div class="mut" style="margin:4px 0 8px">Personnalise le message pour ${h(p.name)}. L'IA garde ta signature et la ligne « non merci ».</div>
      <div class="grid2"><div><label for="g_tone" style="margin-top:4px">Ton</label><select id="g_tone">${Object.keys(TONES).map((k) => `<option value="${k}" ${S.settings.tone === k ? 'selected' : ''}>${{ chaleureux: 'Chaleureux', direct: 'Direct', court: 'Très court', decontracte: 'Décontracté' }[k]}</option>`).join('')}</select></div>
      <div><label for="g_ins" style="margin-top:4px">Consigne (facultatif)</label><input id="g_ins" placeholder="ex.: parler de leur terrasse"></div></div>
      <label class="ck"><input type="checkbox" id="g_web" ${p.website && hasKey ? '' : 'disabled'}> Consulter son site web avant d'écrire (plus lent)</label>
      <div class="btns"><button class="primary" data-act="gen" data-k="current" ${RUN.active || !hasKey ? 'disabled' : ''}>${ic('zap')} Écrire ce message</button>
      <button data-act="gen" data-k="tous" ${RUN.active || !hasKey ? 'disabled' : ''}>Tout réécrire</button>
      <button class="ghost" data-act="tpl">${ic('refresh', 's')} Modèle sans IA</button></div>
      ${hasKey ? '' : '<div class="mut" style="margin-top:8px">Ajoute ta clé Gemini dans <a href="#reglages">Réglages</a> pour activer l\'IA. Le modèle sans IA marche déjà.</div>'}</div></div>

  <div class="card"><h2>Où en es-tu avec lui?</h2>
    <div class="steps">${PIPE.map((s, i) => { const cur = PIPE.indexOf(p.status), on = p.status === s, done = cur > i;
      return `<button class="${on ? 'on' : done ? 'done' : ''}" data-act="status" data-n="${p.n}" data-s="${s}"><b>${done ? '✓' : i + 1}</b>${s === 'nouveau' ? 'Nouveau' : s[0].toUpperCase() + s.slice(1)}</button>`; }).join('')}</div>
    <div class="btns"><button class="sm ${p.status === 'rejeté' ? 'primary' : 'ghost danger'}" data-act="status" data-n="${p.n}" data-s="rejeté">Pas intéressé</button></div>
    ${p.contactedAt ? `<div class="mut">Contacté le ${h(new Date(p.contactedAt).toLocaleString('fr-CA', { dateStyle: 'medium', timeStyle: 'short' }))}</div>` : ''}
    <label for="nt">Notes</label><textarea id="nt" data-field="notes" style="min-height:80px" placeholder="Ce qu'il a répondu, quand relancer…">${h(p.notes)}</textarea>
    <div class="btns"><button class="ghost danger sm" data-act="delete" data-n="${p.n}">${ic('trash', 's')} Supprimer ce prospect</button></div></div></div>`;
}
function viewAdd() {
  return `<div class="view"><h1>Ajouter un prospect</h1><p class="mut">Un commerce trouvé ailleurs (Facebook, bouche à oreille…). Ses messages sont prêts tout de suite.</p>
  <div class="card"><label>Nom *</label><input id="a_name" autocomplete="off"><label>Type d'entreprise</label><input id="a_cat" placeholder="ex.: salon de coiffure">
  <div class="grid2"><div><label>Site web</label><input id="a_web" placeholder="https://"></div><div><label>Téléphone</label><input id="a_tel" inputmode="tel"></div>
  <div><label>Page Facebook</label><input id="a_fb"></div><div><label>Instagram</label><input id="a_ig"></div></div>
  <label>Courriel</label><input id="a_mail" inputmode="email"><label>Notes</label><textarea id="a_nt" style="min-height:80px"></textarea>
  <div class="btns"><button class="primary block" data-act="add">${ic('plus')} Ajouter le prospect</button></div></div></div>`;
}
let openAgent = '';
function viewAgents() {
  const cnt = (x) => { const m = S.prospects.filter((p) => p.agentId === x.id); return `${m.length} prospect(s) · ${m.filter((p) => p.status !== 'nouveau').length} contacté(s) ou traité(s)`; };
  return `<div class="view"><button class="back ghost sm" data-act="back" style="border:0;padding:4px 6px;min-height:32px">${ic('back', 's')} Retour</button>
  <h1>Prospecteurs</h1>
  <p class="mut">Choisis qui prospecte avant de lancer la recherche (écran Aujourd'hui). Chaque prospecteur a sa signature et ses coordonnées, utilisées dans les messages.</p>
  ${S.agents.map((x) => `<details class="set" ${x.id === S.activeAgent || x.id === openAgent ? 'open' : ''}><summary><span class="n">${h(initials(x.name))}</span>${h(x.name)}${x.id === S.activeAgent ? '&nbsp;<span class="tag ok">Actif</span>' : ''}</summary><div class="in">
    <label>Nom du prospecteur</label><input id="ag_name_${x.id}" value="${h(x.name)}">
    <label>Entreprise ou titre (facultatif)</label><input id="ag_role_${x.id}" value="${h(x.role)}" placeholder="ex.: Studio RDP">
    <div class="grid2"><div><label>Courriel</label><input id="ag_email_${x.id}" inputmode="email" value="${h(x.email)}"></div>
    <div><label>Téléphone</label><input id="ag_phone_${x.id}" inputmode="tel" value="${h(x.phone)}" placeholder="819 000-0000"></div></div>
    <label>Site web</label><input id="ag_web_${x.id}" value="${h(x.website)}">
    <label>Signature</label><textarea id="ag_sig_${x.id}" style="min-height:120px">${h(x.signature)}</textarea>
    <div class="btns"><button class="ghost sm" data-act="regensig" data-id="${x.id}">${ic('refresh', 's')} Régénérer depuis les champs</button></div>
    <div class="mut">${cnt(x)}</div>
    <div class="btns"><button class="primary" data-act="saveagent" data-id="${x.id}">${ic('check', 's')} Enregistrer</button>
    ${x.id !== S.activeAgent ? `<button data-act="setagent" data-id="${x.id}">Utiliser ce prospecteur</button>` : ''}
    ${S.agents.length > 1 ? `<button class="ghost danger" data-act="delagent" data-id="${x.id}">Supprimer</button>` : ''}</div></div></details>`).join('')}
  <div class="btns"><button class="primary block" data-act="addagent">${ic('plus')} Ajouter un prospecteur</button></div></div>`;
}
function viewSettings() {
  const s = S.settings, p = s.profile;
  const ck = (id, v, label) => `<label class="ck"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}><span>${label}</span></label>`;
  const sec = (n, title, body, open) => `<details class="set" ${open ? 'open' : ''}><summary><span class="n">${n}</span>${title}</summary><div class="in">${body}</div></details>`;
  return `<div class="view"><h1>Réglages</h1>
  <div class="card row sb"><div><b>Prospecteurs</b><div class="mut">Signature et coordonnées de chaque agent</div></div><a class="btn" href="#agents">Gérer</a></div>
  ${sec(1, 'Clé Gemini (gratuite)', `<p class="mut">Va sur <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>, connecte-toi avec Google, crée une clé et colle-la ici. Elle reste sur ton téléphone.</p>
    <input id="s_key" type="password" value="${h(s.geminiKey)}" placeholder="AIza…" autocomplete="off">
    <div class="btns"><button data-act="testkey">${ic('check', 's')} Tester la clé et charger les modèles</button></div>
    <label for="s_model">Modèle</label><select id="s_model">${(s.models.length ? s.models : [s.model]).filter(Boolean).map((m) => `<option ${m === s.model ? 'selected' : ''}>${h(m)}</option>`).join('') || '<option value="">(teste la clé d\'abord)</option>'}</select>
    ${ck('s_auto', s.autoModel, 'Changer automatiquement de modèle si la limite gratuite est atteinte (recommandé)')}`, !s.geminiKey)}
  ${sec(2, 'Ton entreprise', `<label>Nom</label><input id="p_business_name" value="${h(p.business_name)}">
    <label>Site web</label><input id="p_website" value="${h(p.website)}">
    <label>Ta phrase de présentation (utilisée dans les messages)</label><textarea id="p_pitch" style="min-height:70px">${h(p.pitch)}</textarea>
    <label>Services offerts</label><textarea id="p_services">${h(p.services)}</textarea>
    <label>Offre / angle commercial</label><textarea id="p_offer" style="min-height:80px">${h(p.offer)}</textarea>
    <label>Style d'écriture</label><textarea id="p_tone" style="min-height:70px">${h(p.tone)}</textarea>`, false)}
  ${sec(3, 'Messages', `<label for="s_tone">Ton par défaut</label><select id="s_tone">${Object.keys(TONES).map((k) => `<option value="${k}" ${s.tone === k ? 'selected' : ''}>${{ chaleureux: 'Chaleureux', direct: 'Direct', court: 'Très court', decontracte: 'Décontracté' }[k]}</option>`).join('')}</select>
    ${ck('s_vous', s.vouvoiement, 'Vouvoyer les prospects')}
    <label for="s_goal">Objectif quotidien (prospects à contacter)</label><input type="number" id="s_goal" value="${s.dailyGoal}" min="1" max="100" inputmode="numeric">
    <div class="mut" style="margin-top:8px">Après avoir changé le vouvoiement, ouvre un prospect et appuie sur « Modèle sans IA » ou « Tout réécrire ».</div>`, false)}
  ${sec(4, 'Recherche', `<div class="grid2"><div><label>Prospects par lancement</label><input type="number" id="s_per" value="${s.perRun}" min="1" max="50" inputmode="numeric"></div>
    <div><label>Pause entre analyses (sec)</label><input type="number" id="s_delay" value="${s.delaySec}" min="12" max="60" inputmode="numeric"></div></div>
    <label>Villes (une par ligne, nom exact comme sur OpenStreetMap)</label><textarea id="s_areas" style="min-height:70px">${h(s.areas.join('\n'))}</textarea>
    <label>Catégories</label>${Object.keys(GROUPS).map((g, i) => ck('g_' + i, s.groups.includes(g), h(g))).join('')}
    ${ck('s_nocontact', s.includeNoContact, 'Inclure les commerces sans aucune coordonnée')}
    ${ck('s_deep', s.autoDeep, "Chercher leurs pages Facebook et Instagram sur Google avec l'IA à chaque recherche (utilise plus du quota gratuit)")}
    <label>Une entreprise est « nouvelle » pendant (jours)</label><input type="number" id="s_new" value="${s.newDays}" min="30" max="730" inputmode="numeric">
    <label>Noms à ignorer (chaînes)</label><textarea id="s_excl" style="min-height:110px">${h(s.exclude.join('\n'))}</textarea>`, false)}
  ${sec(5, 'Avancé', `${ck('s_tools', s.useTools, "Laisser l'IA consulter le site web et chercher sur le web pendant l'analyse (plus lent, utilise plus du quota gratuit)")}`, false)}
  <div class="btns"><button class="primary block" data-act="savesettings">${ic('check')} Enregistrer</button></div>
  ${sec(6, 'Sauvegarde et remise à zéro', `<p class="mut">Tes données sont dans ce navigateur. Exporte une copie de temps en temps.</p>
    <div class="btns"><button data-act="export">Exporter</button><label class="btn" style="margin:0">Restaurer<input type="file" id="imp" accept=".json" hidden></label></div>
    <h3 style="margin-top:20px">Travailler à plusieurs</h3>
    <p class="mut">Chaque prospecteur exporte son fichier. « Fusionner » ajoute les prospects de l'autre et garde le statut le plus avancé: un commerce déjà contacté par quelqu'un d'autre sera marqué comme tel, pour éviter les doublons.</p>
    <div class="btns"><label class="btn" style="margin:0">Fusionner un fichier<input type="file" id="mrg" accept=".json" hidden></label></div>
    <h3 style="margin-top:20px">Recommencer à zéro</h3>
    <p class="mut">Efface les prospects trouvés et repart de la première catégorie. Tes réglages et ta clé Gemini restent.</p>
    ${ck('r_keep', true, 'Garder les prospects déjà contactés, en réponse ou clients')}
    <div class="btns"><button class="danger" data-act="resetsearch">${ic('refresh', 's')} Recommencer les recherches</button>
    <button class="ghost danger" data-act="resetall">${ic('trash', 's')} Tout effacer, réglages inclus</button></div>`, false)}</div>`;
}

/* ---------- rendu ---------- */
function paintStatus() {
  const n = S.prospects.filter((p) => p.status === 'nouveau').length;
  const sub = $('sub'); if (sub && S.agents.length) sub.textContent = activeAgent().name + ' · Drummondville';
  $('status').innerHTML = RUN.active ? '<span class="pill live"><span class="dot"></span>En cours</span>' : `<span class="pill">🎯 ${n}</span>`;
}
function paintRun() {
  const b = $('runbox');
  if (!b) return;
  if (!RUN.active && !RUN.log.length) { b.innerHTML = ''; return; }
  const pct = RUN.total ? Math.round(RUN.done / RUN.total * 100) : 0;
  b.innerHTML = `<div class="runcard"><div class="row sb"><b>${RUN.active ? '⏳ ' + h(RUN.label || 'En cours') : 'Dernière exécution'}</b>
    ${RUN.active ? `<button class="sm" data-act="stop">${ic('stop', 's')} Arrêter</button>` : '<button class="sm ghost" data-act="clearlog">Fermer</button>'}</div>
    ${RUN.total ? `<div class="bar"><i style="width:${pct}%"></i></div><div class="mut">${RUN.done} / ${RUN.total} personnalisés par l'IA</div>` : ''}
    <details><summary>Voir le détail</summary><div class="log">${h(RUN.log.join('\n'))}</div></details></div>`;
  const l = b.querySelector('.log'); if (l) l.scrollTop = l.scrollHeight;
  paintStatus();
}
function render() {
  const hash = location.hash.replace('#', '') || 'todo';
  const tabs = [['todo', 'home', "Aujourd'hui"], ['tous', 'users', 'Prospects'], ['ajouter', 'plus', ''], ['reglages', 'sliders', 'Réglages']];
  const act = hash.startsWith('p-') ? 'tous' : hash === 'agents' ? 'reglages' : hash;
  $('tabs').innerHTML = tabs.map(([k, i, l]) => (k === 'ajouter'
    ? `<a class="fab ${act === k ? 'on' : ''}" href="#ajouter" aria-label="Ajouter">${ic(i)}</a>`
    : `<a class="${act === k ? 'on' : ''}" href="#${k}">${ic(i)}<span>${l}</span></a>`)).join('');
  let html;
  if (hash.startsWith('p-')) html = viewDetail(parseInt(hash.slice(2), 10));
  else if (hash === 'ajouter') html = viewAdd();
  else if (hash === 'reglages') html = viewSettings();
  else if (hash === 'agents') html = viewAgents();
  else if (hash === 'tous') html = viewList();
  else html = viewToday();
  $('app').innerHTML = html;
  paintRun(); paintStatus();
  if ($('foot')) $('foot').textContent = `RDP AI · version ${APP_VERSION} · mise à jour le ${new Date(APP_DATE + 'T12:00:00').toLocaleDateString('fr-CA', { dateStyle: 'long' })}`;
}
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

/* ---------- événements ---------- */
const val = (id) => ($(id) ? $(id).value : '');
const mailtoFor = (p) => `mailto:${p.email}?subject=${encodeURIComponent(val('es') || p.drafts?.email_subject || '')}&body=${encodeURIComponent(val('eb') || p.drafts?.email_body || '')}`;
const curP = () => { const m = /^p-(\d+)$/.exec(location.hash.slice(1)); return m ? S.prospects.find((x) => x.n === parseInt(m[1], 10)) : null; };
let saveT;
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'q') { curQ = t.value; $('plist').innerHTML = plistHtml(); return; }
  if (t.dataset.count && $(t.dataset.count)) $(t.dataset.count).textContent = wc(t.value) + ' mots';
  const f = t.dataset.field, p = curP();
  if (f && p) {
    if (f === 'notes') p.notes = t.value;
    else { p.drafts = p.drafts || localDrafts(p); p.drafts[f] = t.value; p.drafts.edited = true; }
    clearTimeout(saveT); saveT = setTimeout(save, 400);
  }
});
document.addEventListener('change', async (e) => {
  if (e.target.id === 'sort') { curSort = e.target.value; $('plist').innerHTML = plistHtml(); return; }
  if (e.target.id === 'agentSel') { S.activeAgent = e.target.value; save(); paintStatus(); toast('Prospecteur: ' + activeAgent().name); return; }
  if (e.target.dataset.social) {
    const p = curP(), k = e.target.dataset.social, raw = e.target.value.trim(); if (!p) return;
    const u = k === 'facebook' ? fbUrl(raw) : igUrl(raw);
    if (raw && !u) { toast('Ce lien ne ressemble pas à une page ' + (k === 'facebook' ? 'Facebook' : 'Instagram')); return; }
    setSocial(p, k, u, 'moi'); save(); render(); toast(u ? 'Page enregistrée ✓' : 'Page retirée'); return;
  }
  if (e.target.id === 'p_agent') { swapAgent(curP(), e.target.value); return; }
  if ((e.target.id !== 'imp' && e.target.id !== 'mrg') || !e.target.files[0]) return;
  try {
    const data = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(data.prospects)) throw new Error('fichier invalide');
    if (e.target.id === 'imp') { S = normalize(data); migrate(); save(); toast('Sauvegarde restaurée ✓'); }
    else { const r = mergeData(data); migrate(); save(); toast(`Fusion: ${r.added} nouveau(x), ${r.upd} mis à jour`, 5000); }
    render();
  } catch (err) { toast('Import impossible: ' + err.message); }
});
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act, n = parseInt(b.dataset.n, 10);
  const p = Number.isNaN(n) ? curP() : S.prospects.find((x) => x.n === n);
  switch (act) {
    case 'run': runBatch(S.settings.perRun); break;
    case 'step': S.settings.perRun = Math.max(1, Math.min(50, S.settings.perRun + parseInt(b.dataset.d, 10))); save(); $('runN').textContent = S.settings.perRun; break;
    case 'stop': RUN.stop = true; break;
    case 'clearlog': RUN.log = []; paintRun(); break;
    case 'back': if (history.length > 1) history.back(); else location.hash = '#todo'; break;
    case 'filter': curFilter = b.dataset.f; render(); break;
    case 'tab': {
      curTab = b.dataset.t;
      document.querySelectorAll('#seg button').forEach((x) => x.classList.toggle('on', x.dataset.t === curTab));
      document.querySelectorAll('.panel').forEach((x) => x.classList.toggle('on', x.dataset.p === curTab));
      break;
    }
    case 'copy': {
      try { await navigator.clipboard.writeText(val(b.dataset.id)); toast('Copié ✓'); } catch (err) { $(b.dataset.id).select(); toast('Sélectionné: copie-le manuellement'); }
      break;
    }
    case 'copyopen': {
      const text = val(b.dataset.id);
      try { navigator.clipboard.writeText(text).then(() => toast('Message copié: colle-le dans la conversation ✓', 3500)).catch(() => toast('Copie manuelle nécessaire')); } catch (err) { /* ignore */ }
      window.open(b.dataset.url, '_blank', 'noopener');
      break;
    }
    case 'mail': if (p && p.email) location.href = mailtoFor(p); break;
    case 'status':
      if (!p) break;
      p.status = b.dataset.s;
      if (p.status === 'nouveau') { p.contactedAt = null; p.contactedBy = ''; }
      else if (p.status !== 'rejeté' && !p.contactedBy) { p.contactedAt = p.contactedAt || new Date().toISOString(); p.contactedBy = agentOf(p).name; }
      if (p.status === 'contacté') toast('Bravo, un de plus ✓');
      save(); render(); break;
    case 'delete':
      if (p && confirm('Supprimer ce prospect?')) { S.prospects = S.prospects.filter((x) => x !== p); save(); location.hash = '#todo'; } break;
    case 'tpl':
      if (p && (!p.drafts?.edited || confirm('Remplacer tes modifications par le modèle?'))) { p.drafts = localDrafts(p); save(); render(); toast('Modèle appliqué'); } break;
    case 'findnew': await busy('Recherche des nouvelles entreprises', findNew); break;
    case 'shownew': curFilter = 'new'; location.hash = '#tous'; break;
    case 'deepall': await busy('Recherche des pages Facebook et Instagram', async () => { const x = await deepBatch(S.settings.perRun); toast(`${x} page(s) trouvée(s)`, 4000); }); break;
    case 'deepone': if (p) {
      p.siteRead = false;
      const ok = await busy('Recherche approfondie: ' + p.name, () => deepContacts(p));
      if (ok) toast(p.instagram && p.facebook ? 'Facebook et Instagram trouvés ✓' : p.instagram ? 'Instagram trouvé ✓' : p.facebook ? 'Facebook trouvé, pas Instagram' : Object.keys(p.cand || {}).length ? 'Page possible: à confirmer' : 'Aucune page trouvée', 4000);
    } break;
    case 'usecand': if (p) { setSocial(p, b.dataset.k, b.dataset.u, 'moi'); save(); render(); toast('Page enregistrée ✓'); } break;
    case 'reanalyze': if (p) await busy('Analyse: ' + p.name, () => analyzeProspect(p)); break;
    case 'gen': {
      if (!p) break;
      const k = b.dataset.k === 'tous' ? 'tous' : { email: 'courriel', dm: 'dm', call: 'appel' }[curTab];
      const opts = { tone: val('g_tone') || S.settings.tone, instruction: val('g_ins').trim(), web: !!$('g_web')?.checked, kinds: k };
      const ok = await busy('Rédaction pour ' + p.name, () => writeMessages(p, opts));
      if (ok) toast('Message réécrit ✨');
      break;
    }
    case 'add': {
      const name = val('a_name').trim(); if (!name) { toast('Le nom est requis'); break; }
      const np = newProspect({ osm: 'man:' + Date.now(), name, category: val('a_cat').trim(), phone: val('a_tel').trim(), website: webUrl(val('a_web')),
        facebook: fbUrl(val('a_fb')), instagram: igUrl(val('a_ig')), email: val('a_mail').trim(), address: '', notes: val('a_nt').trim() });
      S.prospects.push(np); S.seen[np.osm] = 1; save(); location.hash = '#p-' + np.n; toast('Prospect ajouté ✓');
      break;
    }
    case 'testkey': {
      S.settings.geminiKey = val('s_key').trim(); save();
      b.disabled = true; b.textContent = 'Test en cours…';
      try { const l = await loadModels(); toast(`Clé valide ✓ (${l.length} modèles)`); } catch (err) { toast(err.message, 4000); }
      render(); break;
    }
    case 'savesettings': {
      const s = S.settings;
      s.geminiKey = val('s_key').trim(); s.model = val('s_model') || s.model; s.autoModel = $('s_auto').checked; s.useTools = $('s_tools').checked;
      s.vouvoiement = $('s_vous').checked; s.tone = val('s_tone');
      s.dailyGoal = Math.max(1, Math.min(100, parseInt(val('s_goal'), 10) || 5));
      s.perRun = Math.max(1, Math.min(50, parseInt(val('s_per'), 10) || 10)); s.delaySec = Math.max(12, Math.min(60, parseInt(val('s_delay'), 10) || 12));
      s.areas = lines(val('s_areas')); s.exclude = lines(val('s_excl')); s.includeNoContact = $('s_nocontact').checked;
      s.autoDeep = $('s_deep').checked; s.newDays = Math.max(30, Math.min(730, parseInt(val('s_new'), 10) || 180));
      s.groups = Object.keys(GROUPS).filter((g, i) => $('g_' + i).checked);
      for (const k of Object.keys(s.profile)) if ($('p_' + k)) s.profile[k] = val('p_' + k).trim();
      save(); toast('Réglages enregistrés ✓'); break;
    }
    case 'export': {
      const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'prospection-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
      break;
    }
    case 'regensig': {
      const id = b.dataset.id;
      $('ag_sig_' + id).value = buildSig({ name: val('ag_name_' + id), role: val('ag_role_' + id), phone: val('ag_phone_' + id), email: val('ag_email_' + id), website: val('ag_web_' + id) });
      break;
    }
    case 'saveagent': {
      const x = S.agents.find((q) => q.id === b.dataset.id), id = b.dataset.id;
      if (!x) break;
      const oldSig = x.signature, oldAuto = buildSig(x);
      Object.assign(x, { name: val('ag_name_' + id).trim() || x.name, role: val('ag_role_' + id).trim(), email: val('ag_email_' + id).trim(),
        phone: val('ag_phone_' + id).trim(), website: val('ag_web_' + id).trim() });
      const sigIn = val('ag_sig_' + id).trim();
      x.signature = !sigIn || sigIn === oldAuto ? buildSig(x) : sigIn;
      const n = refreshAgentDrafts(x, oldSig); save(); render();
      toast(n ? `Enregistré ✓ (${n} message(s) mis à jour)` : 'Enregistré ✓'); break;
    }
    case 'setagent': S.activeAgent = b.dataset.id; save(); render(); toast('Prospecteur actif: ' + activeAgent().name); break;
    case 'delagent': {
      if (S.agents.length < 2 || !confirm('Supprimer ce prospecteur? Ses prospects seront réassignés au premier de la liste.')) break;
      S.agents = S.agents.filter((q) => q.id !== b.dataset.id);
      if (S.activeAgent === b.dataset.id) S.activeAgent = S.agents[0].id;
      S.prospects.forEach((p) => { if (p.agentId === b.dataset.id) p.agentId = S.agents[0].id; });
      save(); render(); break;
    }
    case 'addagent': {
      const x = { id: uid('a_'), ...DEFAULT_AGENT, name: 'Nouveau prospecteur' };
      x.signature = buildSig(x); S.agents.push(x); openAgent = x.id; save(); render(); toast('Prospecteur ajouté: modifie son nom et ses coordonnées');
      setTimeout(() => $('ag_name_' + x.id)?.focus(), 50); break;
    }
    case 'resetsearch': {
      const kept = $('r_keep')?.checked ? S.prospects.filter((x) => x.status !== 'nouveau') : [];
      const gone = S.prospects.length - kept.length;
      if (!confirm(`Supprimer ${gone} prospect(s) et recommencer les recherches du début?\nConseil: exporte d'abord une sauvegarde.`)) break;
      S.prospects = kept; S.seen = {}; kept.forEach((x) => { S.seen[x.osm] = 1; });
      S.comboIdx = 0; S.lastRun = null; save();
      RUN.log = []; toast('Recherches remises à zéro ✓'); location.hash = '#todo'; render(); break;
    }
    case 'resetall': {
      if (!confirm('Tout effacer: prospects, réglages et clé Gemini?')) break;
      if (!confirm('Dernière confirmation: cette action est définitive.')) break;
      S = defaults(); migrate(); RUN.log = []; save(); toast('Tout a été effacé'); location.hash = '#todo'; render(); break;
    }
    default: break;
  }
});

if (typeof window !== 'undefined') window.PN = { igHandle, igUrl, fbUrl, igDmUrl, looksLike, linksFrom, classifyNew, newOsmQuery, newFromOsm, newFromWeb, findNew, deepContacts, deepBatch, get S() { return S; }, mergeData, swapAgent, buildSig, agentLabel, activeAgent, agentOf, migrate, runBatch, busy, extractJson, overpassQuery, fromOsm, cleanResult, pickDefault, messengerUrl, localDrafts, heuristicScore, hookFor, writeMessages, analyzeProspect, modelChain, newProspect, RUN, render };
render();
