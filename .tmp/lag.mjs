// 淡出变慢会不会让雾的"洞"拖在玩家身后？测玩家停下后洞追上来的时间
function chase(tau, from, to) {
  let a = from, t = 0;
  while (Math.abs(to - a) > 0.01 && t < 3000) {
    const k = 1 - Math.exp(-3 * 16 / tau);
    a += (to - a) * k; t += 16;
  }
  return t;
}
for (const tau of [100, 160, 200]) console.log('tau=' + tau + ' 静止后雾完全补上需要 ' + chase(tau, 1, 0) + 'ms');
