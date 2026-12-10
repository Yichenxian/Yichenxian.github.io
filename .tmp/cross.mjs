/* 最终判据：屏幕格 alpha 穿越 0.5 的次数。
   视觉上「一闪」= 某一格在短时间内由黑变亮又变回黑。
   干净的实现：边界平滑滑过，每帧只有很少几格跨过 0.5；
   病的实现：整条边界在一帧内同时跨过 0.5（一片区域同时亮/暗一下）。 */
import { N, idx } from '../escape-map.js?v=20261210g';
import { VIEW, computeSight, buildVisionMask, centerCam, FOG_PEEK, FOG_SIGHT }
  from '../escape-fog.js?v=20261210g';

const DX = (N - 1) >> 1;
const grid = new Uint8Array(N * N).fill(1);
for (let x = 6; x <= 20; x++) grid[idx(x, DX)] = 0;
for (let y = DX - 8; y <= DX; y++) grid[idx(20, y)] = 0;
const mask = buildVisionMask();
const darkAt = (s, wx, wy) => (wx < 0 || wx >= N || wy < 0 || wy >= N) ? 1 : (s.lit[wy * N + wx] ? 0 : 1);

function target(s, camX, camY, bilinear) {
  const o = new Float32Array(VIEW * VIEW);
  if (!bilinear) {
    const ax = Math.round(camX), ay = Math.round(camY);
    for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++)
      o[vy * VIEW + vx] = Math.max(mask[vy * VIEW + vx], darkAt(s, ax + vx, ay + vy));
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

function run(label, { bilinear, fadeMs }) {
  const alpha = new Float32Array(VIEW * VIEW).fill(1);
  let prev = null, frames = 0, worstPerFrame = 0, worstJump = 0;
  const crossings = new Int32Array(VIEW * VIEW);
  let px = 6, py = DX;
  for (const [tx, ty] of path) {
    for (let t = 0; t < 160; t += 16) {
      const fx = px + (tx - px) * ease(0, 1, t);
      const fy = py + (ty - py) * ease(0, 1, t);
      const s = computeSight(grid, tx, ty, FOG_SIGHT, FOG_PEEK);
      const cam = centerCam(fx, fy);
      const tg = target(s, cam.camX, cam.camY, bilinear);
      const k = 1 - Math.exp(-3 * 16 / fadeMs);
      for (let i = 0; i < VIEW * VIEW; i++) alpha[i] += (tg[i] - alpha[i]) * k;
      if (prev) {
        let n = 0, j = 0;
        for (let i = 0; i < VIEW * VIEW; i++) {
          if ((prev[i] - 0.5) * (alpha[i] - 0.5) < 0) { n++; crossings[i]++; }
          j = Math.max(j, Math.abs(alpha[i] - prev[i]));
        }
        worstPerFrame = Math.max(worstPerFrame, n);
        worstJump = Math.max(worstJump, j);
      }
      prev = Float32Array.from(alpha);
      frames++;
    }
    px = tx; py = ty;
  }
  let rep = 0;
  for (let i = 0; i < VIEW * VIEW; i++) if (crossings[i] > 1) rep++;
  console.log(label.padEnd(34) + '单帧同时跨0.5最多 ' + String(worstPerFrame).padStart(2) + ' 格' +
    '   单帧最大浓度变化 ' + worstJump.toFixed(2) +
    '   反复跨0.5的格 ' + String(rep).padStart(2) + '/81');
}

console.log('路径：东 10 步 + 北 8 步（160ms/步，16ms/帧）\n');
run('A 现状：取整采样 + fade100', { bilinear: false, fadeMs: 100 });
run('B 双线性 + fade100', { bilinear: true, fadeMs: 100 });
run('C 双线性 + fade180', { bilinear: true, fadeMs: 180 });
run('D 双线性 + fade240', { bilinear: true, fadeMs: 240 });
run('E 取整 + fade240（只调时长）', { bilinear: false, fadeMs: 240 });
