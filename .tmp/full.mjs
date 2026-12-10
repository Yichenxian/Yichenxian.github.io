/* 全链路模拟：fogTargets → approachFog → 逐格 alpha。
   比较「现状」与「分数相机 + 双线性取样」在连续走动时，屏幕上每格 alpha 的逐帧跳变。 */
import { N, idx } from '../escape-map.js?v=20261210g';
import { VIEW, computeSight, buildVisionMask, centerCam, approachFog, FOG_PEEK, FOG_SIGHT }
  from '../escape-fog.js?v=20261210g';

const DX = (N - 1) >> 1;
// 带拐弯的走廊：先向东 10 格，再向北 —— 边界变化更真实
const grid = new Uint8Array(N * N).fill(1);
for (let x = 6; x <= 20; x++) grid[idx(x, DX)] = 0;
for (let y = DX - 8; y <= DX; y++) grid[idx(20, y)] = 0;
const mask = buildVisionMask();

const darkAt = (sight, wx, wy) =>
  (wx < 0 || wx >= N || wy < 0 || wy >= N) ? 1 : (sight.lit[wy * N + wx] ? 0 : 1);

function targets(sight, camX, camY, soft) {
  const o = new Float32Array(VIEW * VIEW);
  if (!soft) {
    const ax = Math.round(camX), ay = Math.round(camY);
    for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
      o[vy * VIEW + vx] = Math.max(mask[vy * VIEW + vx], darkAt(sight, ax + vx, ay + vy));
    }
    return o;
  }
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    const fx = camX + vx, fy = camY + vy;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const d = darkAt(sight, x0, y0) * (1 - tx) * (1 - ty)
      + darkAt(sight, x0 + 1, y0) * tx * (1 - ty)
      + darkAt(sight, x0, y0 + 1) * (1 - tx) * ty
      + darkAt(sight, x0 + 1, y0 + 1) * tx * ty;
    const m = mask[vy * VIEW + vx];
    o[vy * VIEW + vx] = m + (1 - m) * d;
  }
  return o;
}

// 路径：向东 10 步，然后向北 8 步
const path = [];
for (let i = 1; i <= 10; i++) path.push([6 + i, DX]);
for (let i = 1; i <= 8; i++) path.push([20, DX - i]);

const ease = (a, b, t) => a + (b - a) * (1 - Math.exp(-t / 85));

function run(label, soft) {
  const alpha = new Float32Array(VIEW * VIEW).fill(1);
  let prev = null, maxJump = 0, big = 0, frames = 0, now = 0;
  const osc = new Int32Array(VIEW * VIEW), lastDir = new Int8Array(VIEW * VIEW);
  let px = 6, py = DX;   // 显示坐标起点
  const feed = (tx, ty, t) => {
    const fx = px + (tx - px) * ease(0, 1, t);
    const fy = py + (ty - py) * ease(0, 1, t);
    const sight = computeSight(grid, tx, ty, FOG_SIGHT, FOG_PEEK);  // 权威格：瞬间到位
    const cam = centerCam(fx, fy);
    const tg = targets(sight, cam.camX, cam.camY, soft);
    approachFog(alpha, tg, 16);
    if (prev) {
      let j = 0, cnt = 0;
      for (let k = 0; k < VIEW * VIEW; k++) {
        const d = Math.abs(alpha[k] - prev[k]);
        if (d > j) j = d;
        if (d > 0.12) cnt++;
      }
      maxJump = Math.max(maxJump, j);
      if (j > 0.2) big++;
      // 振荡检测：同一格相邻两帧的变化方向反转 = 肉眼看到的"闪"
      for (let k = 0; k < VIEW * VIEW; k++) {
        const d = alpha[k] - prev[k];
        if (Math.abs(d) < 0.004) continue;
        const dir = d > 0 ? 1 : -1;
        if (lastDir[k] && dir !== lastDir[k]) osc[k]++;
        lastDir[k] = dir;
      }
    }
    prev = Float32Array.from(alpha);
    frames++; now += 16;
  };
  for (const [tx, ty] of path) {
    for (let t = 0; t < 160; t += 16) feed(tx, ty, t);
    px = tx; py = ty;
  }
  let oscCells = 0, worstOsc = 0;
  for (let k = 0; k < VIEW * VIEW; k++) { if (osc[k] > 1) oscCells++; worstOsc = Math.max(worstOsc, osc[k]); }
  console.log(label.padEnd(26) + '单帧最大跳变 ' + maxJump.toFixed(3) +
    '，大跳帧 ' + String(big).padStart(3) + '/' + frames +
    '，来回抖的格 ' + String(oscCells).padStart(2) + '/81（最多抖 ' + worstOsc + ' 次）');
}

console.log('路径：东 10 步 + 北 8 步，160ms/步，16ms/帧，FOG_FADE_MS=100\n');
run('现状（取整锚点）', false);
run('修法（分数 + 双线性）', true);
