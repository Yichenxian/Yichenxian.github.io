/* 视野纯函数单测（escape-fog.js）
   重点验证三件影响 gameplay 的事：
   1) 光不穿墙：墙本身可见（看得见"这里有一堵墙"），但整条墙后一定不可见；
   2) peek 层数真的逐层生效（老代码距离累加写错，peek>1 时等于没生效）；
   3) 视野半径的上限不被 peek 突破。
   注意：一块孤立的墙是「可以绕过拐角看见后面」的，那是正确行为，
   所以下面用整条墙线来测"墙后不可见"。 */
import test from 'node:test';
import assert from 'node:assert/strict';

const V = '?v=20261210g';
const map = await import('../escape-map.js' + V);
const fog = await import('../escape-fog.js' + V);

/** 全通路网格；walls 里的格砌成墙 */
function openGrid(walls = []) {
  const grid = new Uint8Array(map.N * map.N);
  for (const i of walls) grid[i] = 1;
  return grid;
}

/** 全墙网格，只把 lit 里的格挖成通路 —— 用来构造受控的走廊 */
function carveGrid(lit = []) {
  const grid = new Uint8Array(map.N * map.N).fill(1);
  for (const i of lit) grid[i] = 0;
  return grid;
}

test('没有墙时，视野半径内的格都被点亮，半径外不亮', () => {
  map.setMapSize(51);
  const grid = openGrid();
  const cx = 25, cy = 25;
  const sight = fog.computeSight(grid, cx, cy, 4, 4);

  assert.equal(sight.lit[map.idx(cx, cy)], 1);
  for (let k = 1; k <= 4; k++) {
    assert.equal(sight.lit[map.idx(cx + k, cy)], 1, `右侧 ${k} 格应可见`);
    assert.equal(sight.lit[map.idx(cx, cy - k)], 1, `上方 ${k} 格应可见`);
  }
  assert.equal(sight.lit[map.idx(cx + 5, cy)], 0, '超出 sight 不可见');
  assert.equal(sight.lit[map.idx(cx + 8, cy + 8)], 0);
});

test('光不穿墙：整条墙后一定不可见，墙本身可见', () => {
  map.setMapSize(51);
  const cx = 25, cy = 25;
  // 整条竖墙挡在右侧第 2 格，绕不过去
  const walls = [];
  for (let y = 0; y < map.N; y++) walls.push(map.idx(cx + 2, y));
  const grid = openGrid(walls);
  const sight = fog.computeSight(grid, cx, cy, 5, 4);

  assert.equal(sight.lit[map.idx(cx + 2, cy)], 1, '墙本身可见（能看见"这里有一堵墙"）');
  assert.equal(sight.lit[map.idx(cx + 3, cy)], 0, '墙后一格必须不可见');
  assert.equal(sight.lit[map.idx(cx + 4, cy)], 0, '墙后更远也不可见');
  // 墙挡的只是右侧那条射线，左侧与上下仍然通
  assert.equal(sight.lit[map.idx(cx - 2, cy)], 1);
  assert.equal(sight.lit[map.idx(cx, cy + 2)], 1);
});

