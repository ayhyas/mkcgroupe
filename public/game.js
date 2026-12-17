/* CodeQuest world engine: camera, player stats, NPCs, loot, enemies, LPC character, student API */
const T = 56, DIRS = ['up', 'down', 'left', 'right'], D = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const STATS_NAMES = new Set(['health', 'max_health', 'stamina', 'max_stamina', 'size', 'speed', 'damage', 'coins', 'inventory', 'name', 'x', 'y']);
let LI = 0, W = 1, H = 1, G = null, COL = [], CFG = null, BG = null, tok = 0, busy = false, SP = {}, LVS = [], VW = 8, VH = 6;
const CAM = { x: 0, y: 0 }, S = {}, gc = $('gc'), c = gc.getContext('2d');
const animMs = en => Math.max(30, +(((SP._cfg || {})[en]) || {}).ms || 130);
const IM = {}, img = u => IM[u] || (IM[u] = Object.assign(new Image(), { src: u }));
const sleep = ms => new Promise(r => setTimeout(r, ms)), MS = () => (+$('spd').value) / (S.speed || 1);
const fmt = v => v === true ? 'True' : v === false ? 'False' : v === null ? 'None' : Array.isArray(v) ? '[' + v.map(x => typeof x == 'string' ? "'" + x + "'" : fmt(x)).join(', ') + ']' : String(v);
function log(s, k) { const d = document.createElement('div'); if (k) d.className = k; d.textContent = s; $('out').append(d); $('out').scrollTop = 1e9; }

/* ---------- student variables ---------- */
const getStat = n => n == 'x' ? G.x + 1 : n == 'y' ? G.y + 1 : S[n];
function setStat(n, v) {
  if (n == 'x' || n == 'y') throw new Error(n + ' is read-only: move with walk_right(), walk_up()...');
  if (n == 'name') { S.name = String(v); return; }
  if (n == 'inventory') { if (!Array.isArray(v)) throw new Error('inventory must be a list'); S.inventory = v; return; }
  if (typeof v != 'number') throw new Error(n + ' must be a number, for example ' + n + ' = 10');
  if (n == 'size') v = Math.min(5, Math.max(0.2, v));
  if (n == 'speed') v = Math.min(6, Math.max(0.25, v));
  S[n] = v; if (n == 'health' && v <= 0) die();
}
function die() { if (G.dead) return; G.dead = true; G.st = 'die'; log('💀 Your hero fainted! Press Reset and try again (more health, maybe?).', 'er'); }

/* ---------- world helpers ---------- */
const blocked = (x, y) => x < 0 || y < 0 || x >= W || y >= H || COL[y][x] == '#';
const enemyAt = (x, y) => G.en.find(e => e.hp > 0 && e.x == x && e.y == y), npcAt = (x, y) => G.npcs.find(n => n.x == x && n.y == y);
const solid = (x, y) => blocked(x, y) || enemyAt(x, y) || npcAt(x, y);
const dir = d => { d = String(d).toLowerCase(); if (!D[d]) throw new Error('direction must be "up", "down", "left" or "right"'); return d; };
const num = n => { n = n === undefined ? 1 : n; if (typeof n != 'number') throw new Error('this value must be a number'); return n; };
const need = () => { if (G.dead) throw new Error('Your hero has fainted.'); if (++G.acts > 600) throw new Error('Too many actions: is your loop stuck?'); };
const spend = n => { if (S.stamina < n) { log('😮‍💨 Too tired! Call rest() or raise your stamina variable.', 'sy'); return false; } S.stamina -= n; return true; };
const adj = d => [G.x + D[d][0], G.y + D[d][1]];
function say_(who, text) { G.bubbles = G.bubbles.filter(b => b.who !== who); G.bubbles.push({ who, text, until: performance.now() + 2800 }); }
function pickup() {
  const i = G.it.findIndex(o => o.x == G.x && o.y == G.y); if (i < 0) return;
  const o = G.it.splice(i, 1)[0], a = +o.amount || 1;
  if (o.kind == 'coin') S.coins += a; else if (o.kind == 'health') S.health += a; else if (o.kind == 'stamina') S.stamina += a; else S.inventory.push(o.name);
  log('🎁 Picked up ' + o.name + (o.kind == 'item' ? '' : ' (+' + a + ' ' + o.kind + ')'), 'sy');
}
function enemyTurn() {
  const now = performance.now(), ms = MS();
  for (const e of G.en) {
    if (e.hp <= 0) continue;
    const dx = G.x - e.x, dy = G.y - e.y, dist = Math.abs(dx) + Math.abs(dy);
    const face = (a, b) => a > 0 ? 'right' : a < 0 ? 'left' : b > 0 ? 'down' : 'up';
    if (dist == 1) {
      e.f = face(dx, dy); e.st = 'attack_' + e.f; e.until = now + ms; G.hurtAt = now + 200; S.health -= e.damage;
      log('💢 ' + e.name + ' hits you! Health: ' + Math.max(0, S.health), 'sy');
      if (S.health <= 0) { S.health = 0; die(); }
    } else if (dist <= CFG.rules.aggro) {
      const sx = Math.sign(dx), sy = Math.sign(dy), opts = Math.abs(dx) >= Math.abs(dy) ? [[sx, 0], [0, sy]] : [[0, sy], [sx, 0]];
      for (const [a, b] of opts) { if (!a && !b) continue; const nx = e.x + a, ny = e.y + b;
        if (!solid(nx, ny) && !(nx == G.x && ny == G.y)) { e.x = nx; e.y = ny; e.f = face(a, b); e.st = 'walk_' + e.f; e.until = now + ms; break; } }
    }
  }
}

