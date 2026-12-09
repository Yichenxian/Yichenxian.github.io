/* 规则层单测：开局 / 掉线不作废 / 终点 3×3 / 怪物随进度增压
   这里用真实的 escape-authority.js + 一棵桩 fx，不碰 DOM 也不联网。
   fx 就是主控注入的那组回调（见 createAuthority 的注释块）。 */
import test from 'node:test';
import assert from 'node:assert/strict';

const V = '?v=20261210e';
const map = await import('../escape-map.js' + V);
const { createAuthority, INVULN_MS } = await import('../escape-authority.js' + V);

const BOTS = [
  { id: 'ai1', name: '人机 1', color: '#ff9f43' },
  { id: 'ai2', name: '人机 2', color: '#00d2d3' },
  { id: 'ai3', name: '人机 3', color: '#b066ff' }
];
const botById = Object.fromEntries(BOTS.map(b => [b.id, b]));

/** 造一个「房主 + 若干真人 + 若干人机」的权威实例 */
function makeAuth(humans, bots = [], ms = 51) {
  const state = { humans: humans.slice(), bots: bots.slice(), closed: {} };
  let pushed = 0;
  const evts = [];
  const fx = {
    isHost: () => true,
    joined: () => true,
    selfId: () => state.humans[0] || '',
    userIds: () => state.humans.concat(state.bots),
    toast: () => {},
    botInfo: id => botById[id] || null,
    isBotId: id => !!botById[id],
    colorOf: id => '#' + id,
    shortName: id => id,
    syncMap: () => {},
    resetView: () => {},
    handleReveal: () => {},
    sendReveal: () => {},
    publish: () => { pushed++; },
    emit: e => evts.push(e)
  };
  const auth = createAuthority(fx);
  state.closed = Object.fromEntries(humans.map(h => [h, false]));
  return { auth, state, evts, pushed: () => pushed, setMapSize: () => map.setMapSize(ms) };
}

/** 把所有人塞到终点（含 3×3 允许的偏移） */
function putAllAtExit(auth) {
  const A = auth.A;
  const ex = map.xOf(A.info.exitI), ey = map.yOf(A.info.exitI);
  Object.keys(A.players).forEach(id => { A.players[id].x = ex; A.players[id].y = ey; });
}

test('两人也能开局（不再硬要求满 4 人）', () => {
  map.setMapSize(51);
  const { auth } = makeAuth(['h', 'a']);
  auth.startGame(51);
  assert.equal(auth.A.phase, 'abilities');
  assert.deepEqual(Object.keys(auth.A.players).sort(), ['a', 'h']);
  // 两个人的能力不能撞（shuffle 洗的是 1..4 再按下标取）
  assert.notEqual(auth.A.abilities.h, auth.A.abilities.a);
  // 开局的第 1 只怪物一定存在
  assert.equal(auth.A.monsters.length, 1);
  assert.equal(auth.A.monsters[0].id, '__monster1');
});

test('一个人开局会被拒绝', () => {
  map.setMapSize(51);
  const { auth } = makeAuth(['h']);
  auth.startGame(51);
  assert.equal(auth.A.phase, 'lobby');
});

test('怪物数量随钥匙进度递增，且不超过巢穴数量', () => {
  map.setMapSize(51);
  const { auth } = makeAuth(['h', 'a', 'b', 'c']);
  auth.startGame(51);
  const A = auth.A;
  A.phase = 'playing';                 // syncMonsters 只在局内生效
  const homes = auth.monsterHomes();
  assert.ok(homes.length >= 1);
  assert.equal(auth.targetMonsterCount(), 1, '开局只有 1 只');

  // 1/3 进度 → 2 只
  A.realTaken = Math.ceil(A.info.realTotal / 3);
  assert.equal(auth.targetMonsterCount(), 2);
  assert.equal(auth.syncMonsters(), 1);
  assert.equal(A.monsters.length, 2);

  // 2/3 进度 → 3 只（但受巢穴数量限制）
  A.realTaken = Math.ceil(A.info.realTotal * 2 / 3);
  const want = Math.min(3, homes.length);
  assert.equal(auth.targetMonsterCount(), want);
  assert.equal(auth.syncMonsters(), want - 2);
  assert.equal(A.monsters.length, want);

  // 再叫一次不会重复加（只增不减 + 幂等）
  assert.equal(auth.syncMonsters(), 0);
  // 每只怪物都有各自唯一的 id（渲染/广播靠它区分）
  assert.equal(new Set(A.monsters.map(m => m.id)).size, A.monsters.length);
  // 每只都落在合法巢穴上
  for (const m of A.monsters) assert.ok(homes.includes(m.homeI));
});

