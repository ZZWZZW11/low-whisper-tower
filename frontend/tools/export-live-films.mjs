// Convert only takes accompanied by a live server result. Keep gameplay and endings at 1×.
import { spawn } from 'node:child_process';
import { mkdir, readFile, readdir, rename, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { watch } from 'node:fs';
import { once } from 'node:events';

const source = resolve('test-results/live-nine-films');
const output = resolve('test-results/live-chapters');
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
await mkdir(output, { recursive: true });

async function run(args) {
  const child = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args], { stdio: 'inherit' });
  const [code] = await once(child, 'exit');
  if (code !== 0) throw Error(`FFmpeg exited with ${code}`);
}

const exporting = new Set();
async function exportTake(name) {
  if (!/^E0[1-9](-\d+)?\.json$/.test(name) || exporting.has(name)) return;
  exporting.add(name);
  try {
    const take = name.slice(0, -5);
    const { result } = JSON.parse(await readFile(join(source, name), 'utf8'));
    if (!result?.reason || result.ending !== take.slice(0, 3)) throw Error(`Invalid result: ${name}`);
    const mp4 = join(output, take + '.mp4');
    if (await stat(mp4).then(s => s.size > 0, () => false)) return;
    const temp = join(output, take + '.encoding.mp4');
    await run(['-y', '-i', join(source, take + '.webm'), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-threads', '2',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-metadata', `title=${result.ending} · ${result.endingName}`, temp]);
    await run(['-xerror', '-i', temp, '-f', 'null', '-']);
    await rename(temp, mp4);
    console.log(`Verified ${mp4} (${result.reason})`);
  } finally {
    exporting.delete(name);
  }
}

// Watch the rename/change events rather than repeatedly reading a recording still in progress.
if (process.argv.includes('--watch')) {
  const pending = new Map();
  watch(source, (_event, name) => {
    if (!name?.endsWith('.json')) return;
    clearTimeout(pending.get(name));
    pending.set(name, setTimeout(() => {
      pending.delete(name);
      exportTake(name).catch(e => console.error(e.message));
    }, 400));
  });
}
for (const name of await readdir(source)) await exportTake(name);