/* ---------- student API (generators: each yield = one animated beat) ---------- */
function* mv(d, n) {
  d = dir(d); n = num(n);
  for (let i = 0; i < n; i++) {
    need(); G.f = d; const x = G.x + D[d][0], y = G.y + D[d][1];
    if (solid(x, y)) { log(blocked(x, y) ? '🚧 Something is in the way!' : '🚧 Someone is in the way!', 'sy'); G.st = 'idle'; yield 1; return; }
    if (!spend(CFG.rules.walkCost)) { G.st = 'idle'; yield 1; return; }
    G.x = x; G.y = y; G.st = 'walk_' + d; pickup(); enemyTurn(); yield 1;
  }
}
function* listen(t) {
  const norm_ = s => String(s).trim().toLowerCase();
  for (const n of G.npcs) {
    if (Math.abs(n.x - G.x) + Math.abs(n.y - G.y) > 2 || !n.expect || n.done) continue;
    if (norm_(t) == norm_(n.expect)) { n.done = true; say_(n, n.reply || 'Thank you!'); log('💬 ' + n.name + ': ' + (n.reply || 'Thank you!'), 'sy'); if (n.reward) { S.coins += +n.reward; log('🪙 +' + n.reward + ' coins', 'sy'); } }
    else { say_(n, n.hint || 'Sorry, what did you say?'); log('💬 ' + n.name + ': ' + (n.hint || 'Sorry, what did you say?'), 'sy'); }
  }
}
function* say(...a) { const t = a.map(fmt).join(' '); log('💬 ' + S.name + ': ' + t, 'sy'); say_('hero', t); yield* listen(t); yield 4; }
function wearIt(name, color) {
  if (!LPC.cat) throw new Error('Character parts are not installed (ask your teacher to add the lpc folder)');
  const it = findItem(name); if (!it) throw new Error('No part called "' + name + '". Open the Character lab to see the names.');
  if (color && it.variants.length && !it.variants.includes(color)) throw new Error('Colors for ' + it.id + ': ' + it.variants.join(', '));
  LPC.look.parts[it.type] = { id: it.id, variant: color || it.variants[0] || '' }; lpcSave();
}
const API = {
  walk: mv, print: say, say,
  jump: function* (d, n) {
    d = dir(d); n = num(n);
    for (let i = 0; i < n; i++) {
      need(); G.f = d; const x = G.x + 2 * D[d][0], y = G.y + 2 * D[d][1];
      if (!spend(CFG.rules.jumpCost)) { yield 1; return; } G.st = 'jump_' + d;
      if (solid(x, y)) { log('💥 Cannot land there!', 'sy'); yield 1; return; }
      G.x = x; G.y = y; pickup(); enemyTurn(); yield 1;
    }
  },
  attack: function* (d, n) {
    d = dir(d); n = num(n); G.f = d;
    for (let i = 0; i < n; i++) {
      need(); if (!spend(CFG.rules.attackCost)) { yield 1; return; } G.st = 'attack_' + d;
      const e = enemyAt(...adj(d));
      if (e) { e.hp -= S.damage; e.hurt = performance.now(); log(e.hp > 0 ? '⚔️ Hit ' + e.name + '! HP left: ' + e.hp : '⚔️ ' + e.name + ' defeated!', 'sy'); } else log('⚔️ You hit the air...', 'sy');
      enemyTurn(); yield 1;
    }
  },
  idle: function* (d, n) { d = dir(d === undefined ? G.f : d); n = num(n); G.f = d; G.st = 'idle'; yield n; },
  rest: function* (n) { n = num(n); for (let i = 0; i < n; i++) { need(); S.stamina += CFG.rules.restGain; G.st = 'idle'; log('😌 Rested. Stamina: ' + S.stamina, 'sy'); enemyTurn(); yield 1; } },
  talk: function* (d) {
    need(); let n = null;
    if (d === undefined) n = G.npcs.find(q => Math.abs(q.x - G.x) + Math.abs(q.y - G.y) == 1); else { d = dir(d); G.f = d; n = npcAt(...adj(d)); }
    if (!n) { log('🗨️ Nobody to talk to there.', 'sy'); yield 1; return null; }
    const line = n.lines && n.lines.length ? n.lines[n.i++ % n.lines.length] : '...'; say_(n, line); log('💬 ' + n.name + ': ' + line, 'sy'); yield 4; return line;
  },
  enemy_ahead: d => !!enemyAt(...adj(dir(d))), npc_ahead: d => !!npcAt(...adj(dir(d))), wall_ahead: d => blocked(...adj(dir(d))),
  at_goal: () => !!CFG.goal && G.x == CFG.goal.x && G.y == CFG.goal.y,
  len: a => a.length, str: fmt, int: v => Math.trunc(+v), append: (a, v) => { if (!Array.isArray(a)) throw new Error('append needs a list'); a.push(v); return null; },
  range: (a, b, s = 1) => { if (b === undefined) { b = a; a = 0; } const o = []; for (let i = a; s > 0 ? i < b : i > b; i += s) { o.push(i); if (o.length > 5000) break; } return o; },
  /* --- character: every function name says what it changes; the first argument is the style, the second the color --- */
  set_body: function* (t) { setBody(t); yield 1; },
  body: function* (t) { setBody(t); yield 1; },
  set_skin: function* (color) { setSkin(color); yield 1; },
  set_hair: function* (style, color) { equip('hair', style, color); yield 1; },
  wear_shirt: function* (style, color) { equip('shirt', style, color); yield 1; },
  wear_pants: function* (style, color) { equip('pants', style, color); yield 1; },
  wear_shoes: function* (style, color) { equip('shoes', style, color); yield 1; },
  wear_hat: function* (style, color) { equip('hat', style, color); yield 1; },
  wear_cape: function* (style, color) { equip('cape', style, color); yield 1; },
  wear_gloves: function* (style, color) { equip('gloves', style, color); yield 1; },
  hold_weapon: function* (style, color) { equip('weapon', style, color); yield 1; },
  set_beard: function* (style, color) { equip('beard', style, color); yield 1; },
  change_color: function* (slot, color) { recolor(slot, color); yield 1; },
  remove: function* (slot) { unequip(slot); yield 1; },
  list_styles: slot => styleList(slot),
  list_colors: slot => colorList(slot),
  list_slots: () => Object.keys(SLOTS),
  show_look: function* () { const L = LPC.look, o = ['body: ' + L.body]; for (const [k, p] of Object.entries(L.parts)) o.push(k + ': ' + p.id + (p.variant ? ' (' + p.variant + ')' : '')); log('🧍 ' + o.join(' · '), 'sy'); yield 1; },
  /* older names still work */
  wear: function* (name, color) { wearIt(name, color); yield 1; },
  strip: function* (type) { unequip(type); yield 1; },
  reset_look: function* () { LPC.look = { body: 'male', parts: {} }; lpcDefaults(); lpcSave(); yield 1; },
};
for (const d of DIRS) API['walk_' + d] = function* (n) { yield* mv(d, n); };

