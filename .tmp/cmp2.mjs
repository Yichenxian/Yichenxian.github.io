import { N, idx, generateMap, setMapSize, bfsDistances } from '../escape-map.js?v=20261210i';
import { VIEW, computeSight, softSight, centerCam, fogTargets, approachFog,
         buildVisionMask, FOG_SIGHT, FOG_PEEK } from '../escape-fog.js?v=20261210i';

const mask = buildVisionMask();
setMapSize(51);
const g = generateMap(13);
const grid = g.grid, sp = g.spawns[0];
const dist = bfsDistances(grid, g.exitI);
let path = [idx(sp.x, sp.y)];
const seen = new Set(path);
for (let i = 0; i < 24; i++) {
  const c = path[path.length - 1];
  const nb = [c - 1, c + 1, c - N, c + N]
    .filter(j => j >= 0 && j < grid.length && grid[j] === 0 && dist[j] >= 0 && !seen.has(j));
  if (!nb.length) break;
  nb.sort((a, b) => dist[a] - dist[b]);
  path.push(nb[0]); seen.add(nb[0]);
}
const route = path.map(i => ({ x: i % N, y: (i / N) | 0 }));

function run(label, useSoft, fadeMs) {
  const FRAME = 16, STEP = 160;
  let seg = 1, dispX = route[0].x, dispY = route[0].y, hold = 0;
  const alpha = new Float32Array(VIEW * VIEW).fill(1);
  const dark = [];
  let perCellMax = 0, perCellSum = 0, perCellN = 0, rev = 0, maxRev = 0;
  let prevA = null;
  for (let t = 0; t < 4200; t += FRAME) {
    if (hold <= 0 && seg < route.length - 1) { seg++; hold = STEP; }
    hold -= FRAME;
    const k = 1 - Math.exp(-FRAME / 85);
    dispX += (route[seg].x - dispX) * k;
    dispY += (route[seg].y - dispY) * k;
    const cam = centerCam(dispX, dispY);
    const sight = computeSight(grid, route[seg].x, route[seg].y, FOG_SIGHT, FOG_PEEK);
    const src = useSoft ? softSight(grid, dispX, dispY, FOG_SIGHT, FOG_PEEK) : sight;
    const tgt = fogTargets(mask, src, cam.camX, cam.camY);
    approachFog(alpha, tgt, Math.min(fadeMs, FRAME));
    if (prevA) {
      let mx = 0, sum = 0, n = 0;
      for (let i = 0; i < alpha.length; i++) {
        const d = Math.abs(alpha[i] - prevA[i]);
        mx = Math.max(mx, d); sum += d; n++;
      }
      perCellMax = Math.max(perCellMax, mx);
      perCellSum += sum; perCellN += n;
    }
    prevA = Float32Array.from(alpha);
    let s = 0; for (let i = 0; i < alpha.length; i++) s += alpha[i];
    const d = s / alpha.length;
    if (dark.length) { const dd = d - dark[dark.length - 1]; if (dd > 0.002) { rev++; maxRev = Math.max(maxRev, dd); } }
    dark.push(d);
  }
  console.log(label.padEnd(34) +
    '单格单帧最大 α 变化 ' + perCellMax.toFixed(3) +
    ' | 平均 ' + (perCellSum / perCellN).toFixed(4) +
    ' | 整屏黑度回升帧 ' + String(rev).padStart(3) + ' 幅度 ' + maxRev.toFixed(4));
}

console.log('沿 24 格路径行走（每格 160ms / 每帧 16ms）\n');
run('修复前（整数格视野, fade 100）', false, 100);
run('修复后（软视野, fade 100）', true, 100);
run('修复后（软视野, fade 160）', true, 160);
run('修复后（软视野, fade 220）', true, 220);
