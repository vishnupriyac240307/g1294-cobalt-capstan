import assert from 'node:assert/strict';
import test from 'node:test';
import { LEVEL_CONFIGS } from '../src/levels/levels.js';
import { getThemeById, THEME_ORDER, THEMES } from '../src/themes/themes.js';

test('Themes registry provides 4 complete colorways with safe fallback', () => {
  assert.deepEqual(THEME_ORDER, ['cobalt', 'amber', 'emerald', 'crimson']);
  for (const id of THEME_ORDER) {
    const t = THEMES[id];
    assert.ok(t);
    assert.equal(t.id, id);
    assert.ok(t.name && t.accent && t.bgTop && t.bgBottom && t.crystal);
  }
  assert.equal(getThemeById('nonexistent').id, 'cobalt');
});

test('Every level clueTargets references valid nodes, relays, barges, docks, and bumper angles', () => {
  for (const lvl of LEVEL_CONFIGS) {
    assert.equal(Array.isArray(lvl.clueTargets), true);
    assert.equal(lvl.clueTargets.length, lvl.hints.length);

    const nodeIds = new Set(lvl.nodes.map((n) => n.id));
    const bargeIds = new Set(lvl.barges.map((b) => b.id));
    const dockIds = new Set(lvl.docks.map((d) => d.id));
    const bumperMap = new Map(lvl.bumpers.map((b) => [b.id, b]));

    for (const ct of lvl.clueTargets) {
      for (const nid of ct.nodeIds || []) assert.ok(nodeIds.has(nid), `Unknown node ${nid} in L${lvl.id}`);
      for (const rid of ct.relayIds || []) assert.ok(nodeIds.has(rid), `Unknown relay ${rid} in L${lvl.id}`);
      if (ct.bargeId) assert.ok(bargeIds.has(ct.bargeId), `Unknown barge ${ct.bargeId} in L${lvl.id}`);
      if (ct.dockId) assert.ok(dockIds.has(ct.dockId), `Unknown dock ${ct.dockId} in L${lvl.id}`);
      for (const tb of ct.bumpers || []) {
        const bmp = bumperMap.get(tb.id);
        assert.ok(bmp, `Unknown bumper ${tb.id} in L${lvl.id}`);
        if (bmp.angles) {
          assert.ok(bmp.angles.includes(tb.targetAngle), `Target angle ${tb.targetAngle} not in ${tb.id}.angles`);
        }
      }
    }
  }
});