/* ---------- LPC character (parts come from the lpc folder on the server) ---------- */
const LPC = { cat: null, look: { body: 'male', parts: {} }, on: false, sheets: {}, pend: {} };
const findItem = q => { q = String(q).toLowerCase().trim().replace(/\s+/g, '_'); const I = LPC.cat; return I.find(i => i.id == q) || I.find(i => i.id.endsWith('_' + q)) || I.find(i => i.name.toLowerCase().replace(/\s+/g, '_') == q); };
/* Slots = the friendly names students use. Each one maps to the real LPC generator part types (matched by name, so it works with any LPC version). */
const SLOTS = { hair: /hair/, shirt: /torso|shirt|clothes|jacket/, pants: /legs|pants|trouser/, shoes: /feet|shoe|boot/, hat: /hat|head.?wear|helm|hood/, cape: /cape|cloak/, gloves: /glove|arm.?guard|bracer/, weapon: /weapon|sword|staff|bow/, beard: /beard|facial/ };
const DEFAULT_LOOK = { hair: /plain|short|messy|bangs/, shirt: /long.?sleeve|shirt|tunic/, pants: /pants|jeans|trouser/, shoes: /shoes|boots/ };
const BODIES = ['male', 'female', 'muscular', 'teen', 'child', 'pregnant'];
const slotName = s => { s = String(s).toLowerCase().trim(); if (!SLOTS[s]) throw new Error('slot must be one of: ' + Object.keys(SLOTS).join(', ')); return s; };
const slotItems = s => (LPC.cat || []).filter(i => SLOTS[s].test(i.type.toLowerCase()) && !/^(body|head)$/.test(i.type));
function needCat() { if (!LPC.cat) throw new Error('Character parts are not installed (ask your teacher to add the lpc folder)'); }
function pickStyle(slot, style) {
  needCat(); const I = slotItems(slot); if (!I.length) throw new Error('This game has no "' + slot + '" parts installed');
  const q = String(style).toLowerCase().trim().replace(/\s+/g, '_');
  return I.find(i => i.id == q) || I.find(i => i.id.endsWith('_' + q)) || I.find(i => i.name.toLowerCase().replace(/\s+/g, '_') == q) || I.find(i => i.id.includes(q));
}
function equip(slot, style, color) {
  slot = slotName(slot); needCat();
  if (style === undefined || style === null) throw new Error(slot + ' needs a style, for example ' + (slotItems(slot)[0] ? '"' + slotItems(slot)[0].id + '"' : '"name"') + '. Try list_styles("' + slot + '")');
  const it = pickStyle(slot, style);
  if (!it) throw new Error('No ' + slot + ' style "' + style + '". Examples: ' + slotItems(slot).slice(0, 6).map(i => i.id).join(', ') + '. Use list_styles("' + slot + '")');
  if (color !== undefined && color !== null && it.variants.length && !it.variants.includes(color)) throw new Error('Colors for ' + it.id + ': ' + it.variants.join(', '));
  for (const k of Object.keys(LPC.look.parts)) if (k !== it.type && SLOTS[slot].test(k) && !/^(body|head)$/.test(k)) delete LPC.look.parts[k];
  LPC.look.parts[it.type] = { id: it.id, variant: color || it.variants[0] || '' }; lpcSave();
}
function worn(slot) { slot = slotName(slot); return Object.entries(LPC.look.parts).find(([k]) => SLOTS[slot].test(k.toLowerCase()) && !/^(body|head)$/.test(k)); }
function recolor(slot, color) {
  slot = slotName(slot); needCat(); const w = worn(slot); if (!w) throw new Error('You are not wearing any ' + slot + '. Use ' + (slot == 'hair' ? 'set_hair' : slot == 'weapon' ? 'hold_weapon' : 'wear_' + slot) + '("style") first.');
  const it = LPC.cat.find(i => i.id == w[1].id);
  if (!it.variants.length) throw new Error(it.id + ' has only one color');
  if (!it.variants.includes(color)) throw new Error('Colors for ' + it.id + ': ' + it.variants.join(', '));
  w[1].variant = color; lpcSave();
}
function unequip(slot) {
  needCat(); const s = String(slot).toLowerCase().trim();
  if (SLOTS[s]) { for (const k of Object.keys(LPC.look.parts)) if (SLOTS[s].test(k.toLowerCase()) && !/^(body|head)$/.test(k)) delete LPC.look.parts[k]; }
  else if (LPC.look.parts[s] && !/^(body|head)$/.test(s)) delete LPC.look.parts[s];
  else throw new Error('slot must be one of: ' + Object.keys(SLOTS).join(', '));
  lpcSave();
}
function setBody(t) {
  t = String(t).toLowerCase(); if (!BODIES.includes(t)) throw new Error('body type must be ' + BODIES.join(', '));
  LPC.look.body = t; lpcSave();
}
function setSkin(color) {
  needCat(); const b = LPC.cat.find(i => i.id == 'body'), cols = b ? b.variants : [];
  if (!cols.includes(color)) throw new Error('Skin colors: ' + cols.join(', '));
  for (const k of ['body', 'head']) { const p = LPC.look.parts[k], it = p && LPC.cat.find(i => i.id == p.id); if (it && it.variants.includes(color)) p.variant = color; }
  lpcSave();
}
function styleList(slot) { slot = slotName(slot); needCat(); return slotItems(slot).map(i => i.id); }
function colorList(slot) {
  needCat(); const s = String(slot).toLowerCase();
  if (s == 'skin' || s == 'body') { const b = LPC.cat.find(i => i.id == 'body'); return b ? b.variants.slice() : []; }
  slot = slotName(slot); const w = worn(slot); const it = w && LPC.cat.find(i => i.id == w[1].id); return it ? it.variants.slice() : [];
}
function lpcDefaults(force) {
  const I = LPC.cat, L = LPC.look; if (!I) return;
  const b = I.find(i => i.id == 'body'); if (b && !L.parts[b.type]) L.parts[b.type] = { id: b.id, variant: b.variants[0] || '' };
  if (!L.parts.head) { const h = I.find(i => i.type == 'head' && /human/.test(i.id) && /male/.test(i.id)) || I.find(i => i.type == 'head' && /human/.test(i.id)) || I.find(i => i.type == 'head'); if (h) L.parts.head = { id: h.id, variant: h.variants[0] || '' }; }
  for (const [slot, re] of Object.entries(DEFAULT_LOOK)) {   /* a new hero starts dressed: hair, shirt, pants and shoes */
    if (worn(slot)) continue; const c = slotItems(slot); const it = c.find(i => re.test(i.id)) || c[0]; if (it) L.parts[it.type] = { id: it.id, variant: it.variants[0] || '' };
  }
}
function lpcSave() { try { localStorage.setItem('cq_look', JSON.stringify({ v: 2, look: LPC.look })); } catch (e) {} }
async function lpcInit() {
  try {
    const r = await fetch('/api/lpc/catalog').then(r => r.json()); if (!r.items) return;
    LPC.cat = r.items; LPC.on = true;   /* the default hero is already dressed */
    try { const s = JSON.parse(localStorage.getItem('cq_look') || '{}'); if (s.v == 2 && s.look) LPC.look = s.look; } catch (e) {}
    lpcDefaults(); lpcSave(); labList();
  } catch (e) {}
}
function lpcSheet(anim) {
  const key = JSON.stringify(LPC.look) + anim, cur = LPC.sheets[anim];
  if (cur && cur.key == key) return cur.cv;
  if (!LPC.pend[key]) {
    LPC.pend[key] = 1; const L = LPC.look, layers = [];
    for (const p of Object.values(L.parts)) {
      const it = LPC.cat.find(i => i.id == p.id); if (!it || (it.anims.length && !it.anims.includes(anim))) continue;
      for (const ly of it.layers) { const base = ly.bt[L.body]; if (!base) continue; layers.push({ z: ly.z, u: '/lpc/spritesheets/' + base + anim + (it.variants.length ? '/' + (p.variant || it.variants[0]) : '') + '.png' }); }
    }
    layers.sort((a, b) => a.z - b.z);
    Promise.all(layers.map(l => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = l.u; }))).then(ims => {
      ims = ims.filter(Boolean); if (!ims.length) return; const cv = document.createElement('canvas');
      cv.width = Math.max(...ims.map(i => i.width)); cv.height = Math.max(...ims.map(i => i.height)); const x = cv.getContext('2d');
      ims.forEach(i => x.drawImage(i, 0, 0)); LPC.sheets[anim] = { key, cv }; delete LPC.pend[key];
    });
  }
  return cur ? cur.cv : null;
}
function lpcFrame(st, now, f) {
  const b = st.split('_'), base = b[0], d = b[1] || f || 'down', anim = { idle: 'idle', walk: 'walk', attack: 'slash', jump: 'jump', hurt: 'hurt', die: 'hurt' }[base] || 'idle', cv = lpcSheet(anim); if (!cv) return null;
  const cols = Math.max(1, Math.round(cv.width / 64)), rows = Math.max(1, Math.round(cv.height / 64)), row = rows == 1 ? 0 : { up: 0, left: 1, down: 2, right: 3 }[d] ?? 2;
  return [cv, (base == 'die' ? cols - 1 : Math.floor(now / animMs('hero')) % cols) * 64, row * 64];
}
function labList() {
  const q = ($('labq').value || '').toLowerCase(), by = {};
  (LPC.cat || []).filter(i => !q || (i.id + i.name + i.type).toLowerCase().includes(q)).forEach(i => (by[i.type] = by[i.type] || []).push(i));
  $('labl').innerHTML = Object.keys(by).sort().map(t => '<b>' + t + '</b>: ' + by[t].slice(0, 60).map(i => '<a href="#" data-w="' + i.id + '" title="' + i.name + (i.variants.length ? ' (colors: ' + i.variants.join(', ') + ')' : '') + '">' + i.id + '</a>').join(' · ')).join('<br>') || 'No parts found';
}

