// 校验层：模型输出进规则层之前必须过这里。非法一律返回 null，由调用方用保底。
// 校验项（规则书 15 块、AGENTS.md）：JSON 合法、选中的候选存在、目标合法、引用的编号该角色确实知道、台词长度。
import type { ModelOutput, ModelRequest } from "./types.ts";

export interface GuardResult {
  ok: boolean;
  output: ModelOutput | null;
  reason: string;
}

function splitSentences(s: string): string[] {
  return s.split(/(?<=[。！？!?.])/u).map((x) => x.trim()).filter(Boolean);
}

export function parseModelText(text: string): unknown {
  const t = text.trim();
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  try {
    return JSON.parse(t.slice(start, end + 1));
  } catch {
    return null;
  }
}

export function guard(req: ModelRequest, raw: unknown, knownRefs: ReadonlySet<string>): GuardResult {
  if (raw === null || typeof raw !== "object") return { ok: false, output: null, reason: "不是 JSON 对象" };
  const o = raw as Record<string, unknown>;
  const out: ModelOutput = {};
  if (req.task === "decide") {
    const intent = o["intent"];
    if (typeof intent !== "string") return { ok: false, output: null, reason: "缺少 intent" };
    const cand = req.candidates.find((c) => c.id === intent);
    if (!cand) return { ok: false, output: null, reason: `intent 不在候选里: ${intent}` };
    out.intent = intent;
    const target = o["target"];
    if (target !== undefined) {
      if (typeof target !== "string" || (cand.target !== undefined && target !== cand.target)) {
        return { ok: false, output: null, reason: `target 非法: ${String(target)}` };
      }
      out.target = target;
    }
  }
  const cite = o["cite"];
  if (cite !== undefined) {
    if (!Array.isArray(cite) || cite.some((c) => typeof c !== "string" || !knownRefs.has(c))) {
      return { ok: false, output: null, reason: "cite 引用了该角色不知道的编号" };
    }
    out.cite = cite as string[];
  }
  const say = o["say"];
  if (say !== undefined) {
    if (typeof say !== "string") return { ok: false, output: null, reason: "say 不是字符串" };
    const sents = splitSentences(say);
    const { maxSentences, maxCharsPerSentence, bubbleMin, bubbleMax } = req.limits;
    if (req.task === "bubble") {
      const len = [...say].length;
      if (len < bubbleMin || len > bubbleMax) return { ok: false, output: null, reason: `心声长度 ${len} 不在 ${bubbleMin}–${bubbleMax}` };
    } else {
      if (sents.length > maxSentences) return { ok: false, output: null, reason: "台词超过句数上限" };
      if (sents.some((s) => [...s].length > maxCharsPerSentence)) return { ok: false, output: null, reason: "单句超过字数上限" };
    }
    const rp = req.task === "speak" ? req.reply : undefined;
    if (rp) {
      // 说一半的话（以省略号收尾）、漏掉必须说出的内容、泄露不该说的内容，都不采纳，由调用方用保底的完整台词
      if (/(…|\.{3}|——)\s*$/.test(say.trim())) return { ok: false, output: null, reason: "台词没说完（以省略号收尾）" };
      if (rp.mustInclude.length > 0 && !rp.mustInclude.some((k) => say.includes(k))) return { ok: false, output: null, reason: "台词漏掉了必须说出的内容" };
      if (rp.forbid.some((k) => say.includes(k))) return { ok: false, output: null, reason: "台词泄露了不该说的内容" };
    }
    out.say = say;
  } else if (req.task === "speak" || req.task === "bubble") {
    return { ok: false, output: null, reason: "缺少 say" };
  }
  const att = o["attention"];
  if (typeof att === "string") out.attention = att;
  return { ok: true, output: out, reason: "ok" };
}
