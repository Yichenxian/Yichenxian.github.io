import { N, idx } from '../escape-map.js?v=20261210g';
import { VIEW, computeSight, buildVisionMask, centerCam, FOG_PEEK, FOG_SIGHT }
  from '../escape-fog.js?v=20261210g';
const DX = (N - 1) >> 1;
const grid = new Uint8Array(N * N).fill(1);
for (let x = 6; x <= 20; x++) grid[idx(x, DX)] = 0;
for (let y = DX - 8; y <= DX; y++) grid[idx(20, y)] = 0;
const mask = buildVisionMask();
const darkAt = (s, wx, wy) => (wx < 0 || wx >= N || wy < 0 || wy >= N) ? 1 : (s.lit[wy * N + wx] ? 0 : 1);
function soft(s, camX, camY) {
  const o = new Float32Array(VIEW * VIEW);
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
const ease = (a, b, t) => a + (b - a) * (1 - Math.exp(-t / 85));
const path = [];
for (let i = 1; i <= 10; i++) path.push([6 + i, DX]);
for (let i = 1; i <= 8; i++) path.push([20, DX - i]);
let prev = null, frame = 0, px = 6, py = DX;
const alpha = new Float32Array(VIEW * VIEW).fill(1);
const hits = [];
for (const [tx, ty] of path) {
  for (let t = 0; t < 160; t += 16) {
    const fx = px + (tx - px) * ease(0, 1, t), fy = py + (ty - py) * ease(0, 1, t);
    const s = computeSight(grid, tx, ty, FOG_SIGHT, FOG_PEEK);
    const cam = centerCam(fx, fy);
    const tg = soft(s, cam.camX, cam.camY);
    const k = 1 - Math.exp(-3 * 16 / 100);
    for (let i = 0; i < VIEW * VIEW; i++) alpha[i] += (tg[i] - alpha[i]) * k;
    const cur = Float32Array.from(alpha);
    if (prev) {
      let j = 0, at = -1;
      for (let i = 0; i < VIEW * VIEW; i++) { const d = Math.abs(cur[i] - prev[i]); if (d > j) { j = d; at = i; } }
      if (j > 0.15) hits.push({ frame, jump: +j.toFixed(2), cell: at, vx: at % VIEW, vy: (at - at % VIEW) / VIEW, target: +tg[at].toFixed(2) });
    }
    prev = cur; frame++;
  }
  px = tx; py = ty;
}
console.log('B 方案里 jump>0.15 的帧：', hits.length);
console.log(hits.slice(0, 12).map(h => `帧${h.frame} 跳${h.jump} 屏幕格(${h.vx},${h.vy}) 目标${h.target}`).join('\n'));
