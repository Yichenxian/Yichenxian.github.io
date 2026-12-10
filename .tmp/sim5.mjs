/* 第三个来源：lit 本身在步进瞬间整块跳变（权威格变了）。
   所以除了「屏幕取样」还要处理「光照本身的时间跳变」。
   比较：
   A 现状（取整锚点 + 屏幕空间缓动）
   B 分数相机 + 双线性取样（lit 仍瞬间跳）
   C 世界坐标的「可见度场」逐格缓动 + 双线性取样（世界锚定，不会拖影） */
import { N, idx } from '../escape-map.js?v=20261210g';
import { VIEW, computeSight, buildVisionMask, centerCam, FOG_PEEK, FOG_SIGHT }
  from '../escape-fog.js?v=20261210g';

const DX = (N - 1) >> 1;
const grid = new Uint8Array(N * N).fill(1);
for (let x = 6; x <= 20; x++) grid[idx(x, DX)] = 0;
for (let y = DX - 8; y <= DX; y++) grid[idx(20, y)] = 0;
const mask = buildVisionMask();
const darkAt = (sight, wx, wy) =>
  (wx < 0 || wx >= N || wy < 0 || wy >= N) ? 1 : (sight.lit[wy * N + wx] ? 0 : 1);

const W = VIEW + 4;   // 世界坐标缓动场的边长
const field = new Float32Array(W * W);

function fogFrom(sight, camX, camY, soft) {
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
/** C：先把 lit 缓动进世界场，再双线性取样 */
function worldFieldStep(sight, camX, camY, dt, reset) {
  const bx = Math.floor(camX) - 2, by = Math.floor(camY) - 2;
  const k = reset ? 1 : 1 - Math.exp(-3 * dt / 100);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const wx = bx + i, wy = by + j;
    const t = darkAt(sight, wx, wy);
    const p = j * W + i;
    field[p] += (t - field[p]) * k;
  }
  const o = new Float32Array(VIEW * VIEW);
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    const fx = camX - bx + vx, fy = camY - by + vy;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const s = (i, j) => field[Math.min(W - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
    const d = s(x0, y0) * (1 - tx) * (1 - ty) + s(x0 + 1, y0) * tx * (1 - ty)
      + s(x0, y0 + 1) * (1 - tx) * ty + s(x0 + 1, y0 + 1) * tx * ty;
    const m = mask[vy * VIEW + vx];
    o[vy * VIEW + vx] = m + (1 - m) * d;
  }
  return o;
}

const path = [];
for (let i = 1; i <= 10; i++) path.push([6 + i, DX]);
for (let i = 1; i <= 8; i++) path.push([20, DX - i]);
const ease = (a, b, t) => a + (b - a) * (1 - Math.exp(-t / 85));

function run(label, mode) {
  const alpha = new Float32Array(VIEW * VIEW).fill(1);
  field.fill(1);
  let prev = null, maxJump = 0, big = 0, frames = 0;
  let px = 6, py = DX, first = true;
  for (const [tx, ty] of path) {
    for (let t = 0; t < 160; t += 16) {
      const fx = px + (tx - px) * ease(0, 1, t);
      const fy = py + (ty - py) * ease(0, 1, t);
      const sight = computeSight(grid, tx, ty, FOG_SIGHT, FOG_PEEK);
      const cam = centerCam(fx, fy);
      let tg;
      if (mode === 'C') tg = worldFieldStep(sight, cam.camX, cam.camY, 16, first);
      else tg = fogFrom(sight, cam.camX, cam.camY, mode === 'B');
      if (mode !== 'C') {
        // 屏幕空间缓动（现状就是这么做的）
        const k = 1 - Math.exp(-3 * 16 / 100);
        for (let i = 0; i < VIEW * VIEW; i++) alpha[i] += (tg[i] - alpha[i]) * k;
        tg = Float32Array.from(alpha);
      }
      if (prev) {
        let j = 0;
        for (let i = 0; i < VIEW * VIEW; i++) j = Math.max(j, Math.abs(tg[i] - prev[i]));
        maxJump = Math.max(maxJump, j);
        if (j > 0.2) big++;
      }
      prev = Float32Array.from(tg);
      frames++; first = false;
    }
    px = tx; py = ty;
  }
  console.log(label.padEnd(30) + '最大跳变 ' + maxJump.toFixed(3) +
    '，大跳帧 ' + String(big).padStart(3) + '/' + frames);
}

console.log('东 10 步 + 北 8 步，160ms/步\n');
run('A 现状', 'A');
run('B 分数取样（lit 仍瞬跳）', 'B');
run('C 世界场缓动 + 分数取样', 'C');
