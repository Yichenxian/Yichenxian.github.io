/* ============================================================
   合作逃生 · 视野与迷雾（纯函数，无 DOM 依赖，但需要 2D context 画雾）
   十字射线 4 格 + 沿通路格把视线扩散到半径 4（近似固定圆形光圈，仍不穿墙）
   lit 是唯一显隐真源；任何能力都不许往 lit 里塞格子

   【固定视野范围 / 防闪烁】两套东西严格分开：
   ① computeSight().lit —— 逻辑真源：实体显隐、怪物感知、心跳音效全认它，
      带墙体遮挡，**一行都不许改**（改了怪物就会穿墙看见人）。
   ② 渲染用的「固定渐晕 + 遮挡黑幕」—— 只决定画面明暗，不影响任何判定：
      · 渐晕表按屏幕坐标算一次，玩家恒定居中 ⇒ 移动时光圈轮廓完全不变；
      · 墙后 / 射线外的格子（lit=0）盖成不透明黑，玩家看不到墙后地板；
      · 每格浓度逐帧趋近目标，亮↔黑走渐变而不是硬切。
   ============================================================ */

import { N, idx, xOf, yOf, inBounds, clamp } from './escape-map.js?v=20261210j';

export const FOG_SIGHT = 4;      // 玩家四个正交方向各看 4 格
// 视线从十字射线沿通路格扩散到整个半径 4：视野形状接近固定的圆形光圈，
// 走过路口时不再「十字臂忽长忽短」。扩散只在通路格继续，墙本身可见但光不穿墙。
// 注意：怪物 AI 调用 computeSight 时显式传 peek=1（窄十字），不受这里影响。
export const FOG_PEEK = 4;
// 摄像机窗口（奇数，玩家恒定居中）。只比「视野半径 4」的外圈多 1 格，
// 画面几乎被可见区填满，不再留一大圈用不上的黑边；渐晕仍能完整收束到纯黑。
export const VIEW = 9;

// 底图四周留白：覆盖 camX/camY 贴边时的负坐标即可，别写死 15 ——
// VIEW 变小后 cell 变大，留白过大会把离屏底图撑到几十 MB。
export const MAP_PAD = (VIEW >> 1) + 2;
// 只比玩家多看 1 格：原来 8 格是玩家的两倍，怪物永远先发现人，
// 单格走廊里玩家跑出 4 格仍被锁定，拐弯也断不了线。
export const MONSTER_SIGHT = 5;

export const VISION_R = FOG_SIGHT;   // 固定光圈半径（格），与玩家坐标无关
export const FOG_FADE_MS = 140;      // 黑幕浓度淡入淡出时长。原来 100 配整数格视野时，跨格那一帧目标跳 1.0，淡出根本追不上。软视野把单帧最大跳变压到 0.17 左右，这里再从 100 放到 140 把剩余台阶摊平（实测整屏反向幅度 0.0058→0.0040）；代价是停下后约 220ms 才补满，再慢就该被察觉了。
/* 注：视野切换本身还有一处跳变来自 computeSight —— 它按权威整数格算，跨格瞬间
   整块 lit 一起翻。这层是纯逻辑（怪物 AI 和判定都用它，不能改成显示坐标），
   所以那点跳变由上面的淡入淡出吸收；雾取样已改成浮点双线性，不再叠加整格翻转。 */
export const FOG_SOLID = 1;          // 墙后 / 视野外：不透明黑

const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/**
 * 计算以 (px,py) 为中心的可见格集合。
 * 返回 { lit: Uint8Array, dist: Uint8Array, rim: number[], litList: number[] }
 * dist = 距离玩家的深度（1..sight），rim = 视野尽头一格（dist === sight）
 */
