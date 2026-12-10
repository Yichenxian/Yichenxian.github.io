/* 决定性证据：屏幕空间里「可见区质心」在一步之内怎么动。
   玩家精灵恒定居中（相机跟着缓动坐标），所以质心应当不动。
   如果质心每步先跳一格再滑回来，肉眼看到的就是视野圈在抖 = 闪烁。 */
import { N, idx, xOf, yOf } from '../escape-map.js?v=20261210g';
import { VIEW, computeSight, centerCam, FOG_PEEK, FOG_SIGHT }
  from '../escape-fog.js?v=20261210g';

const DX = (N - 1) >> 1;
const grid = new Uint8Array(N * N).fill(1);
for (let x = 0; x < N; x++) grid[idx(x, DX)] = 0;   // 一条长走廊，边界最规整、最容易看清
const ease = (a, b, t) => a + (b - a) * (1 - Math.exp(-t / 85));

function centroid(sight, camX, camY) {
  let sx = 0, sy = 0, n = 0;
  for (let vy = 0; vy < VIEW; vy++) for (let vx = 0; vx < VIEW; vx++) {
    const wx = Math.round(camX) + vx, wy = Math.round(camY) + vy;
    if (wx < 0 || wx >= N || wy < 0 || wy >= N) continue;
    if (!sight.lit[wy * N + wx]) continue;
    // 世界格在屏幕上的真实位置（含亚格平移）
    sx += (wx - camX); sy += (wy - camY); n++;
  }
  return n ? { x: sx / n, y: sy / n, n } : null;
}

function walk(label, sightFromDisplay) {
  const out = [];
  let dispX = 20;
  for (let s = 0; s < 6; s++) {
    const tx = 21 + s;
    for (let t = 0; t < 160; t += 16) {
      dispX += (tx - dispX) * (1 - Math.exp(-16 / 85));
      const sx0 = sightFromDisplay ? Math.round(dispX) : tx;
      const sight = computeSight(grid, sx0, DX, FOG_SIGHT, FOG_PEEK);
      const cam = centerCam(dispX, DX);
      const c = centroid(sight, cam.camX, cam.camY);
      out.push({ t, cx: c.x, cy: c.y, n: c.n });
    }
  }
  const first = out[0], xs = out.map(o => o.cx);
  const min = Math.min(...xs), max = Math.max(...xs);
  // 相邻帧之间的最大位移
  let maxStep = 0;
  for (let i = 1; i < out.length; i++) maxStep = Math.max(maxStep, Math.abs(out[i].cx - out[i - 1].cx));
  console.log(label.padEnd(22) + '质心 x 范围 [' + min.toFixed(2) + ', ' + max.toFixed(2) + ']' +
    ' 跨度 ' + (max - min).toFixed(2) + ' 格，单帧最大位移 ' + maxStep.toFixed(2) + ' 格' +
    '，可见格数 ' + first.n + '→' + out[out.length - 1].n);
}

console.log('长走廊匀速东行 6 步。可见区质心的屏幕 x 应当恒定（玩家恒定居中）\n');
walk('现状（权威格算视野）', false);
walk('改（显示格算视野）', true);
