import { N, idx, xOf, yOf, generateMap, setMapSize, bfsDistances, bfsStep } from '../escape-map.js?v=20261210i';
import { VIEW, computeSight, softSight, centerCam, fogTargets, approachFog,
         buildVisionMask, FOG_SIGHT, FOG_PEEK } from '../escape-fog.js?v=20261210i';

const mask = buildVisionMask();
setMapSize(51);
const g = generateMap(13);
const grid = g.grid;
// 沿 BFS 路径走：玩家实际就是这样一段一段走路的
const sp = g.spawns[0];
const dist = bfsDistances(grid, g.exitI);
let path = [idx(sp.x, sp.y)];
const seen = new Set(path);
for (let i = 0; i < 20; i++) {
  const nb = [path[path.length - 1] - 1, path[path.length - 1] + 1,
              path[path.length - 1] - N, path[path.length - 1] + N]
    .filter(i2 => i2 >= 0 && i2 < grid.length && grid[i2] === 0 && dist[i2] >= 0 && !seen.has(i2));
  if (!nb.length) break;
  nb.sort((a, b) => dist[a] - dist[b]);
  path.push(nb[0]); seen.add(nb[0]);
}
const route = path.map(i => ({ x: xOf(i), y: yOf(i) }));
console.log('路径 ' + route.length + ' 格：' + route.slice(0, 5).map(p => p.x + ',' + p.y).join(' → '));

function run(label, useSoft) {
  const FRAME = 16, STEP = 160;
  let seg = 1;
  let dispX = route[0].x, dispY = route[0].y;
  let hold = 0;
  const alpha = new Float32Array(VIEW * VIEW).fill(1);
  const dark = [];
  let prevT = null, maxJump = 0, hardFlips = 0, rev = 0, maxRev = 0;
  for (let t = 0; t < 3600; t += FRAME) {
    const cur = route[Math.min(seg, route.length - 1)];
    if (hold <= 0 && seg < route.length - 1) { seg++; hold = STEP; }
    hold -= FRAME;
    const k = 1 - Math.exp(-FRAME / 85);
    dispX += (route[seg].x - dispX) * k;
    dispY += (route[seg].y - dispY) * k;
    const cam = centerCam(dispX, dispY);
    const sight = computeSight(grid, route[seg].x, route[seg].y, FOG_SIGHT, FOG_PEEK);
    const src = useSoft ? softSight(grid, dispX, dispY, FOG_SIGHT, FOG_PEEK) : sight;
    const tgt = fogTargets(mask, src, cam.camX, cam.camY);
    if (prevT) {
      let mx = 0;
      for (let i = 0; i < tgt.length; i++) {
        const d = Math.abs(tgt[i] - prevT[i]);
        if (d > 0.5) hardFlips++;
        mx = Math.max(mx, d);
      }
      maxJump = Math.max(maxJump, mx);
    }
    prevT = Float32Array.from(tgt);
    approachFog(alpha, tgt, 100);
    let s = 0; for (let i = 0; i < alpha.length; i++) s += alpha[i];
    const d = s / alpha.length;
    if (dark.length) { const dd = d - dark[dark.length - 1]; if (dd > 0.004) { rev++; maxRev = Math.max(maxRev, dd); } }
    dark.push(d);
  }
  console.log(label.padEnd(26) + '目标最大跳变 ' + maxJump.toFixed(3) +
    ' | 硬翻转格次 ' + String(hardFlips).padStart(4) +
    ' | 黑度反向帧 ' + String(rev).padStart(3) +
    ' | 单帧最大回升 ' + maxRev.toFixed(4));
}

console.log('沿路径走 ' + (route.length - 1) + ' 格\n');
run('修复前（整数格视野）', false);
run('修复后（软视野）', true);