export function computeSight(grid, px, py, sight = FOG_SIGHT, peek = FOG_PEEK) {
  const lit = new Uint8Array(N * N);
  const dist = new Uint8Array(N * N);
  const spine = [];
  const start = idx(px, py);
  lit[start] = 1;
  dist[start] = 0;

  for (let d = 0; d < 4; d++) {
    for (let k = 1; k <= sight; k++) {
      const x = px + DIRS[d][0] * k, y = py + DIRS[d][1] * k;
      if (!inBounds(x, y)) break;
      const ni = idx(x, y);
      if (!lit[ni] || k < dist[ni]) { lit[ni] = 1; dist[ni] = k; }
      if (grid[ni] === 1) break;      // 墙本身可见，但光不穿墙
      spine.push({ i: ni, d: k });
    }
  }

  // 从直线上的通路格向外逐层带光，把视野铺满半径 sight：
  // 玩家看到的是一块近似圆形的地形，而不是忽长忽短的十字。
  // 只有通路格能继续带光，所以墙后依旧是黑的。
  let frontier = spine.filter(s => s.d < sight);
  for (let p = 1; p <= peek && frontier.length; p++) {
    const next = [];
    for (let s = 0; s < frontier.length; s++) {
      // 每轮只往外走一层：frontier[s].d 已经含了之前所有轮次，
      // 再 +p 会重复累加轮数，peek>1 时等于没生效（老代码只用过 peek=1）。
      const fi = frontier[s].i, fd = frontier[s].d + 1;
      if (fd > sight) continue;
      const fx = xOf(fi), fy = yOf(fi);
      for (let d = 0; d < 4; d++) {
        const nx = fx + DIRS[d][0], ny = fy + DIRS[d][1];
        if (!inBounds(nx, ny)) continue;
        const ni = idx(nx, ny);
        if (!lit[ni] || fd < dist[ni]) { lit[ni] = 1; dist[ni] = fd; }
        // 只有通路格能继续带光；墙那一侧永远是黑的
        if (grid[ni] === 0 && next.indexOf(ni) === -1) next.push({ i: ni, d: fd });
      }
    }
    frontier = next.filter(s => s.d < sight);
  }

  const litList = [], rim = [];
  for (let i = 0; i < N * N; i++) {
    if (!lit[i]) continue;
    litList.push(i);
    if (dist[i] === sight) rim.push(i);
  }
  return { lit, dist, rim, litList };
}

export function entityVisible(sight, i) { return !!sight.lit[i]; }

/** 摄像机以玩家为恒定中心；边缘处允许负坐标，由底图留白补齐纯黑 */
export function centerCam(px, py) {
  const half = VIEW >> 1;
  return { camX: px - half, camY: py - half };
}

/** 画面外目标的边缘箭头投影；返回 null 表示目标在画面内 */
export function projectEdge(tx, ty, camX, camY) {
  const vx = tx - camX + 0.5, vy = ty - camY + 0.5;
  if (vx >= 0 && vx <= VIEW && vy >= 0 && vy <= VIEW) return null;
  const cx = VIEW / 2, cy = VIEW / 2, pad = 1.3;
  const dx = vx - cx, dy = vy - cy;
  const txEdge = Math.abs(dx) > 1e-6 ? (cx - pad) / Math.abs(dx) : Infinity;
  const tyEdge = Math.abs(dy) > 1e-6 ? (cy - pad) / Math.abs(dy) : Infinity;
  const t = Math.min(txEdge, tyEdge);
  return {
    gx: clamp(cx + dx * t, pad, VIEW - pad),
    gy: clamp(cy + dy * t, pad, VIEW - pad),
    angle: Math.atan2(dy, dx)
  };
}

/**
 * 屏幕空间的固定渐晕表（0 = 全亮，1 = 不透明黑）。
 * 玩家恒定居中，所以这张表**与玩家坐标、地图、时间全都无关**，只算一次。
 * 移动时它一格都不变，变化的只有从底下滚过去的地图 —— 这就是「固定视野范围」。
 */
