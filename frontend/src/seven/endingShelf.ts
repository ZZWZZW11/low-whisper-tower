// One key per reel so different tabs can add to the collection without overwriting each other.
const prefix = 'whisperclock.seven.ending.v1.';
const thisPage = new Set<string>();

export function collectEnding(id: string) {
  if (!/^E0[1-9]$/.test(id)) return;
  thisPage.add(id);
  try { localStorage.setItem(prefix + id, '1'); } catch { /* Storage may be disabled. */ }
}

export function hasEnding(id: string) {
  try { return localStorage.getItem(prefix + id) === '1' || thisPage.has(id); }
  catch { return thisPage.has(id); }
}
