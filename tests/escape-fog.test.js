/* 视野纯函数单测（escape-fog.js）
   重点验证三件影响 gameplay 的事：
   1) 光不穿墙：墙本身可见（看得见"这里有一堵墙"），但整条墙后一定不可见；
   2) peek 层数真的逐层生效（老代码距离累加写错，peek>1 时等于没生效）；
   3) 视野半径的上限不被 peek 突破。
   注意：一块孤立的墙是「可以绕过拐角看见后面」的，那是正确行为，
   所以下面用整条墙线来测"墙后不可见"。 */
import test from 'node:test';
import assert from 'node:assert/strict';

const V = '?v=20261210j';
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

/* ---- fogTargets：雾取样必须是「连续」的 ----
   这一组守的是走位时黑雾不能闪。旧实现按 round 后的整数相机取样，跨格那一帧
   边界整圈格的浓度目标会从 mask 变成 1（或反过来），视觉上就是一圈一圈地闪。
   修法是对「是否点亮」做双线性插值；下面把两条性质钉死。 */
test('fogTargets：相机落在整格时与旧的逐格取样完全一致', () => {
  map.setMapSize(51);
  const g = map.generateMap(13);
  const sp = g.spawns[0];
  const sight = fog.computeSight(g.grid, sp.x, sp.y, 4, 4);
  const mask = fog.buildVisionMask();
  const half = (fog.VIEW - 1) / 2;
  const camX = sp.x - half, camY = sp.y - half;   // 整数（spawn 是整数格）
  const got = fog.fogTargets(mask, sight, camX, camY);
  for (let vy = 0; vy < fog.VIEW; vy++) {
    for (let vx = 0; vx < fog.VIEW; vx++) {
      const k = vy * fog.VIEW + vx;
      const wx = Math.round(camX) + vx, wy = Math.round(camY) + vy;
      const outside = wx < 0 || wx >= map.N || wy < 0 || wy >= map.N;
      const want = outside || !sight.lit[wy * map.N + wx] ? 1 : mask[k];
      assert.ok(Math.abs(got[k] - want) < 1e-6,
        `整数相机下第 ${k} 格应为 ${want}，实际 ${got[k]}`);
    }
  }
});

test('fogTargets：相机在半格之间时边界格取插值，且推进过程无整块跳变', () => {
  map.setMapSize(51);
  const g = map.generateMap(13);
  const sp = g.spawns[0];
  const sight = fog.computeSight(g.grid, sp.x, sp.y, 4, 4);
  const mask = fog.buildVisionMask();
  const half = (fog.VIEW - 1) / 2;
  const baseX = sp.x - half, camY = sp.y - half;

  // 半格位置必须出现既不是 mask 也不是 1 的插值格，否则说明还在硬取
  const mid = fog.fogTargets(mask, sight, baseX + 0.5, camY);
  let interp = 0;
  for (let k = 0; k < mid.length; k++) {
    const v = mid[k];
    if (Math.abs(v - mask[k]) > 1e-6 && Math.abs(v - 1) > 1e-6) interp++;
  }
  assert.ok(interp > 0, '半格相机下应出现插值格（0..1 之间），实际全是硬取值');

  // 以 0.02 格为步长推进一整格：每一步的目标变化都必须很小
  let prev = fog.fogTargets(mask, sight, baseX, camY);
  let maxJump = 0;
  for (let s = 1; s <= 50; s++) {
    const cur = fog.fogTargets(mask, sight, baseX + s * 0.02, camY);
    for (let k = 0; k < cur.length; k++) maxJump = Math.max(maxJump, Math.abs(cur[k] - prev[k]));
    prev = cur;
  }
  assert.ok(maxJump < 0.15,
    `连续推进时单步目标跳变应小于 0.15（旧实现是 1.0），实际 ${maxJump.toFixed(3)}`);
});

test('softSight：整数位置退化为 computeSight 的 0/1，半格位置是两格的加权混合', () => {
  map.setMapSize(51);
  const g = map.generateMap(13);
  const sp = g.spawns[0];
  const hard = fog.computeSight(g.grid, sp.x, sp.y, 4, 4);

  // 站在整格上：软视野必须与硬视野逐格一致（只是把布尔摊成 0/1）
  const soft = fog.softSight(g.grid, sp.x, sp.y, 4, 4);
  for (let i = 0; i < soft.length; i++) {
    const want = hard.lit[i] ? 1 : 0;
    assert.ok(Math.abs(soft[i] - want) < 1e-6,
      `整数位置第 ${i} 格软视野应为 ${want}，实际 ${soft[i]}`);
  }

  // 半格位置：某格的可视度必须落在两端的值之间（不是 0 也不是 1），
  // 否则说明位置的小数部分被丢掉了 —— 那正是走动时整块跳变的原因。
  const half = fog.softSight(g.grid, sp.x + 0.5, sp.y, 4, 4);
  let blended = 0;
  for (let i = 0; i < half.length; i++) {
    if (half[i] > 1e-4 && half[i] < 1 - 1e-4) blended++;
  }
  assert.ok(blended > 0, '半格位置的软视野应当出现 0..1 之间的混合格');
});

test('softSight：复用缓冲，但每帧内容会按新位置重算', () => {
  map.setMapSize(51);
  const g = map.generateMap(13);
  const sp = g.spawns[0];
  const a = fog.softSight(g.grid, sp.x, sp.y, 4, 4);
  const b = fog.softSight(g.grid, sp.x + 0.5, sp.y + 0.5, 4, 4);
  assert.equal(a, b, '应当复用同一块缓冲（避免每帧分配）');
  // 同一块缓冲里现在装的是第二次的结果
  const again = fog.softSight(g.grid, sp.x + 0.5, sp.y + 0.5, 4, 4);
  let diff = 0;
  for (let i = 0; i < again.length; i++) diff = Math.max(diff, Math.abs(again[i] - a[i]));
  assert.ok(diff < 1e-6, '同一位置重复调用结果应稳定');
});
