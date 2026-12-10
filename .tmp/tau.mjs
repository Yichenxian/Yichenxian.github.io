import { N, idx, generateMap, setMapSize, bfsDistances } from '../escape-map.js?v=20261210i';
import { VIEW, computeSight, softSight, centerCam, fogTargets,
         buildVisionMask, FOG_SIGHT, FOG_PEEK } from '../escape-fog.js?v=20261210i';

const mask = buildVisionMask();
setMapSize(51);
const g = generateMap(13);
const grid = g.grid, dist = bfsDistances(grid, g.exitI);
let path = [idx(g.spawns[0].x, g.spawns[0].y)], seen = new Set(path);
for (let i = 0; i < 30; i++) {
  const c = path[path.length - 1];
  const nb = [c-1, c+1, c-N, c+N].filter(j => j>=0 && j<grid.length && grid[j]===0 && dist[j]>=0 && !seen.has(j));
  if (!nb.length) break;
  nb.sort((a,b)=>dist[a]-dist[b]);
  path.push(nb[0]); seen.add(nb[0]);
}
const route = path.map(i => ({x: i%N, y: (i/N)|0}));

function approach(alpha, tgt, dt, tau) {
  const k = 1 - Math.exp(-3*dt/tau);
  let mx = 0;
  for (let i = 0; i < alpha.length; i++) {
    const d = tgt[i] - alpha[i];
    alpha[i] += d*k;
    if (Math.abs(d*k) > mx) mx = Math.abs(d*k);
  }
  return mx;
}

function run(useSoft, tau) {
  const FRAME=16, STEP=160;
  let seg=1, dispX=route[0].x, dispY=route[0].y, hold=0;
  const alpha = new Float32Array(VIEW*VIEW).fill(1);
  let worst = 0; const means = [];
  for (let t=0;t<4500;t+=FRAME) {
    if (hold<=0 && seg<route.length-1) { seg++; hold=STEP; }
    hold -= FRAME;
    const k = 1 - Math.exp(-FRAME/85);
    dispX += (route[seg].x - dispX)*k; dispY += (route[seg].y - dispY)*k;
    const cam = centerCam(dispX, dispY);
    const sight = computeSight(grid, route[seg].x, route[seg].y, FOG_SIGHT, FOG_PEEK);
    const src = useSoft ? softSight(grid, dispX, dispY, FOG_SIGHT, FOG_PEEK) : sight;
    const tgt = fogTargets(mask, src, cam.camX, cam.camY);
    const mx = approach(alpha, tgt, FRAME, tau);
    // 前 20 帧是开局从全黑收敛的启动过程，不属于"走动闪烁"
    if (t > 320) { if (mx > worst) worst = mx; }
    let s=0; for (let i=0;i<alpha.length;i++) s+=alpha[i];
    if (t > 320) means.push(s/alpha.length);
  }
  let rev=0, maxRev=0;
  for (let i=2;i<means.length;i++) {
    const d1=means[i]-means[i-1], d0=means[i-1]-means[i-2];
    if (Math.abs(d1)>0.0005 && Math.sign(d1)!==Math.sign(d0) && Math.sign(d0)!==0) { rev++; maxRev=Math.max(maxRev,Math.abs(d1)); }
  }
  return { worst:+worst.toFixed(3), rev, maxRev:+maxRev.toFixed(4) };
}

console.log('tau=淡出时长(ms)；单格单帧最大 α 变化 / 整屏黑度反向次数 / 最大反向幅度\n');
for (const tau of [100, 160]) {
  const o = run(false, tau), s = run(true, tau);
  console.log('tau='+String(tau).padStart(3)+'  旧: max '+String(o.worst).padEnd(5)+' 反向 '+String(o.rev).padStart(3)+' ('+o.maxRev+')   新: max '+String(s.worst).padEnd(5)+' 反向 '+String(s.rev).padStart(3)+' ('+s.maxRev+')');
}
