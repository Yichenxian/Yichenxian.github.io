/* 验证两种候选修法，指标 = 屏幕上同一格相邻两帧雾浓度的最大跳变。
   1) 现状：sight 用权威整数格，雾按 round(相机) 取整格索引
   2) 只把 sight 对齐到"显示的格"（round(缓动坐标)），雾仍取整格
   3) ② + 雾按分数相机做双线性采样（渐晕仍锚定屏幕） */
import { N, idx } from '../escape-map.js?v=20261210g';
import { VIEW, computeSight, buildVisionMask, centerCam, FOG_PEEK, FOG_SIGHT }
  from '../escape-fog.js?v=20261210g';

const DX = (N - 1) >> 1;
const grid = new Uint8Array(N * N).fill(1);
for (let x = 0; x < N; x++) { grid[idx(x, DX)] = 0; grid[idx(x, DX + 1)] = 0; }

const mask = buildVisionMask();

function hardFog(sight, camIX, camIY) {
  const out = new Float32Array(VIEW * VIEW);
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    const wx = camIX + vx, wy = camIY + vy;
    const inb = wx >= 0 && wx < N && wy >= 0 && wy < N;
    out[vy * VIEW + vx] = inb && sight.lit[wy * N + wx] ? mask[vy * VIEW + vx] : 1;
  }
  return out;
}
function smoothFog(sight, camX, camY) {
  const out = new Float32Array(VIEW * VIEW);
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    const fx = camX + vx + 0.5, fy = camY + vy + 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    let dark = 0, wsum = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const w = (i ? tx : 1 - tx) * (j ? ty : 1 - ty);
      if (w <= 0) continue;
      wsum += w;
      const wx = x0 + i, wy = y0 + j;
      const inb = wx >= 0 && wx < N && wy >= 0 && wy < N;
      if (!inb || !sight.lit[wy * N + wx]) dark += w;
    }
    const d = wsum ? dark / wsum : 1;
    const m = mask[vy * VIEW + vx];
    out[vy * VIEW + vx] = m + (1 - m) * d;
  }
  return out;
}

const ease = (a, b, t) => a + (b - a) * (1 - Math.exp(-t / 85));

function run(name, mode) {
  // 停在原地 500ms 再走 12 步，每步 160ms、每帧 16ms
  let prev = null;
  let maxJump = 0, bigFrames = 0, frames = 0;
  let x = 12;
  const push = cur => {
    if (prev) {
      let j = 0;
      for (let k = 0; k < VIEW * VIEW; k++) j = Math.max(j, Math.abs(cur[k] - prev[k]));
      maxJump = Math.max(maxJump, j);
      if (j > 0.5) bigFrames++;
    }
    prev = cur; frames++;
  };
  // 静止帧
  const s0 = computeSight(grid, x, DX, FOG_SIGHT, FOG_PEEK);
  for (let t = 0; t < 8; t++) {
    const cam = centerCam(x, DX);
    push(mode === 'cur' || mode === 'sight'
      ? hardFog(s0, Math.round(cam.camX), Math.round(cam.camY))
      : smoothFog(s0, cam.camX, cam.camY));
  }
  for (let s = 0; s < 12; s++) {
    const nextX = x + 1;
    for (let t = 0; t < 160; t += 16) {
      const fx = x + ease(0, 1, t);
      const cam = centerCam(fx, DX);
      const dispX = Math.round(fx);
      const sight = mode === 'cur'
        ? computeSight(grid, nextX, DX, FOG_SIGHT, FOG_PEEK)      // 权威位置，步进瞬间就变
        : computeSight(grid, dispX, DX, FOG_SIGHT, FOG_PEEK);     // 对齐到显示位置
      push(mode === 'smooth' ? smoothFog(sight, cam.camX, cam.camY)
        : hardFog(sight, Math.round(cam.camX), Math.round(cam.camY)));
    }
    x = nextX;
  }
  console.log(name.padEnd(22), '单帧最大跳变 ' + maxJump.toFixed(3).padStart(5) +
    '   跳变>0.5 的帧 ' + String(bigFrames).padStart(2) + ' / ' + frames);
}

console.log('12 步 × 160ms（每帧 16ms），屏幕 81 格逐帧比较\n');
run('① 现状（权威格+取整雾）', 'cur');
run('② 只对齐显示位置', 'sight');
run('③ 对齐 + 分数采样', 'smooth');
