/* 方案④：sight 保持权威格（gameplay 不受影响），只把「屏幕格 → 世界格」的
   黑幕取样改成按分数相机双线性 —— 让那一格宽的明暗边界"滑"过去而不是"跳"过去。 */
import { N, idx } from '../escape-map.js?v=20261210g';
import { VIEW, computeSight, buildVisionMask, centerCam, FOG_PEEK, FOG_SIGHT }
  from '../escape-fog.js?v=20261210g';

const DX = (N - 1) >> 1;
const grid = new Uint8Array(N * N).fill(1);
for (let x = 0; x < N; x++) { grid[idx(x, DX)] = 0; grid[idx(x, DX + 1)] = 0; }
const mask = buildVisionMask();

const darkAt = (sight, wx, wy) => {
  if (wx < 0 || wx >= N || wy < 0 || wy >= N) return 1;
  return sight.lit[wy * N + wx] ? 0 : 1;
};

function hardFog(sight, camIX, camIY) {
  const out = new Float32Array(VIEW * VIEW);
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    out[vy * VIEW + vx] = Math.max(mask[vy * VIEW + vx],
      darkAt(sight, camIX + vx, camIY + vy));
  }
  return out;
}
function softFog(sight, camX, camY) {
  const out = new Float32Array(VIEW * VIEW);
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    const fx = camX + vx + 0.5, fy = camY + vy + 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const d = darkAt(sight, x0, y0) * (1 - tx) * (1 - ty)
      + darkAt(sight, x0 + 1, y0) * tx * (1 - ty)
      + darkAt(sight, x0, y0 + 1) * (1 - tx) * ty
      + darkAt(sight, x0 + 1, y0 + 1) * tx * ty;
    const m = mask[vy * VIEW + vx];
    out[vy * VIEW + vx] = m + (1 - m) * d;
  }
  return out;
}

const ease = (a, b, t) => a + (b - a) * (1 - Math.exp(-t / 85));

function run(name, soft) {
  let prev = null, maxJump = 0, big = 0, frames = 0;
  let x = 12;
  const push = cur => {
    if (prev) {
      let j = 0;
      for (let k = 0; k < VIEW * VIEW; k++) j = Math.max(j, Math.abs(cur[k] - prev[k]));
      maxJump = Math.max(maxJump, j);
      if (j > 0.5) big++;
    }
    prev = cur; frames++;
  };
  for (let s = 0; s < 12; s++) {
    for (let t = 0; t < 160; t += 16) {
      const fx = x + ease(0, 1, t);
      const sight = computeSight(grid, x + 1, DX, FOG_SIGHT, FOG_PEEK);
      const cam = centerCam(fx, DX);
      push(soft ? softFog(sight, cam.camX, cam.camY)
        : hardFog(sight, Math.round(cam.camX), Math.round(cam.camY)));
    }
    x++;
  }
  console.log(name.padEnd(20), '最大跳变 ' + maxJump.toFixed(3).padStart(5) +
    '   硬跳帧 ' + String(big).padStart(3) + ' / ' + frames);
}

console.log('sight 一律用权威格（不影响任何判定）\n');
run('现状：取整硬取样', false);
run('改：分数双线性取样', true);