test('peek 层数逐层生效：peek=1/2/3 依次多看见一格走廊', () => {
  map.setMapSize(51);
  const cx = 25, cy = 25;
  // 十字主路 + 从右侧第 2 格向下拐出去的一条走廊
  const lit = [];
  for (let k = -6; k <= 6; k++) { lit.push(map.idx(cx + k, cy)); lit.push(map.idx(cx, cy + k)); }
  // 走廊：(cx+2, cy+1..cy+4)
  for (let k = 1; k <= 4; k++) lit.push(map.idx(cx + 2, cy + k));
  const grid = carveGrid(lit);

  const sight = 5;
  const at = (peek, x, y) => fog.computeSight(grid, cx, cy, sight, peek).lit[map.idx(x, y)];

  // (cx+2,cy) 在直线上，距离 2；往下每多走一层 peek 多亮一格
  assert.equal(at(0, cx + 2, cy + 1), 0, 'peek=0 不外扩');
  assert.equal(at(1, cx + 2, cy + 1), 1, 'peek=1 应看到拐角后第 1 格');
  assert.equal(at(1, cx + 2, cy + 2), 0, 'peek=1 看不到第 2 格');
  assert.equal(at(2, cx + 2, cy + 2), 1, 'peek=2 应多看到一格');
  assert.equal(at(3, cx + 2, cy + 3), 1, 'peek=3 再往前一格');
  // 上限仍然是 sight
  assert.equal(at(9, cx + 2, cy + 4), 0, '走廊第 4 格已超 sight=5，不该可见');
});

test('视野半径上限不被 peek 突破', () => {
  map.setMapSize(51);
  const grid = openGrid();
  const s = fog.computeSight(grid, 25, 25, 3, 9);
  let maxR = 0;
  for (const i of s.litList) {
    const d = Math.max(Math.abs(map.xOf(i) - 25), Math.abs(map.yOf(i) - 25));
    if (d > maxR) maxR = d;
  }
  assert.ok(maxR <= 3, `视野不能超出 sight=3，实测 ${maxR}`);
});

test('rim 只包含距离正好等于 sight 的格', () => {
  map.setMapSize(51);
  const grid = openGrid();
  const sight = fog.computeSight(grid, 25, 25, 4, 4);
  assert.ok(sight.rim.length > 0);
  for (const i of sight.rim) assert.equal(sight.dist[i], 4);
});

test('entityVisible 直接反映 lit 位', () => {
  map.setMapSize(51);
  const grid = openGrid();
  const sight = fog.computeSight(grid, 10, 10, 3, 3);
  assert.equal(fog.entityVisible(sight, map.idx(10, 10)), true);
  assert.equal(fog.entityVisible(sight, map.idx(40, 40)), false);
});

test('地图四角不会越界崩溃', () => {
  map.setMapSize(51);
  const grid = openGrid();
  for (const [x, y] of [[0, 0], [map.N - 1, 0], [0, map.N - 1], [map.N - 1, map.N - 1]]) {
    const s = fog.computeSight(grid, x, y, 4, 4);
    assert.equal(s.lit[map.idx(x, y)], 1);
  }
});

test('projectEdge 只对视口外的点返回边缘信息', () => {
  map.setMapSize(51);
  const camX = 20, camY = 20;      // 视口 9×9 → 20..28
  assert.equal(fog.projectEdge(24, 24, camX, camY), null, '视口内不返回箭头');

  const outside = fog.projectEdge(24, 40, camX, camY);
  assert.ok(outside, '视口外应返回箭头位置');
  assert.equal(typeof outside.angle, 'number');
});

test('真实迷宫里的视野是连通的（不会出现孤立的通路亮格）', () => {
  map.setMapSize(51);
  const g = map.generateMap(13);
  const sp = g.spawns[0];
  const s = fog.computeSight(g.grid, sp.x, sp.y, 4, 4);

  // 所有点亮的**通路**格都应该能从玩家位置沿通路走到。
  // 墙格也会被点亮（"看得见这里有一堵墙"），那是设计如此，不参与可达性判断。
  const seen = new Uint8Array(map.N * map.N);
  const q = [map.idx(sp.x, sp.y)];
  seen[q[0]] = 1;
  while (q.length) {
    const cur = q.shift();
    for (const nb of map.walkNeighbors(g.grid, cur)) {
      if (seen[nb]) continue;
      seen[nb] = 1;
      q.push(nb);
    }
  }
  for (const i of s.litList) {
    if (g.grid[i] !== 0) continue;                 // 墙格跳过
    assert.equal(seen[i], 1, `通路亮格 ${i} 应能从玩家位置走到`);
  }
});