/* ---------- level loading ---------- */
function load(n) {
  LI = n; const L = LVS[n], w = norm(L); CFG = w.cfg; COL = w.map; H = COL.length; W = COL[0].length;
  VW = Math.min(W, Math.max(4, +CFG.rules.view || 10)); VH = Math.min(H, Math.max(4, Math.round(VW * 0.72))); gc.width = VW * T; gc.height = VH * T; c.imageSmoothingEnabled = false;
  for (const k in S) delete S[k]; Object.assign(S, CFG.stats, { name: 'Hero', inventory: [] });
  G = { x: CFG.hero.x, y: CFG.hero.y, vx: CFG.hero.x, vy: CFG.hero.y, st: 'idle', f: 'down', acts: 0, dead: false, bubbles: [], hurtAt: 0,
    en: CFG.enemies.map(e => ({ ...e, mhp: e.hp, vx: e.x, vy: e.y, st: 'idle', f: 'down', until: 0 })), npcs: CFG.npcs.map(e => ({ ...e, i: 0, done: false })), it: CFG.items.map(e => ({ ...e })) };
  CAM.x = Math.min(Math.max(0, G.x + .5 - VW / 2), W - VW); CAM.y = Math.min(Math.max(0, G.y + .5 - VH / 2), H - VH);
  BG = L.bg ? img(L.bg) : null; $('out').textContent = '';
  fetch('/api/sprites').then(r => r.json()).then(s => SP = s).catch(() => {});
}

