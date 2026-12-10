/* 修正模拟：显示坐标必须用 easeDisp 的累积形式（不能每步重置），
   否则模拟本身会造出每步 0.18 格的假跳变。 */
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

function run(label, { bilinear, fadeMs }) {
  const alpha = new Float32Array(VIEW * VIEW).fill(1);
  const osc = new Int32Array(VIEW * VIEW), lastDir = new Int8Array(VIEW * VIEW);
  let prev = null, frames = 0, maxJump = 0, worstCells = 0;
  // easeDisp 累积形式
  let dispX = 6, dispY = DX;
  for (const [tx, ty] of path) {
    for (let t = 0; t < 160; t += 16) {
      const kd = 1 - Math.exp(-16 / 85);
      dispX += (tx - dispX) * kd;
      dispY += (ty - dispY) * kd;
      const s = computeSight(grid, tx, ty, FOG_SIGHT, FOG_PEEK);
      const cam = centerCam(dispX, dispY);
      const tg = sample(s, cam.camX, cam.camY, bilinear);
      const k = 1 - Math.exp(-3 * 16 / fadeMs);
      for (let i = 0; i < VIEW * VIEW; i++) alpha[i] += (tg[i] - alpha[i]) * k;
      if (prev) {
        let j = 0, n = 0;
        for (let i = 0; i < VIEW * VIEW; i++) {
          const d = Math.abs(alpha[i] - prev[i]);
          if (d > j) j = d;
          if (d > 0.25) n++;
          const sd = alpha[i] - prev[i];
          if (Math.abs(sd) > 0.004) {
            const dir = sd > 0 ? 1 : -1;
            if (lastDir[i] && dir !== lastDir[i]) osc[i]++;
            lastDir[i] = dir;
          }
        }
        maxJump = Math.max(maxJump, j);
        worstCells = Math.max(worstCells, n);
      }
      prev = Float32Array.from(alpha);
      frames++;
    }
  }
  let oscCells = 0, worst = 0;
  for (let i = 0; i < VIEW * VIEW; i++) { if (osc[i] > 2) oscCells++; worst = Math.max(worst, osc[i]); }
  console.log(label.padEnd(30) + '单帧最大浓度跳变 ' + maxJump.toFixed(2) +
    '  同帧>0.25格数 ' + String(worstCells).padStart(2) +
    '  来回抖格 ' + String(oscCells).padStart(2) + '/81(最多' + worst + '次)');
}

console.log('18 步行走，160ms/步，16ms/帧（显示坐标用 easeDisp 累积式）\n');
run('A 现状（取整 + fade100）', { bilinear: false, fadeMs: 100 });
run('B 双线性 + fade100', { bilinear: true, fadeMs: 100 });
run('C 双线性 + fade160', { bilinear: true, fadeMs: 160 });
run('D 取整 + fade160', { bilinear: false, fadeMs: 160 });
