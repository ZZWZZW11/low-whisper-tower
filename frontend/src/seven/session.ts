// The short-lived town pass is not the model key. Only persist it after explicit entry.
const passKey = 'whisperclock.seven.pass';
let pass = '';
try { pass = sessionStorage.getItem(passKey) ?? ''; } catch { /* memory-only session */ }
export function setPass(value: string) {
  pass = value;
  try {
    if (value) sessionStorage.setItem(passKey, value);
    else sessionStorage.removeItem(passKey);
  } catch { /* refresh will require another calibration */ }
}
export function passHeaders(): Record<string,string> {
  return pass ? { Authorization: `Bearer ${pass}` } : {};
}
