// A sheet of rider poses, close up. node tools/play/poses.cjs OUTDIR "name|skier|{lean:.5}|camAngle;..."   (looktest.html, WebGL 2)
const { chromium } = require('playwright');
(async () => {
  const [out, list, size = '420x420'] = process.argv.slice(2), [width, height] = size.split('x').map(Number);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width, height } })).newPage(), logs = [];
  p.on('pageerror', (e) => logs.push(String(e.stack).slice(0, 300)));
  await p.goto(`http://localhost:${process.env.PORT || 5173}/looktest.html?webgl&hide=trees,outer,ocean,cat&preset=medium`);
  await p.waitForFunction('window.ready || window.failed', null, { timeout: 60000 });
  const bad = await p.evaluate('window.failed'); if (bad) throw new Error(bad);
  for (const part of list.split(';')) {
    const [name, who, pose, angle = '35', up = '1.1', dist = '3.6', tilt = ''] = part.split('|').map((s) => s.trim());
    await p.evaluate(([who, pose, angle, up, dist, tilt]) => {
      const { stand, camera, THREE } = riders, r = riders[who]; for (const k of ['skier', 'boarder', 'walker']) riders[k].root.visible = k === who;
      r.root.rotation.set(0, 0, 0); r.pose({ ...stand(), ...new Function('return ' + pose)() }); if (tilt) r.root.rotateZ(Number(tilt));
      const a = (angle / 180) * Math.PI, t = r.root.position; camera.position.set(t.x + Math.sin(a) * dist, t.y + Number(up), t.z + Math.cos(a) * dist); camera.lookAt(t.x, t.y + 0.75, t.z); camera.fov = 36; camera.near = 0.05;
    }, [who, pose, angle, up, dist, tilt]);
    await p.evaluate(() => shot(11, 'keep')); await p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 88 });
  }
  console.log(logs.join('\n') || 'clean'); await b.close();
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 500)); process.exit(1); });
