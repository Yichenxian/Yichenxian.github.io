import { N, idx, generateMap, setMapSize, bfsDistances } from '../escape-map.js?v=20261210i';
import { VIEW, computeSight, softSight, centerCam, fogTargets, approachFog,
         buildVisionMask, FOG_SIGHT, FOG_PEEK } from '../escape-fog.js?v=20261210i';

const mask = buildVisionMask();
setMapSize(51);
const g = generateMap(13);
const grid = g.grid, sp = g.spawns[0];
const dist = bfsDistances(grid, g.exitI);
let path = [idx(sp.x, sp.y)], seen = new Set(path);
for (let i = 0; i < 30; i++) {
  const c = path[path.length - 1];
  const nb = [c - 1, c + 1, c - N, c + N]
    .filter(j => j >= 0 && j < grid.length && grid[j] === 0 && dist[j] >= 0 && !seen.has(j));
  if (!nb.length) break;
  nb.sort((a, b) => dist[a] - dist[b]);
  path.push(nb[0]); seen.add(nb[0]);
}
const route = path.map(i => ({ x: i % N, y: (i / N) | 0 }));

// 指标：逐帧把 alpha 记下来，然后对每个屏幕格统计「反向翻转」（先降后升或先升后降 = 抖）
function run(useSoft) {
  const FRAME = 16, STEP = 160;
  let seg = 1, dispX = route[0].x, dispY = route[0].y, hold = 0;
  const alpha = new Float32Array(VIEW * VIEW).fill(1);
  const hist = [];
  for (let t = 0; t < 5000; t += FRAME) {
    if (hold <= 0 && seg < route.length - 1) { seg++; hold = STEP; }
    hold -= FRAME;
    const k = 1 - Math.exp(-FRAME / 85);
    dispX += (route[seg].x - dispX) * k;
    dispY += (route[seg].y - dispY) * k;
    const cam = centerCam(dispX, dispY);
    const sight = computeSight(grid, route[seg].x, route[seg].y, FOG_SIGHT, FOG_PEEK);
    const src = useSoft ? softSight(grid, dispX, dispY, FOG_SIGHT, FOG_PEEK) : sight;
    const tgt = fogTargets(mask, src, cam.camX, cam.camY);
    approachFog(alpha, tgt, 100);
    hist.push(Float32Array.from(alpha));
  }
  // 对每个格：统计方向变化次数（sign flip of derivative），幅度 > 0.02 才算
  let flips = 0, bigFlips = 0, worst = 0;
  for (let k = 0; k < VIEW * VIEW; k++) {
    let prevSign = 0;
    for (let f = 1; f < hist.length; f++) {
      const d = hist[f][k] - hist[f - 1][k];
      if (Math.abs(d) < 0.004) continue;
      const s = Math.sign(d);
      if (prevSign !== 0 && s !== prevSign) {
        flips++;
        if (Math.abs(d) > 0.02) bigFlips++;
        worst = Math.max(worst, Math.abs(d));
      }
      prevSign = s;
    }
  }
  return { flips, bigFlips, worst: +worst.toFixed(3) };
}

const a = run(false), b = run(true);
console.log('沿 ' + (route.length - 1) + ' 格路径行走，逐格统计「浓度反向翻转」次数（抖动计数）\n');
console.log('修复前（整数格视野）  反向 ' + a.flips + ' 次，其中幅度>0.02 的 ' + a.bigFlips + ' 次，最大单帧逆转 ' + a.worst);
console.log('修复后（软视野）      反向 ' + b.flips + ' 次，其中幅度>0.02 的 ' + b.bigFlips + ' 次，最大单帧逆转 ' + b.worst);
