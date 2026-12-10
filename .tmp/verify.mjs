/* 用真实模块的 fogTargets 验证「四舍五入取样」是不是闪烁来源 */
import { N, idx } from '../escape-map.js?v=20261210g';
import { VIEW, computeSight, buildVisionMask, centerCam, fogTargets, FOG_PEEK, FOG_SIGHT }
  from '../escape-fog.js?v=20261210g';

const DX = (N - 1) >> 1;
const grid = new Uint8Array(N * N).fill(1);
for (let x = 0; x < N; x++) { grid[idx(x, DX)] = 0; grid[idx(x, DX + 1)] = 0; }
const mask = buildVisionMask();
const ease = (a, b, t) => a + (b - a) * (1 - Math.exp(-t / 85));

let x = 12, prev = null, maxJump = 0, frames = 0, big = 0;
for (let s = 0; s < 10; s++) {
  for (let t = 0; t < 160; t += 16) {
    const fx = x + ease(0, 1, t);
    const sight = computeSight(grid, x + 1, DX, FOG_SIGHT, FOG_PEEK);
    const cam = centerCam(fx, DX);
    // 完全按 escape-render.js:565 现在的写法：Math.round 后传入
    const cur = fogTargets(mask, sight, Math.round(cam.camX), Math.round(cam.camY));
    if (prev) {
      let j = 0;
      for (let k = 0; k < VIEW * VIEW; k++) j = Math.max(j, Math.abs(cur[k] - prev[k]));
      maxJump = Math.max(maxJump, j);
      if (j > 0.5) big++;
    }
    prev = cur; frames++;
  }
  x++;
}
console.log('现状（round 后传入 fogTargets）：单帧最大跳变 ' + maxJump.toFixed(3) +
  '，硬跳帧 ' + big + ' / ' + frames);
