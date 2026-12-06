// 可复现随机数。同一个种子，同一局的所有随机结果都相同。
// mulberry32：小而快，足够游戏用，不用于任何安全用途。

export class Rng {
  private s: number;
  readonly seed: number;
  /** 已取用的随机数个数，写进回放，用来核对复现。 */
  draws = 0;

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.s = this.seed;
  }

  next(): number {
    this.draws++;
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** 以概率 p 返回 true。p 夹在 0 到 1。 */
  chance(p: number): boolean {
    if (p <= 0) return false;
    if (p >= 1) return true;
    return this.next() < p;
  }

  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  pick<T>(arr: readonly T[]): T {
    if (arr.length === 0) throw new Error("pick: 空数组");
    return arr[Math.floor(this.next() * arr.length)] as T;
  }

  /** 保存与恢复，用于快照。 */
  state(): { seed: number; s: number; draws: number } {
    return { seed: this.seed, s: this.s, draws: this.draws };
  }
  restore(st: { s: number; draws: number }): void {
    this.s = st.s >>> 0;
    this.draws = st.draws;
  }
}

/** 规则书要求：计算结果向零取整。 */
export function trunc(n: number): number {
  return Math.trunc(n);
}

export function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n;
}
