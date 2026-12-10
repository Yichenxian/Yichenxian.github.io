/* 忠实模拟 renderFrame 每帧的雾目标，量化"移动时闪烁" */
import { N, idx } from '../escape-map.js?v=20261210g';
import { VIEW, computeSight, buildVisionMask, centerCam, FOG_PEEK, FOG_SIGHT }
  from '../escape-fog.js?v=20261210g';

const DX = (N - 1) >> 1;
// 造一个真实一点的走廊：中间一条东西向走廊，上下是墙
const grid = new Uint8Array(N * N).fill(1);
for (let x = 0; x < N; x++) { grid[idx(x, DX)] = 0; grid[idx(x, DX + 1)] = 0; }

const mask = buildVisionMask();

function targetCurrent(sight, camIX, camIY) {
  const out = new Float32Array(VIEW * VIEW);
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    const wx = camIX + vx, wy = camIY + vy;
    const inb = wx >= 0 && wx < N && wy >= 0 && wy < N;
    out[vy * VIEW + vx] = inb && sight.lit[wy * N + wx] ? mask[vy * VIEW + vx] : 1;
  }
  return out;
}
function targetBilinear(sight, camX, camY) {
  const out = new Float32Array(VIEW * VIEW);
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    const fx = camX + vx + 0.5, fy = camY + vy + 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    let dark = 0, wsum = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const wx = x0 + i, wy = y0 + j;
      const w = (i ? tx : 1 - tx) * (j ? ty : 1 - ty);
      if (w <= 0) continue;
      const inb = wx >= 0 && wx < N && wy >= 0 && wy < N;
      dark += w * (inb && sight.lit[wy * N + wx] ? 0 : 1);
      wsum += w;
    }
    const d = wsum > 0 ? dark / wsum : 1;
    out[vy * VIEW + vx] = Math.max(mask[vy * VIEW + vx], d);
  }
  return out;
}

const ease = (a, b, t) => a + (b - a) * (1 - Math.exp(-t / 85));
const START = 10, STEPS = 8;

function run(name, mode) {
  let prev = null;
  let worstJump = 0, worstFrame = -1;
  const bigFrames = [];
  let frame = 0;
  let x = START;
  for (let s = 0; s < STEPS; s++) {
    // 每 160ms 走一格；格子变化瞬间 sight 就切到新格
    for (let t = 0; t < 160; t += 16) {
      const fx = x + ease(0, 1, t);      // 显示坐标
      const sight = computeSight(grid, x + 1, DX, FOG_SIGHT, FOG_PEEK); // 逻辑位置已是新格
      const cam = centerCam(fx, DX);
      const cur = mode === 'cur'
        ? targetCurrent(sight, Math.round(cam.camX), Math.round(cam.camY))
        : targetBilinear(sight, cam.camX, cam.camY);
      if (prev) {
        let jump = 0, nbig = 0;
        for (let k = 0; k < VIEW * VIEW; k++) {
          const d = Math.abs(cur[k] - prev[k]);
          if (d > 0.5) nbig++;
          if (d > jump) jump = d;
        }
        if (jump > 0.5) bigFrames.push({ frame, jump: +jump.toFixed(2), cells: nbig });
        if (jump > worstJump) { worstJump = jump; worstFrame = frame; }
      }
      prev = cur; frame++;
    }
    x++;
  }
  console.log('\n== ' + name + ' ==');
  console.log(' 单帧最大跳变 ' + worstJump.toFixed(3) + '（帧 ' + worstFrame + '）');
  console.log(' 出现 >0.5 硬跳变的帧数 / 总帧数：' + bigFrames.length + ' / ' + frame);
  console.log(' 前 8 个硬跳变帧：' + JSON.stringify(bigFrames.slice(0, 8)));
}

run('当前实现（圆整锚点）', 'cur');
run('连续相机 + 双线性采样 lit', 'bil');
