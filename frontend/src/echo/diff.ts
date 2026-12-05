// Character-level LCS is deliberate: Chinese quotations have no required word boundaries.
export function changedSpans(a: string, b: string) {
  const A = Array.from(a),
    B = Array.from(b),
    w = B.length + 1,
    d = new Uint16Array((A.length + 1) * w);
  for (let i = A.length - 1; i >= 0; i--)
    for (let j = B.length - 1; j >= 0; j--)
      d[i * w + j] =
        A[i] === B[j]
          ? 1 + d[(i + 1) * w + j + 1]
          : Math.max(d[(i + 1) * w + j], d[i * w + j + 1]);
  const old = new Set<number>(),
    next = new Set<number>();
  let i = 0,
    j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) {
      old.add(i++);
      next.add(j++);
    } else if (d[(i + 1) * w + j] >= d[i * w + j + 1]) i++;
    else j++;
  }
  function group(chars: string[], same: Set<number>) {
    const out: { text: string; changed: boolean }[] = [];
    chars.forEach((char, k) => {
      const changed = !same.has(k);
      if (out.length && out.at(-1)!.changed === changed)
        out.at(-1)!.text += char;
      else out.push({ text: char, changed });
    });
    return out;
  }
  return [group(A, old), group(B, next)];
}
