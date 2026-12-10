/* 地图纯函数单测：钥匙数随地图边长缩放
   运行：npm test（node --test tests/）
   注意：这里必须带和业务代码完全相同的 ?v= 查询串 —— 不带的话 Node 会把
   同一份模块当成两个实例，N / TOTAL 是 live binding，两份状态会各走各的。 */
import test from 'node:test';
import assert from 'node:assert/strict';

const V = '?v=20261210j';
const map = await import('../escape-map.js' + V);

test('keyMaxFor 在 51 边是 12，随边长线性放大', () => {
  assert.equal(map.keyMaxFor(51), map.CFG.KEY_MAX);
  assert.equal(map.keyMaxFor(101), Math.round(map.CFG.KEY_MAX * 101 / 51));
  assert.ok(map.keyMaxFor(101) > map.keyMaxFor(75));
  assert.ok(map.keyMaxFor(75) > map.keyMaxFor(51));
  // 小于基准边长时不缩水（下限还是 KEY_MAX）
  assert.equal(map.keyMaxFor(20), map.CFG.KEY_MAX);
  assert.equal(map.keyMaxFor(0), map.CFG.KEY_MAX);
});

test('fakeMaxFor 同样随边长放大', () => {
  assert.equal(map.fakeMaxFor(51), map.CFG.FAKE_MAX);
  assert.ok(map.fakeMaxFor(101) > map.CFG.FAKE_MAX);
  assert.equal(map.fakeMaxFor(20), map.CFG.FAKE_MAX);
});

test('keyTargetFor 被 KEY_MIN 与 keyMaxFor(n) 夹住', () => {
  assert.equal(map.keyTargetFor(0, 51), map.CFG.KEY_MIN);
  assert.equal(map.keyTargetFor(100000, 51), map.keyMaxFor(51));
  assert.equal(map.keyTargetFor(100000, 101), map.keyMaxFor(101));
  // 中间段按比例算
  const de = 100;
  assert.equal(map.keyTargetFor(de, 101), Math.round(de * map.CFG.KEY_RATIO));
});

test('同一 seed 下 101 边的钥匙数明显多于 51 边', () => {
  map.setMapSize(51);
  const small = map.generateMap(12345);
  map.setMapSize(101);
  const big = map.generateMap(12345);
  map.setMapSize(51);   // 还原，别污染后续用例

  assert.ok(small.realTotal + small.fakeTotal >= map.CFG.KEY_MIN);
  assert.ok(big.realTotal + big.fakeTotal > small.realTotal + small.fakeTotal,
    `大图钥匙数应更多：小图 ${small.realTotal + small.fakeTotal}，大图 ${big.realTotal + big.fakeTotal}`);
});

test('generateMap 返回的 monsterHomes 自洽：第 1 巢即 monsterHomeI，且互不重复', () => {
  map.setMapSize(75);
  const m = map.generateMap(777);
  map.setMapSize(51);

  assert.ok(Array.isArray(m.monsterHomes));
  assert.ok(m.monsterHomes.length >= 1);
  assert.equal(m.monsterHomes[0], m.monsterHomeI);
  assert.equal(m.monsterHomes.length, new Set(m.monsterHomes).size);

  // 全部巢穴都在可走格上
  for (const h of m.monsterHomes) {
    assert.equal(m.grid[h], 0, '怪物巢穴必须落在通道格上');
  }

  // 脱敏后的 info 也要带上，否则客端拿不到
  const info = map.publicMapInfo(m);
  assert.deepEqual(info.monsterHomes, m.monsterHomes);
  assert.equal(info.exitI, m.exitI);
});

test('publicMapInfo 绝不含真假钥匙标记', () => {
  map.setMapSize(51);
  const m = map.generateMap(2024);
  const info = map.publicMapInfo(m);
  assert.equal(info.fakeIds, undefined);
  assert.equal(info.keyIds, undefined);
  assert.equal(info.realKeyIds, undefined);
});

test('主生成循环本身能跑通（不再每次都掉进极端兜底）', () => {
  // 回归护栏：EXIT_KEY_MAX 曾经写成 max(35, N*0.7)，而 51 边的 worstKey
  // 中位数就有 64，于是 30 次重试全被这条软约束否掉，每张图都走最后的
  // 「放宽所有距离约束」兜底 —— 兜底出来的图巢穴只有 1 个，多怪玩法
  // 等于没生效，还白花 30 次完整生成的 CPU。
  // 这里断言三张图都有多个怪物巢穴：只有走正常路径才会走到 pickMonsterHomes。
  for (const n of [51, 75]) {
    map.setMapSize(n);
    for (const seed of [13, 26, 39]) {
      const m = map.generateMap(seed);
      assert.equal(m.monsterHomes.length, 3,
        `${n} 边 seed=${seed} 应生成 3 个怪物巢穴（掉进兜底就只有 1 个）`);
      assert.ok(m.deadEndCount > 0);
    }
  }
  map.setMapSize(51);
});
