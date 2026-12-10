/* 方案矩阵：哪个组合能把「移动时的雾闪烁」压下去。
   指标（都在屏幕网格上算，接近肉眼看到的东西）：
   - maxJump  逐帧单格最大浓度跳变（0..1，越大越像"闪一下"）
   - pulses   单帧里有 >0.25 跳变的格数峰值（整片区域同时变 = 一片闪）
   - osc      同一格在整段行走中方向反转的次数（来回抖） */
import { N, idx } from '../escape-map.js?v=20261210g';
import { VIEW, computeSight, buildVisionMask, centerCam, FOG_PEEK, FOG_SIGHT }
  from '../escape-fog.js?v=20261210g';

const DX = (N - 1) >> 1;
const grid = new Uint8Array(N * N).fill(1);
for (let x = 6; x <= 20; x++) grid[idx(x, DX)] = 0;
for (let y = DX - 8; y <= DX; y++) grid[idx(20, y)] = 0;
const mask = buildVisionMask();
const darkAt = (s, wx, wy) => (wx < 0 || wx >= N || wy < 0 || wy >= N) ? 1 : (s.lit[wy * N + wx] ? 0 : 1);

function sample(s, camX, camY, bilinear) {
  const o = new Float32Array(VIEW * VIEW);
  if (!bilinear) {
    const ax = Math.round(camX), ay = Math.round(camY);
    for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
      o[vy * VIEW + vx] = Math.max(mask[vy * VIEW + vx], darkAt(s, ax + vx, ay + vy));
    }
    return o;
  }
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    const fx = camX + vx, fy = camY + vy;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const d = darkAt(s, x0, y0) * (1 - tx) * (1 - ty) + darkAt(s, x0 + 1, y0) * tx * (1 - ty)
      + darkAt(s, x0, y0 + 1) * (1 - tx) * ty + darkAt(s, x0 + 1, y0 + 1) * tx * ty;
    const m = mask[vy * VIEW + vx];
    o[vy * VIEW + vx] = m + (1 - m) * d;
  }
  return o;
}

const path = [];
for (let i = 1; i <= 10; i++) path.push([6 + i, DX]);
for (let i = 1; i <= 8; i++) path.push([20, DX - i]);
const ease = (a, b, t) => a + (b - a) * (1 - Math.exp(-t / 85));

function run(label, { bilinear, sightAtDisplay, fadeMs }) {
  const alpha = new Float32Array(VIEW * VIEW).fill(1);
  const lastDir = new Int8Array(VIEW * VIEW), osc = new Int32Array(VIEW * VIEW);
  let prev = null, maxJump = 0, pulses = 0, frames = 0;
  let px = 6, py = DX;
  for (const [tx, ty] of path) {
    for (let t = 0; t < 160; t += 16) {
      const fx = px + (tx - px) * ease(0, 1, t);
      const fy = py + (ty - py) * ease(0, 1, t);
      // 观战/参考格：sightAtDisplay 用「显示位置所在的格」，否则用权威目标格
      const sx0 = sightAtDisplay ? Math.round(fx) : tx;
      const sy0 = sightAtDisplay ? Math.round(fy) : ty;
      const s = computeSight(grid, sx0, sy0, FOG_SIGHT, FOG_PEEK);
      const cam = centerCam(fx, fy);
      const tg = sample(s, cam.camX, cam.camY, bilinear);
      const k = 1 - Math.exp(-3 * 16 / fadeMs);
      for (let i = 0; i < VIEW * VIEW; i++) alpha[i] += (tg[i] - alpha[i]) * k;
      const cur = Float32Array.from(alpha);
      if (prev) {
        let j = 0, n = 0;
        for (let i = 0; i < VIEW * VIEW; i++) {
          const d = Math.abs(cur[i] - prev[i]);
          if (d > j) j = d;
          if (d > 0.25) n++;
          const sd = cur[i] - prev[i];
          if (Math.abs(sd) > 0.004) {
            const dir = sd > 0 ? 1 : -1;
            if (lastDir[i] && dir !== lastDir[i]) osc[i]++;
            lastDir[i] = dir;
          }
        }
        maxJump = Math.max(maxJump, j);
        pulses = Math.max(pulses, n);
      }
      prev = cur; frames++;
    }
    px = tx; py = ty;
  }
  let oscCells = 0, worst = 0;
  for (let i = 0; i < VIEW * VIEW; i++) { if (osc[i] > 2) oscCells++; worst = Math.max(worst, osc[i]); }
  console.log(label.padEnd(38) + 'maxJump ' + maxJump.toFixed(2) +
    '  同帧大跳格数 ' + String(pulses).padStart(2) +
    '  抖动格 ' + String(oscCells).padStart(2) + '/81(最多' + worst + ')');
}

console.log('一次行走 18 步（160ms/步，16ms/帧）\n');
run('A 现状（取整采样, 权威格, 100ms）', { bilinear: false, sightAtDisplay: false, fadeMs: 100 });
run('B 双线性采样', { bilinear: true, sightAtDisplay: false, fadeMs: 100 });
run('C 显示格视线', { bilinear: false, sightAtDisplay: true, fadeMs: 100 });
run('D 双线性 + 显示格视线', { bilinear: true, sightAtDisplay: true, fadeMs: 100 });
run('E D + fade 160ms', { bilinear: true, sightAtDisplay: true, fadeMs: 160 });
run('F D + fade 220ms', { bilinear: true, sightAtDisplay: true, fadeMs: 220 });
run('G A + fade 220ms（只调时长）', { bilinear: false, sightAtDisplay: false, fadeMs: 220 });