export function buildVisionMask() {
  const m = new Float32Array(VIEW * VIEW);
  const c = (VIEW - 1) / 2;
  for (let vy = 0; vy < VIEW; vy++) {
    for (let vx = 0; vx < VIEW; vx++) {
      const dx = vx - c, dy = vy - c;
      const d = Math.sqrt(dx * dx + dy * dy);
      // 半径内全亮，最后约 1.4 格柔和过渡到不透明黑（smoothstep，无硬边）
      const t = clamp((d - (VISION_R - 0.7)) / 1.4, 0, 1);
      m[vy * VIEW + vx] = t * t * (3 - 2 * t);
    }
  }
  return m;
}

/**
 * 渲染专用：以「显示坐标」（可以是小数）为中心的软可见度，每格 0..1。
 *
 * 为什么需要它：computeSight() 只接受整数格，而玩家是逐帧平滑移动的。
 * 直接用整数格算，视野会在跨格的那一帧整块跳一格 —— 雾层跟着整块重排，
 * 玩家看到的就是走动时黑雾一圈一圈地闪。这里对周围四个整数格的视野做
 * 双线性混合，像素级位置变化就能连续反映到黑幕浓度上。
 *
 * 只给画雾用。实体显隐、怪物感知、心跳音效仍然只认 computeSight().lit，
 * 一行都不许改（改了怪就会穿墙看见人）。
 *
 * 返回值是**复用的**同一块缓冲（避免每帧分配），下一帧再调用就会被覆盖，
 * 调用方必须在同一帧里立刻消费掉（目前只有 renderFrame → draw 一条路）。
 */
const softCache = new WeakMap();   // grid -> Map('x,y,sight,peek' -> computeSight 结果)
/* 每帧一块 N*N 的浮点缓冲够用了（调用方在同一帧里立刻消费掉），
   免得 60fps 下每秒分配几十次、把 GC 拖进画面。 */
let softBuf = null, softBufN = 0;

export function softSight(grid, px, py, sight = FOG_SIGHT, peek = FOG_PEEK) {
  const cells = N * N;
  if (softBufN !== cells) { softBuf = new Float32Array(cells); softBufN = cells; }
  const acc = softBuf;
  acc.fill(0);
  const x0 = Math.floor(px), y0 = Math.floor(py);
  const fx = px - x0, fy = py - y0;
  /* 玩家通常在同一格里待十几帧，四个角点的 computeSight 结果可以缓存。
     按 grid 引用分桶（换图 = 新 grid 对象 = 新桶），每桶只留最近 8 格。 */
  let bucket = softCache.get(grid);
  if (!bucket) { bucket = new Map(); softCache.set(grid, bucket); }
  const corner = (cx, cy) => {
    const key = cx + ',' + cy + ',' + sight + ',' + peek;
    let s = bucket.get(key);
    if (s) { bucket.delete(key); bucket.set(key, s); return s; }   // LRU touch
    s = computeSight(grid, cx, cy, sight, peek);
    bucket.set(key, s);
    if (bucket.size > 8) bucket.delete(bucket.keys().next().value);
    return s;
  };
  // 四个角点的权重；玩家正好在整格上时权重退化成一个角点
  const ws = [
    [x0, y0, (1 - fx) * (1 - fy)],
    [x0 + 1, y0, fx * (1 - fy)],
    [x0, y0 + 1, (1 - fx) * fy],
    [x0 + 1, y0 + 1, fx * fy],
  ];
  for (let n = 0; n < 4; n++) {
    const w = ws[n][2];
    if (w <= 1e-4) continue;
    const s = corner(ws[n][0], ws[n][1]);
    const list = s.litList;
    for (let i = 0; i < list.length; i++) acc[list[i]] += w;
  }
  return acc;
}

/**
 * 每格黑幕浓度的目标值。只认 sight.lit：墙后 / 射线外的格子一律盖成
 * 不透明黑，玩家看不到墙后地板；亮格则取固定渐晕的浓度。
 */
