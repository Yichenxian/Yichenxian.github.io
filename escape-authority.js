/* ============================================================
   合作逃生 · 房主权威规则（开局 / 扣血 / 判定结束 / 复盘数字）
   只负责"这一局的规则和数据"，不碰 DOM、不碰联机胶水：
   需要外部能力时走 createAuthority(fx) 注入，主控那边一次性接线。
   A 是**稳定引用**——只就地重置，从不整体替换，所以外部可以放心持有它。
   ============================================================ */

import {
  idx, xOf, yOf, CFG, makeRng, shuffle, generateMap, publicMapInfo, setMapSize
} from './escape-map.js?v=20261210j';
import { createMonster } from './escape-ai.js?v=20261210j';
import { createBot } from './escape-bot.js?v=20261210j';

/** 受伤后的无敌时间；主控的 tryRevive 也要用，所以从这里导出 */
export const INVULN_MS = 900;

function fresh() {
  return {
    roundId: 0, phase: 'lobby', map: null, info: null, grid: null,
    players: {}, abilities: {}, taken: {}, realTaken: 0, fakePicked: 0,
    exitActive: false, monsters: [],
    startedAt: 0, keysDoneAt: 0, endedAt: 0, win: false,
    stats: { dmgFake: 0, dmgMonster: 0, reviveCount: 0 },
    review: null, lastSeq: {}, evtId: 0,
    // 本局发给每个人的「真假钥匙」定向数据。玩家刷新重进时按它补发，
    // 否则能力 1/2 的人会丢掉透视与假钥匙标记（公开状态里绝不能带，那是剧透）
    reveals: null
  };
}

/**
 * @param fx {
 *   isHost, joined, selfId, userIds, toast,            // 外部事实与提示
 *   botInfo, isBotId, colorOf, shortName,              // 名册查询
 *   syncMap(grid, mapHash), resetView(),               // 开局要把新地图 / 客端缓存交给主控
 *   handleReveal(payload), sendReveal(id, payload),    // 定向数据（能力 1/2）
 *   publish(), emit(evt)                               // 广播与飘字
 * }
 */
