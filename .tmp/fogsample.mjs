/* 验证 fogTargets 的两种性质：
   1) 相机落在整格上时，与旧的「按格取 lit」实现逐格完全一致（不能改变静止画面）；
   2) 相机在格与格之间时，边界格的浓度取 0..1 之间的插值（而不是 0 或 1 硬跳）。 */
import { N, idx } from '../escape-map.js?v=20261210g';
import { VIEW, fogTargets, buildVisionMask, computeSight, FOG_SIGHT, FOG_PEEK } from '../escape-fog.js?v=20261210g';

const mask = buildVisionMask();
// 一条东西走廊：y=13 一行通路，其余是墙
const grid = new Uint8Array(N * N).fill(1);
for (let x = 0; x < N; x++) grid[idx(x, 13)] = 0;
// 用真实的 computeSight 造 sight（走廊里是十字视野，边界很真实）
const sight = computeSight(grid, 21, 13, FOG_SIGHT, FOG_PEEK);

function oldImpl(mask, sight, camX, camY) {
  const out = new Float32Array(VIEW * VIEW);
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    const k = vy * VIEW + vx;
    const wx = camX + vx, wy = camY + vy;
    if (wx < 0 || wx >= N || wy < 0 || wy >= N) { out[k] = 1; continue; }
    out[k] = sight.lit[wy * N + wx] ? mask[k] : 1;
  }
  return out;
}

let fails = 0;
const fail = m => { console.log('FAIL ' + m); fails++; };

// 1) 整数相机 → 完全一致
for (const [cx, cy] of [[20, 9], [21, 9], [30, 13], [11, 9]]) {
  const a = oldImpl(mask, sight, cx, cy);
  const b = fogTargets(mask, sight, cx, cy);
  let maxd = 0;
  for (let i = 0; i < a.length; i++) maxd = Math.max(maxd, Math.abs(a[i] - b[i]));
  if (maxd > 1e-6) fail(`整数相机 (${cx},${cy}) 与旧实现差 ${maxd}`);
}
console.log('OK 整数相机下与旧实现逐格一致');

// 2) 半格相机 → 边界格必须出现插值值
const half = fogTargets(mask, sight, 20.5, 9);
let interp = 0, hard = 0;
for (let i = 0; i < half.length; i++) {
  const v = half[i];
  const isHard = Math.abs(v - mask[i]) < 1e-6 || Math.abs(v - 1) < 1e-6;
  if (isHard) hard++; else interp++;
}
if (interp <= 0) fail('半格相机没有任何插值格（说明仍在按整格硬取）');
console.log(`OK 半格相机：插值格 ${interp} / 硬取值 ${hard}`);

// 3) 连续推进：同一屏幕格的目标值不能一帧跳满
const cam0 = 20.0;
let prev = fogTargets(mask, sight, cam0, 9);
let maxJump = 0;
for (let s = 0; s <= 40; s++) {
  const cam = cam0 + s * 0.025;            // 一小步一小步挪
  const cur = fogTargets(mask, sight, cam, 9);
  for (let i = 0; i < cur.length; i++) maxJump = Math.max(maxJump, Math.abs(cur[i] - prev[i]));
  prev = cur;
}
console.log('连续推进 1 格：单次（0.025 格）最大目标跳变 ' + maxJump.toFixed(3));
if (maxJump > 0.12) fail('连续推进仍有整块跳变 ' + maxJump);

// 4) 旧实现在同样推进下的跳变量，做对照
prev = oldImpl(mask, sight, 20, 9);
let oldMax = 0;
for (let s = 0; s <= 40; s++) {
  const cur = oldImpl(mask, sight, Math.round(20 + s * 0.025), 9);
  for (let i = 0; i < cur.length; i++) oldMax = Math.max(oldMax, Math.abs(cur[i] - prev[i]));
  prev = cur;
}
console.log('对照：旧实现在同样推进下最大目标跳变 ' + oldMax.toFixed(3) + '（1.0 = 一整块翻转）');

console.log(fails ? `\n${fails} 个用例失败` : '\n全部通过');
process.exit(fails ? 1 : 0);
