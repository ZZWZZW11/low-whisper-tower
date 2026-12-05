// Attach to this recorder's own progress log. A live model can change an NPC's
// location; in that case continue via the current tab's public controls.
import {readFile} from 'node:fs/promises';
import {watch} from 'node:fs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

const logFile = process.argv[2];
const recorderPid = Number(process.argv[3]);
const handled = new Set();
let active = false;
async function inspect() {
  if (active) return;
  active = true;
  try {
    const text = await readFile(logFile, 'utf8');
    const lastStep = [...text.matchAll(/^(E0[1-9]) \d+ (?:morning|afternoon|evening) \w+/gm)].at(-1);
    if (!lastStep) return;
    const tail = text.slice(lastStep.index);
    if (!tail.includes('自动操作暂停') || tail.includes('RECORDED') || handled.has(lastStep.index)) return;
    handled.add(lastStep.index);
    const child = spawn('powershell', ['-NoProfile','-ExecutionPolicy','Bypass','-File','tools/continue-demo.ps1',lastStep[1]],{stdio:'inherit'});
    const [code] = await once(child, 'exit');
    if (code !== 0) throw new Error(`Demo window recovery failed (${code})`);
    console.log('Resumed',lastStep[1]);
  } finally { active = false; }
}
function schedule() { inspect().catch(e=>console.error(e.message)); }
const watcher = watch(logFile, schedule);
const timer = setInterval(() => {
  try { process.kill(recorderPid,0); } catch { clearInterval(timer);watcher.close(); }
}, 30_000);
schedule();