/* ---------- drawing ---------- */
function spr(en, st, cx, cy, fb, mul = 1, al = 1) {
  const Sx = SP[en] || {}, k = (SP._cfg || {})[en] || (SP._cfg || {})[en.split('_')[0]] || {}, z = T * (k.s || 1) * mul, f = (Sx[st] && Sx[st].length ? Sx[st] : (st.startsWith('idle') ? Sx.idle : null)) || [];
  c.globalAlpha = al;
  if (f.length) { const im = img(f[Math.floor(performance.now() / (k.ms || 130)) % f.length]); if (im.complete) c.drawImage(im, cx - z / 2 + (k.x || 0) * T, cy - z / 2 + (k.y || 0) * T, z, z); }
  else { c.font = (T * .6 * mul) + 'px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(fb, cx, cy + 2); }
  c.globalAlpha = 1;
}
function bubbleAt(cx, cy, text) {
  c.font = '13px sans-serif'; const words = text.split(' '), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (c.measureText(t).width > 150 && cur) { lines.push(cur); cur = w; } else cur = t; } lines.push(cur);
  const bw = Math.max(...lines.map(l => c.measureText(l).width)) + 16, bh = lines.length * 16 + 10, x = cx - bw / 2, y = cy - bh - 10;
  c.fillStyle = '#fff'; c.strokeStyle = '#333'; c.lineWidth = 1.5; c.beginPath(); c.roundRect(x, y, bw, bh, 8); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(cx - 6, y + bh); c.lineTo(cx, y + bh + 8); c.lineTo(cx + 6, y + bh); c.closePath(); c.fill();
  c.fillStyle = '#222'; c.textAlign = 'left'; c.textBaseline = 'top'; lines.forEach((l, i) => c.fillText(l, x + 8, y + 5 + i * 16));
}
const lerp = (o, kx, ky, s) => { for (const [k, v] of [['vx', 'x'], ['vy', 'y']]) { const d = o[v] - o[k]; o[k] += Math.abs(d) <= s ? d : Math.sign(d) * s; } };
const moving = () => Math.abs(G.x - G.vx) + Math.abs(G.y - G.vy) > .01;
let last = 0, lastVs = '';
function draw(now) {
  if (!G) { requestAnimationFrame(draw); return; }
  const dt = Math.min(50, now - last || 16); last = now; const jp = G.st.startsWith('jump'), s = dt / MS();
  lerp(G, 0, 0, s * (jp ? 2 : 1)); G.en.forEach(e => lerp(e, 0, 0, s));
  CAM.x += ((G.vx + .5 - VW / 2) - CAM.x) * Math.min(1, dt / 160); CAM.y += ((G.vy + .5 - VH / 2) - CAM.y) * Math.min(1, dt / 160);
  CAM.x = Math.min(Math.max(0, CAM.x), W - VW); CAM.y = Math.min(Math.max(0, CAM.y), H - VH);
  const st = CFG.style, ox = Math.round(CAM.x * T), oy = Math.round(CAM.y * T), x0 = Math.floor(CAM.x), y0 = Math.floor(CAM.y), x1 = Math.min(W, x0 + VW + 2), y1 = Math.min(H, y0 + VH + 2);
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, gc.width, gc.height); c.translate(-ox, -oy);
  if (BG && BG.complete) c.drawImage(BG, 0, 0, W * T, H * T);
  for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
    const wall = COL[j][i] == '#';
    if (!BG && !wall) { c.fillStyle = (i + j) % 2 ? st.floorB : st.floorA; c.fillRect(i * T, j * T, T, T); }
    if (wall && st.showCollisions) { c.fillStyle = st.wallColor; c.globalAlpha = BG ? .55 : 1; c.fillRect(i * T, j * T, T, T); c.globalAlpha = 1; }
  }
  if (st.showGrid) { c.strokeStyle = st.gridColor; c.globalAlpha = st.gridAlpha; c.lineWidth = 1; c.beginPath(); for (let i = x0; i <= x1; i++) { c.moveTo(i * T + .5, y0 * T); c.lineTo(i * T + .5, y1 * T); } for (let j = y0; j <= y1; j++) { c.moveTo(x0 * T, j * T + .5); c.lineTo(x1 * T, j * T + .5); } c.stroke(); c.globalAlpha = 1; }
  c.font = '34px serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  if (CFG.goal) c.fillText('🚩', (CFG.goal.x + .5) * T, (CFG.goal.y + .5) * T + 2);
  G.it.forEach(o => c.fillText(o.icon || '🎁', (o.x + .5) * T, (o.y + .5) * T + 2));
  G.npcs.forEach(n => spr('npc', 'idle', (n.x + .5) * T, (n.y + .5) * T, n.icon || '🧑', +n.size || 1));
  G.en.forEach(e => {
    const dead = e.hp <= 0, stt = dead ? 'die' : now - (e.hurt || -1e9) < 400 ? 'hurt' : now < e.until ? e.st : 'idle_' + e.f;
    const ek = e.kind && SP['enemy_' + e.kind] ? 'enemy_' + e.kind : 'enemy'; if (dead && !(SP[ek] || {}).die) return; spr(ek, stt, (e.vx + .5) * T, (e.vy + .5) * T, '👹', +e.size || 1, dead ? .6 : 1);
    if (!dead && e.hp < e.mhp) { c.fillStyle = '#400'; c.fillRect((e.vx + .1) * T, (e.vy - .05) * T, .8 * T, 5); c.fillStyle = '#e44'; c.fillRect((e.vx + .1) * T, (e.vy - .05) * T, .8 * T * e.hp / e.mhp, 5); }
  });
  const hs = G.dead ? 'die' : now < G.hurtAt ? 'hurt' : G.st == 'idle' ? 'idle_' + G.f : G.st, lift = jp ? Math.sin(Math.PI * Math.min(1, Math.hypot(G.x - G.vx, G.y - G.vy) / 2)) * T * .45 : 0, hm = (+CFG.hero.size || 1) * (S.size || 1);
  const hx = (G.vx + .5) * T, hy = (G.vy + .5) * T - lift, fr = LPC.on && LPC.cat ? lpcFrame(hs, now, G.f) : null;
  if (lift) { c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(hx, (G.vy + .9) * T, T * .3, T * .08, 0, 0, 7); c.fill(); }
  if (fr) { const k = (SP._cfg || {}).hero || {}, z = T * (k.s || 1) * hm * 1.15; c.drawImage(fr[0], fr[1], fr[2], 64, 64, hx - z / 2 + (k.x || 0) * T, hy - z / 2 + (k.y || 0) * T - T * .1, z, z); }
  else spr('hero', hs, hx, hy, '🧙', hm);
  c.font = 'bold 11px sans-serif'; c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = 3; c.textAlign = 'center'; c.textBaseline = 'bottom';
  const ny = (G.vy + .5) * T - T * .5 * hm - 2; c.strokeText(S.name, hx, ny); c.fillText(S.name, hx, ny);
  G.bubbles = G.bubbles.filter(b => b.until > now);
  for (const b of G.bubbles) { const o = b.who == 'hero' ? { vx: G.vx, vy: G.vy, size: hm } : { vx: b.who.x, vy: b.who.y, size: +b.who.size || 1 }; bubbleAt((o.vx + .5) * T, (o.vy + .5) * T - T * .5 * o.size - 14, b.text); }
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (st.showNumbers) { c.font = 'bold 11px sans-serif'; c.fillStyle = 'rgba(0,0,0,.6)'; c.textAlign = 'left'; c.textBaseline = 'top'; for (let i = x0; i < x1; i++) c.fillText(i + 1, i * T - ox + 4, 3); for (let j = y0 + 1; j < y1; j++) c.fillText(j + 1, 4, j * T - oy + 3); }
  const bar = (y, r, col) => { c.fillStyle = '#222'; c.fillRect(10, y, 140, 10); c.fillStyle = col; c.fillRect(10, y, 140 * Math.min(1, Math.max(0, r)), 10); };
  c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(6, 6, 148, 58); bar(12, S.health / S.max_health, '#e44'); bar(26, S.stamina / S.max_stamina, '#3c6');
  c.font = '11px sans-serif'; c.fillStyle = '#fff'; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText('❤ ' + Math.round(S.health) + '/' + S.max_health + '   ⚡ ' + Math.round(S.stamina) + '/' + S.max_stamina, 10, 41);
  const vs = '🧑 name = ' + S.name + '   ❤ health = ' + Math.round(S.health) + '   ⚡ stamina = ' + Math.round(S.stamina) + '   📏 size = ' + S.size + '   🏃 speed = ' + S.speed + '   ⚔️ damage = ' + S.damage + '   🪙 coins = ' + S.coins + '   🎒 inventory = ' + fmt(S.inventory) + '   📍 x = ' + (G.x + 1) + ', y = ' + (G.y + 1);
  if (vs != lastVs) { $('vars').textContent = vs; lastVs = vs; }
  if ($('labd').open) drawLab(now);
  requestAnimationFrame(draw);
}
function drawLab(now) {
  const lc = $('labc'), x = lc.getContext('2d'); x.clearRect(0, 0, lc.width, lc.height);
  if (!LPC.cat) { x.fillStyle = '#999'; x.fillText('Character parts are not installed yet.', 10, 20); return; }
  DIRS.forEach((d, i) => { const fr = lpcFrame('walk_' + d, now, d); if (fr) x.drawImage(fr[0], fr[1], fr[2], 64, 64, i * 112, 0, 112, 112); });
}

