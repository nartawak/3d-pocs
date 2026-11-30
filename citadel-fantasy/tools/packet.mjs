// Builds the image packet for the visual critic from a verify capture directory.
// Usage: node tools/packet.mjs out/verify1 /path/to/packet
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const [src, dst] = process.argv.slice(2).map((p) => path.resolve(p));
fs.mkdirSync(dst, { recursive: true });
const ff = (...a) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]);
ff('-i', path.resolve(src, '../../reference.png'), '-vf', 'scale=-1:1500', '-q:v', '3', path.join(dst, 'reference.jpg'));
for (let i = 1; i <= 6; i++) {
  const f = path.join(src, `pose${i}.png`);
  ff('-i', f, '-q:v', '2', path.join(dst, `pose${i}.jpg`));
  ff('-i', f, '-vf', 'crop=iw/2:ih/2:iw/4:ih/4', path.join(dst, `pose${i}_crop.png`));
}
for (const f of fs.readdirSync(src)) {
  if (/^still\d+\.png$/.test(f)) ff('-i', path.join(src, f), '-q:v', '2', path.join(dst, f.replace('.png', '.jpg')));
  if (/^stability\d+\.png$/.test(f)) fs.copyFileSync(path.join(src, f), path.join(dst, f));
}
console.log(fs.readdirSync(dst).join(' '));