export function fogTargets(mask, sight, camX, camY) {
  const out = new Float32Array(VIEW * VIEW);
  /* sight 可以是两种东西：
     · computeSight() 的返回值 —— 按整数格的布尔 lit（逻辑真源，AI/判定都用它）；
     · softSight() 返回的 Float32Array —— 每格 0..1 的**软可见度**，渲染专用。
       后者已经把「玩家在格与格之间」的连续位置烘进去了，直接采样即可。 */
  const vis = sight instanceof Float32Array ? sight : null;
  /* 相机是浮点格坐标（玩家显示坐标 - 半屏），玩家每一步都在中间帧里连续推进。
     以前这里按 round 后的整数相机取样：跨格的那一帧，边界整圈格的浓度目标会从
     mask[k] 一次性跳到 FOG_SOLID，再由 approachFog 用 100ms 追回来，看起来就是
     走动时黑雾一圈一圈地闪。现在对「该点是否被点亮」做双线性插值：跨格时边界格
     的浓度在相邻两格之间连续过渡，跳变被摊到整段移动里，不再有单帧的整块翻转。
     相机正好落在整格上时（站立、或旧调用方传整数）插值权重退化，结果与原来逐格
     完全一致，所以不会改变静止画面。 */
  const px = Number.isFinite(camX) ? camX : 0;
  const py = Number.isFinite(camY) ? camY : 0;
  const x0 = Math.floor(px), fx = px - x0;
  const y0 = Math.floor(py), fy = py - y0;
  // 一格是否「黑暗」：被点亮=0，没点亮=1，图外也算全黑
  const darkAt = (x, y) => {
    if (x < 0 || x >= N || y < 0 || y >= N) return 1;
    const i = y * N + x;
    return vis ? 1 - vis[i] : (sight.lit[i] ? 0 : 1);
  };
  for (let vy = 0; vy < VIEW; vy++) {
    for (let vx = 0; vx < VIEW; vx++) {
      const k = vy * VIEW + vx;
      const wx = x0 + vx, wy = y0 + vy;
      // 四个相邻格的权重（整数相机时只有 fx=fy=0 那一项为 1）
      const d00 = darkAt(wx, wy),     d10 = darkAt(wx + 1, wy);
      const d01 = darkAt(wx, wy + 1), d11 = darkAt(wx + 1, wy + 1);
      const d = (d00 * (1 - fx) + d10 * fx) * (1 - fy)
              + (d01 * (1 - fx) + d11 * fx) * fy;
      // 渐晕 mask 是固定的屏幕位置衰减，黑暗度再叠上去
      out[k] = mask[k] + (1 - mask[k]) * d;
    }
  }
  return out;
}

/** 逐帧把当前浓度推向目标：指数平滑，单调收敛、不过冲、帧率无关，边缘翻转时不来回抖 */
export function approachFog(cur, target, dtMs) {
  if (!(dtMs > 0)) return cur;
  const k = 1 - Math.exp(-3 * dtMs / FOG_FADE_MS);
  for (let i = 0; i < cur.length; i++) {
    cur[i] += (target[i] - cur[i]) * k;
  }
  return cur;
}

/**
 * 在专用雾层 canvas 上画雾。alpha 是 approachFog 平滑后的每格黑幕浓度（0..1）。
 * 像素对齐取整、相邻格无缝不重叠，避免浮点 cell 造成的接缝暗线。
 */
export function drawFog(fogCtx, alpha, cell) {
  const s = VIEW * cell;
  fogCtx.clearRect(0, 0, s, s);
  for (let vy = 0; vy < VIEW; vy++) {
    for (let vx = 0; vx < VIEW; vx++) {
      const a = alpha[vy * VIEW + vx];
      if (a <= 0.001) continue;
      const x0 = Math.round(vx * cell);
      const y0 = Math.round(vy * cell);
      const x1 = Math.round((vx + 1) * cell);
      const y1 = Math.round((vy + 1) * cell);
      fogCtx.fillStyle = a >= 0.999 ? '#000000' : 'rgba(0,0,0,' + a.toFixed(3) + ')';
      fogCtx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
  }
}