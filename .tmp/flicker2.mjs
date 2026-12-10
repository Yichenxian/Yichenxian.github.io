/* 对比三种雾取样：
   A 现状：integer cam + 硬取 lit
   B 已实施：float cam + 双线性 lit（sight 仍按权威格算）
   C 候选：在显示位置两侧各算一次 sight，再按小数比例插值（sight 也连续） */
import { N, idx, generateMap, setMapSize } from '../escape-map.js?v=20261210i';
import { VIEW, computeSight, centerCam, fogTargets, approachFog, buildVisionMask,
         FOG_SIGHT, FOG_PEEK } from '../escape-fog.js?v=20261210i';

const mask = buildVisionMask();
setMapSize(51);
const map = generateMap(13);
const grid = map.grid;
let best = null;
for (let y = 1; y < N - 1; y++) {
  let run = 0, start = 0;
  for (let x = 1; x < N - 1; x++) {
    if (grid[idx(x, y)] === 0) { if (!run) start = x; run++; }
    else { if (!best || run > best.len) best = { y, start, len: run }; run = 0; }
  }
  if (!best || run > best.len) best = { y, start, len: run };
}
const y0 = best.y, x0 = best.start + 1;

// C：把 camX 落在两格之间时，用两侧 sight 的 target 做线性混合
function targetSmooth(grid, px, py, camX, camY) {
  const x0i = Math.floor(px), x1i = Math.ceil(px);
  const fx = px - x0i;
  const s0 = computeSight(grid, x0i, py, FOG_SIGHT, FOG_PEEK);
  const t0 = fogTargets(mask, s0, camX, camY);
  if (fx < 1e-6) return t0;
  const s1 = computeSight(grid, x1i, py, FOG_SIGHT, FOG_PEEK);
  const t1 = fogTargets(mask, s1, camX, camY);
  for (let i = 0; i < t0.length; i++) t0[i] = t0[i] * (1 - fx) + t1[i] * fx;
  return t0;
}

function run(label, mode) {
  const STEP_MS = 160, FRAME_MS = 16;
  let dispX = x0, target = x0, hold = 0;
  const alpha = new Float32Array(VIEW * VIEW).fill(1);
  const dark = [];
  let prevT = null, targetMaxJump = 0, hardFlips = 0, rev = 0, maxRev = 0;

  for (let t = 0; t < 2600; t += FRAME_MS) {
    if (hold <= 0 && target < x0 + 12) { target++; hold = STEP_MS; }
    hold -= FRAME_MS;
    const k = 1 - Math.exp(-FRAME_MS / 85);
    dispX += (target - dispX) * k;
    if (Math.abs(target - dispX) < 0.002) dispX = target;

    const cam = centerCam(dispX, y0);
    let tgt;
    if (mode === 'A') {
      const s = computeSight(grid, Math.round(target), y0, FOG_SIGHT, FOG_PEEK);
      tgt = fogTargets(mask, s, Math.round(cam.camX), cam.camY);
    } else if (mode === 'B') {
      const s = computeSight(grid, Math.round(target), y0, FOG_SIGHT, FOG_PEEK);
      tgt = fogTargets(mask, s, cam.camX, cam.camY);
    } else {
      tgt = targetSmooth(grid, dispX, y0, cam.camX, cam.camY);
    }
    if (prevT) {
      let mx = 0;
      for (let i = 0; i < tgt.length; i++) {
        const d = Math.abs(tgt[i] - prevT[i]);
        if (d > 0.5) hardFlips++;
        mx = Math.max(mx, d);
      }
      targetMaxJump = Math.max(targetMaxJump, mx);
    }
    prevT = Float32Array.from(tgt);
    approachFog(alpha, tgt, 100);
    let s = 0;
    for (let i = 0; i < alpha.length; i++) s += alpha[i];
    const d = s / alpha.length;
    if (dark.length) { const dd = d - dark[dark.length - 1]; if (dd > 0.004) { rev++; maxRev = Math.max(maxRev, dd); } }
    dark.push(d);
  }
  console.log(label.padEnd(30) + '反向帧 ' + String(rev).padStart(3) +
    ' | 单帧最大回升 ' + maxRev.toFixed(4) +
    ' | 目标最大跳变 ' + targetMaxJump.toFixed(3) +
    ' | 硬翻转格次 ' + String(hardFlips).padStart(4));
}

console.log(`走廊 y=${y0} 起点 x=${x0}，走 12 格\n`);
run('A 现状：整格取样', 'A');
run('B 已实施：浮点+双线性', 'B');
run('C 候选：两侧 sight 插值', 'C');
