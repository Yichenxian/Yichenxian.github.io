/* 采样点约定对比：fx = camX + vx（左上角锚）vs camX + vx + 0.5（格中心）
   要求：相机整数对齐时结果与原实现逐格完全相同（不能改变静止时的画面）。 */
import { N, idx } from '../escape-map.js?v=20261210g';
import { VIEW, computeSight, buildVisionMask, centerCam, FOG_PEEK, FOG_SIGHT }
  from '../escape-fog.js?v=20261210g';

const DX = (N - 1) >> 1;
const grid = new Uint8Array(N * N).fill(1);
for (let x = 0; x < N; x++) { grid[idx(x, DX)] = 0; grid[idx(x, DX + 1)] = 0; }
// 再加几根柱子，制造不规则的暗区
for (let y = DX - 2; y <= DX + 3; y++) grid[idx(14, y)] = 1;
for (let x = 16; x <= 19; x++) grid[idx(x, DX + 3)] = 1;
const mask = buildVisionMask();

const dark = (sight, wx, wy) =>
  (wx < 0 || wx >= N || wy < 0 || wy >= N) ? 1 : (sight.lit[wy * N + wx] ? 0 : 1);

function hard(sight, camIX, camIY) {
  const o = new Float32Array(VIEW * VIEW);
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    o[vy * VIEW + vx] = Math.max(mask[vy * VIEW + vx], dark(sight, camIX + vx, camIY + vy));
  }
  return o;
}
function soft(sight, camX, camY, off) {
  const o = new Float32Array(VIEW * VIEW);
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    const fx = camX + vx + off, fy = camY + vy + off;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const d = dark(sight, x0, y0) * (1 - tx) * (1 - ty)
      + dark(sight, x0 + 1, y0) * tx * (1 - ty)
      + dark(sight, x0, y0 + 1) * (1 - tx) * ty
      + dark(sight, x0 + 1, y0 + 1) * tx * ty;
    const m = mask[vy * VIEW + vx];
    o[vy * VIEW + vx] = m + (1 - m) * d;
  }
  return o;
}

const sight = computeSight(grid, 12, DX, FOG_SIGHT, FOG_PEEK);
const h = hard(sight, 8, DX - 4);
for (const off of [0, 0.5]) {
  const s = soft(sight, 8, DX - 4, off);
  let worst = 0;
  for (let k = 0; k < VIEW * VIEW; k++) worst = Math.max(worst, Math.abs(s[k] - h[k]));
  console.log('off=' + off + ' 与现状逐格最大差 ' + worst.toFixed(4));
}

const ease = (a, b, t) => a + (b - a) * (1 - Math.exp(-t / 85));
function walk(off) {
  let prev = null, maxJump = 0, big = 0, n = 0, x0 = 12;
  for (let s = 0; s < 14; s++) {
    for (let t = 0; t < 160; t += 16) {
      const fx = x0 + ease(0, 1, t);
      const sg = computeSight(grid, x0 + 1, DX, FOG_SIGHT, FOG_PEEK);
      const cam = centerCam(fx, DX);
      const cur = soft(sg, cam.camX, cam.camY, off);
      if (prev) {
        let j = 0;
        for (let k = 0; k < VIEW * VIEW; k++) j = Math.max(j, Math.abs(cur[k] - prev[k]));
        maxJump = Math.max(maxJump, j);
        if (j > 0.5) big++;
      }
      prev = cur; n++;
    }
    x0++;
  }
  console.log('off=' + off + ' 走 14 步：最大跳变 ' + maxJump.toFixed(3) + '，硬跳帧 ' + big + '/' + n);
}
walk(0); walk(0.5);
