import test from 'node:test';
import assert from 'node:assert/strict';
import { heatColors, MAX_TOURS } from '../heat.js';

test('Heatmap-Farben: leer durchsichtig, mehr Touren heller', () => {
  const c = heatColors(), at = v => [...c.subarray(4 * v, 4 * v + 4)];
  assert.equal(c.length, (MAX_TOURS * 4 + 1) * 4);
  assert.deepEqual(at(0), [0, 0, 0, 0]);
  assert.equal(at(1)[3], 0);        // Saum einer einzelnen Tour
  assert.ok(at(4)[3] >= 180);       // eine Tour ist gut sichtbar
  const light = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
  for (let v = 5; v <= MAX_TOURS * 4; v++) {
    assert.ok(light(at(v)) >= light(at(v - 1)) - 1, `Wert ${v}`); // 1 = Rundung
    assert.ok(at(v)[3] >= at(v - 1)[3]);
  }
  assert.deepEqual(at(MAX_TOURS * 4), [255, 238, 90, 255]);
});
