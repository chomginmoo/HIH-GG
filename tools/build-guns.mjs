// tools/guns.json 의 총을 모두 GLB 로 변환
// 사용: node tools/build-guns.mjs <Ultimate Gun Pack 의 OBJ 폴더>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const src = process.argv[2];
if (!src) { console.error('사용: node tools/build-guns.mjs <OBJ 폴더>'); process.exit(1); }
const here = path.dirname(new URL(import.meta.url).pathname);
const cfg = JSON.parse(fs.readFileSync(path.join(here, 'guns.json'), 'utf8'));
for (const [name, g] of Object.entries(cfg.guns)) {
  const obj = path.join(src, (g.src || name) + '.obj');
  const out = path.join(here, '..', 'assets', 'guns', name + '.glb');
  execFileSync('node', [path.join(here, 'obj2glb.mjs'), obj, out, String(g.scale || cfg.scale), String(g.grip)], { stdio: 'inherit' });
}
