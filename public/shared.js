/* Shared by the student app and the admin page */
const DEF = () => ({
  hero: { x: 0, y: 0, size: 1 }, goal: null, enemies: [], npcs: [], items: [],
  style: { showGrid: true, gridColor: '#000000', gridAlpha: 0.3, showNumbers: true, floorA: '#a8d5a2', floorB: '#9bcb95', wallColor: '#4a4560', showCollisions: true },
  stats: { health: 100, max_health: 100, stamina: 40, max_stamina: 40, speed: 1, size: 1, damage: 1, coins: 0 },
  rules: { walkCost: 1, jumpCost: 2, attackCost: 2, restGain: 8, aggro: 4, view: 12 }
});
function norm(L) {
  const B = DEF(), o = L.cfg || {}, cfg = { ...B, ...o };
  for (const k of ['style', 'stats', 'rules', 'hero']) cfg[k] = { ...B[k], ...(o[k] || {}) };
  ['enemies', 'npcs', 'items'].forEach(k => cfg[k] = (o[k] || []).map(x => ({ ...x })));
  cfg.goal = o.goal ? { ...o.goal } : null;
  const map = L.map.map(r => [...r]);
  if (!L.cfg) { // legacy letter maps (H G C E B) become world objects
    cfg.rules = { ...cfg.rules, walkCost: 0, jumpCost: 0, attackCost: 0, aggro: 0, view: 8 };
    if (L.bg) cfg.style.showCollisions = false;
    map.forEach((r, y) => r.forEach((ch, x) => {
      if (ch == 'H') { cfg.hero.x = x; cfg.hero.y = y; }
      else if (ch == 'G') cfg.goal = { x, y };
      else if (ch == 'C') cfg.items.push({ x, y, name: 'Coin', icon: '🪙', kind: 'coin', amount: 1 });
      else if (ch == 'E' || ch == 'B') cfg.enemies.push({ x, y, name: ch == 'B' ? 'Dragon' : 'Monster', hp: ch == 'B' ? 3 : 1, damage: ch == 'B' ? 10 : 5, size: ch == 'B' ? 1.3 : 1 });
      if ('HGCEB'.includes(ch)) r[x] = '.';
    }));
  }
  return { cfg, map };
}