export function createAuthority(fx) {
  const A = fresh();
  // 本局人机行动体（房主单端模拟）。跟 A 一样用稳定数组，只清空不换引用。
  const bots = [];

  /** 就地重置：引用不变，外部持有的 A 仍然有效 */
  function resetA() { Object.assign(A, fresh()); }

  function emptyReview() {
    return {
      win: false,
      timings: { total: 0, keys: 0, gather: 0 },
      realTotal: 0, realTaken: 0, fakeTotal: 0, fakePicked: 0,
      dmgFake: 0, dmgMonster: 0, reviveCount: 0,
      perPlayer: []
    };
  }

  /** 地图生成期算好的全部怪物巢穴（第 1 个就是 monsterHomeI） */
  function monsterHomes() {
    if (!A.info) return [];
    const hs = A.info.monsterHomes;
    if (hs && hs.length) return hs;
    return A.info.monsterHomeI >= 0 ? [A.info.monsterHomeI] : [];
  }

  /** 钥匙进度 → 本局应该有几只怪物：0~1/3 一只、1/3~2/3 两只、之后三只。
   *  一开局就把三只全放出来，是「开局即地狱、后期反而安全」；随进度递增才
   *  让后半程（钥匙少了、离终点近了）依然有压迫感，也让队伍有明确的紧张升级。 */
  function targetMonsterCount() {
    const total = Math.max(1, (A.info && A.info.realTotal) || 1);
    const frac = A.realTaken / total;
    const cap = Math.max(1, monsterHomes().length);
    const want = 1 + (frac >= 1 / 3 ? 1 : 0) + (frac >= 2 / 3 ? 1 : 0);
    return Math.min(want, cap);
  }

  /** 按钥匙进度补怪（只增不减：已经放出来的怪物不会因为进度回退而消失）。
   *  返回是否真的加了怪物，调用方据此广播。 */
  function syncMonsters() {
    if (A.phase !== 'playing') return 0;
    const want = targetMonsterCount();
    const homes = monsterHomes();
    const seed = (A.map && A.map.seed) || 1;
    let added = 0;
    while (A.monsters.length < want && homes.length) {
      const n = A.monsters.length;
      const homeI = homes[n % homes.length];
      if (homeI === undefined || homeI < 0) break;
      A.monsters.push(createMonster(
        homeI,
        makeRng((seed ^ 0x27d4eb2d) + n * 0x9e3779b9),
        '__monster' + (n + 1)
      ));
      added++;
    }
    return added;
  }

  function startGame(mapSize) {
    if (!fx.isHost() || !fx.joined() || !fx.selfId()) return;
    const ids = fx.userIds();
    // 至少两人。以前硬要求满 4 人（含人机补位）—— 但"缺人"和"人不够玩"是两件事：
    // 三个人已经在房间里聊好了，却因为凑不齐第四个人而不能开局，逼得大家去
    // 拉一个陌生人或者退房。现在两个人就能开，剩几个席位空着就空着，
    // 想要满编的房主自己加人机（大厅里那个「添加人机」）。
    if (ids.length < 2) { fx.toast('至少需要 2 人才能开始'); return; }

    // 先按房主选的地图尺寸切好网格边长，再生成 —— N/TOTAL 是 live binding，
    // 客户端收到广播 size 后同样 setMapSize 才能正确解包 mapB64
    setMapSize(mapSize || 51);
    const seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
    // 生成失败必须拦在这里：resetA() 之后抛错会留下「半个房间」，
    // 界面停在 abilities 但地图/玩家全空，全队只能刷新重来。
    let map = null;
    try { map = generateMap(seed); } catch (e) { console.error('[escape] generateMap', e); }
    if (!map || !map.spawns || map.spawns.length < 4) {
      fx.toast('地图生成失败，请再开始一次');
      return;
    }
    const nextRound = A.roundId + 1;
    resetA();
    A.map = map;
    A.info = publicMapInfo(map);
    A.grid = map.grid;
    fx.syncMap(map.grid, map.mapHash);
    A.roundId = nextRound;
    A.phase = 'abilities';
    // 客端/渲染层那些"上一局残留"一起清掉（视野缓存、已揭示信息、按键状态…）
    fx.resetView();
    bots.length = 0;

    const abilities = shuffle([1, 2, 3, 4], makeRng(seed ^ 0x5bd1e995));
    ids.forEach((id, n) => {
      const s = map.spawns[n];
      A.abilities[id] = abilities[n];
      A.players[id] = {
        id, x: s.x, y: s.y, hp: CFG.HP_MAX, alive: true, reviveUsed: false,
        invulnUntil: 0, wallCharges: 0,
        keysReal: 0, keysFake: 0,
        dmgByFake: 0, dmgByMonster: 0, wallUses: 0, seenFakes: []
      };
    });
    // 人机在本局生成行动体：格位与权威玩家表一一对应
    ids.forEach(id => {
      const meta = fx.botInfo(id);
      if (!meta) return;
      const p = A.players[id];
      bots.push(createBot({ id: meta.id, name: meta.name, color: meta.color }, idx(p.x, p.y)));
    });
    // 第 1 只怪物开局就放（原来那只），后两只按钥匙进度补（见 syncMonsters）
    A.monsters = [];
    const homes = monsterHomes();
    if (homes.length) {
      A.monsters.push(createMonster(homes[0], makeRng(seed ^ 0x27d4eb2d), '__monster1'));
    }
    fx.publish();

    A.reveals = {};
    ids.forEach(id => {
      if (fx.isBotId(id)) return;                   // 人机不需要真假钥匙提示
      const payload = {
        roundId: A.roundId,
        keyIds: abilities[ids.indexOf(id)] === 1 ? map.keyIds.slice() : [],
        fakeIds: abilities[ids.indexOf(id)] === 2 ? map.fakeIds.slice() : []
      };
      A.reveals[id] = payload;
      if (id === fx.selfId()) fx.handleReveal(payload);
      else fx.sendReveal(id, payload);
    });
  }

  function damage(u, cause) {
    const p = A.players[u];
    if (!p || !p.alive) return;
    const now = Date.now();
    if (now < p.invulnUntil) return;
    p.hp--;
    p.invulnUntil = now + INVULN_MS;
    if (cause === 'fake') { A.stats.dmgFake++; p.dmgByFake++; }
    else { A.stats.dmgMonster++; p.dmgByMonster++; }
    fx.emit({ type: 'DAMAGE', userId: u, cause, hpAfter: p.hp });
    if (p.hp <= 0) {
      p.alive = false;
      fx.emit({ type: 'DEATH', userId: u, reviveUsed: p.reviveUsed });
      checkEnd();
    }
  }

  /** 逃生判定：只要"还活着的人"都到了终点就算赢。
   *  允许站在终点 3×3 范围内 —— 迷宫出口是一格宽的门洞，四人同时挤上去
   *  需要的操作精度远超本游戏的移动手感（160ms 一格、连走），实际上就是
   *  「谁最后一个到谁就赢不了」，等于随机坑一个人。放宽到相邻一格后，
   *  四个人站成一团也成立，收尾才是一起冲线而不是互相推挤。 */
  function atExit(p) {
    if (!A.info || A.info.exitI < 0) return false;
    const ex = xOf(A.info.exitI), ey = yOf(A.info.exitI);
    return Math.abs(p.x - ex) <= 1 && Math.abs(p.y - ey) <= 1;
  }

  function checkEnd() {
    if (A.phase !== 'playing' || !A.info) return;
    const ids = Object.keys(A.players);
    const alive = ids.filter(id => A.players[id].alive);
    if (!alive.length) { endGame(false); return; }
    if (A.exitActive && A.info.exitI >= 0 && alive.every(id => atExit(A.players[id]))) {
      endGame(true);
    }
  }

  function buildReview() {
    const ids = Object.keys(A.players);
    const perPlayer = ids.map(id => ({
      color: fx.colorOf(id), name: fx.shortName(id),
      real: A.players[id].keysReal, fake: A.players[id].keysFake
    }));
    const end = A.endedAt || Date.now();
    const keysAt = A.keysDoneAt || end;
    const aliveCount = ids.reduce((n, id) => n + (A.players[id].alive ? 1 : 0), 0);
    return {
      win: A.win,
      // 胜利只要求「所有还活着的人都在终点」，三人倒下、一人逃生也算赢 ——
      // 结算页若一律写「全员逃生」就是在骗人。这两个字段让文案能说真话。
      survivors: aliveCount,
      totalPlayers: ids.length,
      fallen: ids.length - aliveCount,
      timings: {
        total: end - A.startedAt,
        keys: keysAt - A.startedAt,
        gather: end - keysAt
      },
      realTotal: A.info.realTotal,
      realTaken: A.realTaken,
      fakeTotal: A.info.fakeTotal,
      fakePicked: A.fakePicked,
      dmgFake: A.stats.dmgFake,
      dmgMonster: A.stats.dmgMonster,
      reviveCount: A.stats.reviveCount,
      perPlayer
    };
  }

  function endGame(win) {
    if (A.phase === 'review') return;
    A.win = win;
    A.endedAt = Date.now();
    A.phase = 'review';
    A.review = buildReview();
    fx.publish();
    fx.emit({ type: win ? 'WIN' : 'LOSE' });
  }

  return { A, bots, resetA, startGame, damage, checkEnd, endGame, emptyReview, buildReview,
           syncMonsters, targetMonsterCount, monsterHomes };
}