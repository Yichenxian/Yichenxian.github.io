/* 用真实模块复现「走动时黑雾闪」并对比修法。
   指标 = 整屏平均黑度（雾层 alpha 的均值）在行走过程中的反向跳变次数。
   行走时视野单调扩大 → 黑度应单调下降；任何明显回升都是肉眼看到的「闪一下」。 */
import { N, idx, xOf, yOf, generateMap, setMapSize } from '../escape-map.js?v=20261210i';
import { VIEW, computeSight, centerCam, fogTargets, approachFog, buildVisionMask,
         FOG_SIGHT, FOG_PEEK } from '../escape-fog.js?v=20261210i';

const mask = buildVisionMask();
setMapSize(51);
const map = generateMap(13);
const grid = map.grid, sp = map.spawns[0];
const HALF = (VIEW - 1) / 2;

// 找一条从出生点出发的水平长廊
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
console.log(`走廊 y=${y0} 起点 x=${x0} 长 ${best.len}`);

function run(label, useFloatCam) {
  const STEP_MS = 160, FRAME_MS = 16;
  let dispX = x0;
  let target = x0;
  let hold = 0;
  const alpha = new Float32Array(VIEW * VIEW).fill(1);
  let lastFrameAt = 0;
  const darkSeries = [];
  let prevTarget = null;
  let cellReversals = 0, frameReversals = 0, maxFrameJump = 0;
  let targetMaxJump = 0;

  for (let t = 0; t < 2600; t += FRAME_MS) {
    if (hold <= 0 && target < x0 + 12) { target++; hold = STEP_MS; }
    hold -= FRAME_MS;
    // easeDisp 同款平滑（DISP_TAU=85）
    const k = 1 - Math.exp(-FRAME_MS / 85);
    dispX += (target - dispX) * k;
    if (Math.abs(target - dispX) < 0.002) dispX = target;

    const sight = computeSight(grid, Math.round(target), y0, FOG_SIGHT, FOG_PEEK);
    const cam = centerCam(dispX, y0);
    const tgt = fogTargets(mask, sight, useFloatCam ? cam.camX : Math.round(cam.camX), cam.camY);
    if (prevTarget) {
      let mx = 0;
      for (let i = 0; i < tgt.length; i++) {
        const d = Math.abs(tgt[i] - prevTarget[i]);
        if (d > 0.5) cellReversals++;
        mx = Math.max(mx, d);
      }
      targetMaxJump = Math.max(targetMaxJump, mx);
    }
    prevTarget = Float32Array.from(tgt);

    const dt = lastFrameAt ? FRAME_MS : 100;
    lastFrameAt = t;
    approachFog(alpha, tgt, dt);
    let sum = 0;
    for (let i = 0; i < alpha.length; i++) sum += alpha[i];
    const dark = sum / alpha.length;
    if (darkSeries.length) {
      const dd = dark - darkSeries[darkSeries.length - 1];
      if (dd > 0.004) { frameReversals++; maxFrameJump = Math.max(maxFrameJump, dd); }
    }
    darkSeries.push(dark);
  }
  const dmin = Math.min(...darkSeries), dmax = Math.max(...darkSeries);
  console.log(
    label.padEnd(26) +
    '整屏黑度反向帧 ' + String(frameReversals).padStart(3) +
    ' | 单帧最大回升 ' + maxFrameJump.toFixed(4) +
    ' | 目标单帧最大跳变 ' + targetMaxJump.toFixed(3) +
    ' | 硬翻转格次 ' + cellReversals +
    ' | 黑度区间 ' + dmin.toFixed(3) + '~' + dmax.toFixed(3)
  );
  return { frameReversals, maxFrameJump };
}

console.log('\n行走 12 格（每格 160ms，每帧 16ms），相机带 easeDisp 平滑：\n');
const a = run('现状（按整格取样）', false);
const b = run('修法（浮点相机+双线性）', true);
console.log('\n反向帧 ' + a.frameReversals + ' → ' + b.frameReversals +
  '，单帧最大回升 ' + a.maxFrameJump.toFixed(4) + ' → ' + b.maxFrameJump.toFixed(4));
