// Run from frontend after the export worker has decoded and atomically renamed a take.
// An upload must match a terminal receipt and a reel actually collected by the demo origin.
import { createHash } from 'node:crypto';
import { createReadStream, watch } from 'node:fs';
import { copyFile, readFile, readdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const repo = 'ZZWZZW11/low-whisper-tower';
const release = 'live-seven-day-demo';
const output = resolve('test-results/live-chapters');
const source = resolve('test-results/live-nine-films');
const published = new Set();
const origin = 'http://127.0.0.1:14891';
const args = process.argv.slice(2);

async function publish() {
  const storage = JSON.parse(await readFile(join(source, 'collection.json'), 'utf8'));
  const items = storage.origins.find(o => o.origin === origin)?.localStorage ?? [];
  const assets = JSON.parse((await run('gh', ['release', 'view', release, '--repo', repo, '--json', 'assets'])).stdout).assets;
  for (const asset of assets) if (asset.state === 'uploaded') published.add(asset.name);
  for (const receipt of await readdir(source)) {
    const match = /^(E0[1-9])(?:-\d+)?\.json$/.exec(receipt);
    if (!match) continue;
    const [, id] = match, name = `${id}.mp4`;
    if (published.has(name) || !items.some(i => i.name === 'whisperclock.seven.ending.v1.' + id && i.value === '1')) continue;
    const {result} = JSON.parse(await readFile(join(source,receipt),'utf8'));
    if (result?.ending !== id || !result.reason) throw Error('Invalid terminal receipt: ' + receipt);
    const video = join(output, receipt.replace(/\.json$/, '.mp4'));
    const details = await stat(video).catch(() => null);
    if (!details?.size) continue;
    const assetPath = join(output,name);
    if (assetPath !== video) await copyFile(video, assetPath);
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(assetPath)) hash.update(chunk);
    await run('gh',['release','upload',release,assetPath,'--repo',repo]);
    const remote = JSON.parse((await run('gh',['release','view',release,'--repo',repo,'--json','assets'])).stdout).assets.find(a=>a.name===name);
    if (remote?.digest !== `sha256:${hash.digest('hex')}`) throw Error('Upload checksum mismatch: '+name);
    published.add(name);
    console.log(id, result.reason, remote.url);
  }
}

let queue = Promise.resolve(), timer;
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(()=>{queue=queue.then(publish).catch(e=>console.error(e.message));},500);
}
if (args.includes('--watch')) {
  watch(output,(_,name)=>{if (/^E0[1-9](?:-\d+)?\.mp4$/.test(name)) schedule();});
  watch(source,(_,name)=>{if (name==='collection.json') schedule();});
}
await publish();
