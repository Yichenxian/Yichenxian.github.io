/* 决定性指标：走 8 步过程中，记录每个屏幕格的「雾目标浓度」序列，
   数它在方向上反转了几次。真正的闪烁 = 同一格在一次步进内又变亮又变暗。 */
import { N, idx } from '../escape-map.js?v=20261210g';
import { VIEW, computeSight, buildVisionMask, centerCam, FOG_PEEK, FOG_SIGHT }
  from '../escape-fog.js?v=20261210g';

const DX = (N - 1) >> 1;
// 一条东西走廊，两侧是墙 —— 最典型、也最容易看到闪烁的场景
const grid = new Uint8Array(N * N).fill(1);
for (let x = 0; x < N; x++) { grid[idx(x, DX)] = 0; grid[idx(x, DX + 1)] = 0; }

const mask = buildVisionMask();

function targetCur(sight, camIX, camIY) {
  const out = new Float32Array(VIEW * VIEW);
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    const wx = camIX + vx, wy = camIY + vy;
    const inb = wx >= 0 && wx < N && wy >= 0 && wy < N;
    out[vy * VIEW + vx] = inb && sight.lit[wy * N + wx] ? mask[vy * VIEW + vx] : 1;
  }
  return out;
}
function targetSmooth(sight, camX, camY) {
  // 分数相机 + 双线性采样（"点在格内哪个位置"决定看到多少）
  const out = new Float32Array(VIEW * VIEW);
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    const fx = camX + vx + 0.5, fy = camY + vy + 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    let dark = 0, wsum = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const w = (i ? tx : 1 - tx) * (j ? ty : 1 - ty);
      if (w <= 0) continue;
      const wx = x0 + i, wy = y0 + j;
      const inb = wx >= 0 && wx < N && wy >= 0 && wy < N;
      dark += w * (inb && sight.lit[wy * N + wx] ? 0 : 1);
      wsum += w;
    }
    out[vy * VIEW + vx] = Math.max(mask[vy * VIEW + vx], wsum ? dark / wsum : 1);
  }
  return out;
}

const ease = (a, b, t) => a + (b - a) * (1 - Math.exp(-t / 85));

function run(name, mode) {
  const series = Array.from({ length: VIEW * VIEW }, () => []);
  let x = 12;
  for (let s = 0; s < 8; s++) {
    for (let t = 0; t < 160; t += 16) {
      const fx = x + ease(0, 1, t);
      const sight = computeSight(grid, x + 1, DX, FOG_SIGHT, FOG_PEEK);
      const cam = centerCam(fx, DX);
      const cur = mode === 'cur'
        ? targetCur(sight, Math.round(cam.camX), Math.round(cam.camY))
        : targetSmooth(sight, cam.camX, cam.camY);
      for (let k = 0; k < VIEW * VIEW; k++) series[k].push(cur[k]);
    }
    x++;
  }
  // 每格：按 8 步切成 8 段，每段内看是否「先变亮后变暗」或反之
  let oscCells = 0, worst = 0;
  for (let k = 0; k < VIEW * VIEW; k++) {
    const v = series[k];
    let rev = 0, prevDir = 0;
    for (let i = 1; i < v.length; i++) {
      const d = v[i] - v[i - 1];
      if (Math.abs(d) < 1e-3) continue;
      const dir = Math.sign(d);
      if (prevDir && dir !== prevDir) rev++;
      prevDir = dir;
    }
    if (rev > 0) { oscCells++; worst = Math.max(worst, rev); }
  }
  console.log(name.padEnd(10), '方向反转的格数 ' + String(oscCells).padStart(3) +
    ' / 81，单格最多反转 ' + worst + ' 次');
}

run('当前实现', 'cur');
run('平滑采样', 'smooth');