test('钥匙没集齐时站上终点不算赢', () => {
  map.setMapSize(51);
  const { auth } = makeAuth(['h', 'a']);
  auth.startGame(51);
  auth.A.phase = 'playing';
  auth.A.exitActive = false;
  putAllAtExit(auth);
  auth.checkEnd();
  assert.equal(auth.A.phase, 'playing', 'exitActive=false 时不该结束');
});

test('集齐钥匙后全员站在终点 3×3 内即获胜', () => {
  map.setMapSize(51);
  const { auth } = makeAuth(['h', 'a', 'b']);
  auth.startGame(51);
  const A = auth.A;
  A.phase = 'playing';
  A.exitActive = true;

  // 只把两个人放上去，第三个还在外面 → 不能结束
  const ex = map.xOf(A.info.exitI), ey = map.yOf(A.info.exitI);
  A.players.h.x = ex; A.players.h.y = ey;
  A.players.a.x = ex; A.players.a.y = ey;
  auth.checkEnd();
  assert.equal(A.phase, 'playing');

  // 第三个人站在斜对角（距离 1,1）—— 3×3 判定应算到达
  A.players.b.x = ex + 1; A.players.b.y = ey + 1;
  auth.checkEnd();
  assert.equal(A.phase, 'review');
  assert.equal(A.win, true);
});

test('3×3 之外一格就不算到达', () => {
  map.setMapSize(51);
  const { auth } = makeAuth(['h', 'a']);
  auth.startGame(51);
  const A = auth.A;
  A.phase = 'playing';
  A.exitActive = true;
  const ex = map.xOf(A.info.exitI), ey = map.yOf(A.info.exitI);
  A.players.h.x = ex; A.players.h.y = ey;
  A.players.a.x = ex + 2; A.players.a.y = ey;
  auth.checkEnd();
  assert.equal(A.phase, 'playing');
});

test('倒下的人不需要站在终点（掉线/阵亡不卡胜利判定）', () => {
  map.setMapSize(51);
  const { auth } = makeAuth(['h', 'a', 'b']);
  auth.startGame(51);
  const A = auth.A;
  A.phase = 'playing';
  A.exitActive = true;
  const ex = map.xOf(A.info.exitI), ey = map.yOf(A.info.exitI);
  A.players.h.x = ex; A.players.h.y = ey;
  A.players.a.x = ex; A.players.a.y = ey;
  A.players.b.alive = false;              // b 已经倒下
  A.players.b.x = 1; A.players.b.y = 1;   // 尸体在哪都无所谓
  auth.checkEnd();
  assert.equal(A.phase, 'review');
  assert.equal(A.win, true);
});

test('damage 有无敌帧，连撞不会一次掉两血', () => {
  map.setMapSize(51);
  const { auth } = makeAuth(['h', 'a']);
  auth.startGame(51);
  auth.A.phase = 'playing';
  const p = auth.A.players.h;
  const hp0 = p.hp;
  auth.damage('h', 'monster');
  assert.equal(p.hp, hp0 - 1);
  assert.ok(p.invulnUntil > 0);
  auth.damage('h', 'monster');          // 无敌帧内
  assert.equal(p.hp, hp0 - 1);
  // 把无敌时间拨到过去，再撞就能掉血
  p.invulnUntil = Date.now() - INVULN_MS - 1;
  auth.damage('h', 'monster');
  assert.equal(p.hp, hp0 - 2);
});

test('血掉光即倒下，且 DEATH 事件带上 reviveUsed', () => {
  map.setMapSize(51);
  const { auth, evts } = makeAuth(['h', 'a']);
  auth.startGame(51);
  auth.A.phase = 'playing';
  const p = auth.A.players.h;
  p.hp = 1;
  p.invulnUntil = 0;
  auth.damage('h', 'fake');
  assert.equal(p.alive, false);
  const death = evts.filter(e => e.type === 'DEATH').pop();
  assert.ok(death, '应该发出 DEATH 事件');
  assert.equal(death.userId, 'h');
  assert.equal(death.reviveUsed, false);
});