/* ---------- running student code ---------- */
function fail(e) { log('❌ Line ' + (e.ln || CUR) + ': ' + e.message, 'er'); if (G && !G.dead) G.st = 'hurt'; onDone(false); }
function stopRun() { tok++; busy = false; }
async function settle(my) { for (let i = 0; i < 80 && my == tok && moving(); i++) await sleep(16); }
async function go() {
  if (busy) return; load(LI); let ast; try { ast = parse(lex($('code').value)); } catch (e) { return fail(e); }
  STEPS = 0; DEPTH = 0; const gl = {}, g = blk(ast, { l: gl, g: gl }), my = ++tok; busy = true;
  while (my == tok) {
    let r; try { r = g.next(); } catch (e) { fail(e); break; }
    if (r.done) { await settle(my); if (my == tok) finish(); break; }
    await sleep(MS() * (+r.value || 1) * (G.st.startsWith('jump') ? 1.1 : 1)); await settle(my); if (my == tok && G.st != 'hurt') G.st = 'idle';
  }
  if (my == tok) { busy = false; if (G.st != 'hurt') G.st = 'idle'; }
}
function finish() {
  if (G.dead) { onDone(false); return; }
  const m = [];
  if (CFG.goal && (G.x != CFG.goal.x || G.y != CFG.goal.y)) m.push('the hero is not on the flag');
  const en = G.en.filter(e => e.hp > 0 && !e.opt).length; if (en) m.push(en + ' enemy(ies) still alive');
  const it = G.it.filter(i => !i.opt).length; if (it) m.push(it + ' item(s) left to collect');
  if (G.npcs.some(n => n.expect && !n.done && !n.opt)) m.push('someone is waiting to hear the right words');
  if (!m.length) { log('🎉 Level complete!', 'ok'); onDone(true); } else { log('Not yet: ' + m.join(', ') + '.', 'sy'); onDone(false); }
}
