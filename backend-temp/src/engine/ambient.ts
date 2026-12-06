// 每位 NPC 每时段最多六次自语；只向模型提供公开背景和角色风格。
import { runAgent } from "../../agent/index.ts";
import { makeRequest, knownRefs } from "./context.ts";
import { npcsHere } from "./scene.ts";
import type { Game } from "./game.ts";
import type { NpcId } from "../core/types.ts";
import { NPC_IDS } from "../core/types.ts";

export class Ambient {
  private counts = new Map<string, number>();
  private pending = new Set<string>();
  async next(g: Game, raw: string) {
    const id = raw as NpcId;
    if (!NPC_IDS.includes(id) || g.w.phase !== "act" || !npcsHere(g.ctx).includes(id)) return { ok: false, say: "" };
    const key = `${g.w.day}:${g.w.slot}:${id}`;
    if (this.pending.has(key) || (this.counts.get(key) ?? 0) >= 6 || g.rt.mode !== "real") return { ok: true, say: "" };
    this.pending.add(key);
    try {
      const c = g.ctx.cfg;
      const forbidden = [...new Set(Object.values(c.content.secretClaims).flatMap(s => s.keys))].filter(k => k && !c.content.background.join(" ").includes(k));
      const req = makeRequest(g.ctx, id, "speak", { playerSaid: "请以自己的身份自言自语一句，贴合性格和此刻心情，语言含蓄，不要直接提及案件细节或秘密。", intent: "free", reply: { stance: "plain", publicAnswer: true, say: "", mustInclude: [], forbid: forbidden } });
      req.limits.maxSentences = 1;
      req.ctx.npc = { ...req.ctx.npc, goal: "", weakness: "", stance: "" };
      req.ctx.memories = g.w.memories.filter(m => m.holder === id && m.kind === "seed" && c.content.background.includes(m.text)).map(m => ({ id:m.id, kind:m.kind, text:m.text, speaker:String(m.speaker), day:m.day, slot:m.slot }));
      req.ctx.evidence = []; req.ctx.suspicion = {};
      const out = await runAgent(g.rt, req, knownRefs(g.ctx, id));
      const say = out.source === "model" ? (out.output.say ?? "").trim() : "";
      if (!say || /[\r\n]/.test(say) || key !== `${g.w.day}:${g.w.slot}:${id}` || g.w.phase !== "act" || !npcsHere(g.ctx).includes(id)) return { ok: true, say: "" };
      this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
      return { ok: true, say };
    } finally { this.pending.delete(key); }
  }
}
