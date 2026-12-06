// 假模型：不联网，按规则选最高优先级候选，台词用模板。默认使用它，保证没有模型也能跑完一局。
// 它也是超时、非法输出时的保底参照，行为必须稳定可复现。
import type { Agent, ModelOutput, ModelRequest } from "./types.ts";

const STYLE_LINES: Record<string, string[]> = {
  官腔: ["此事容后再议。", "镇上自有章程。"],
  简短条目: ["一，记下了。二，会核实。", "不予置评。"],
  轻声犹豫: ["这个……我不太确定。", "也许吧……你别告诉别人。"],
  絮叨: ["哎呀，这话说来就长了，那天晚上啊……", "我真的没做什么，真的。"],
  带价码的俏皮话: ["这话值几个铜板，客官想好了。", "消息嘛，明码标价。"],
  少言: ["……嗯。", "我不知道……"],
};

function lineFor(style: string, seed: number): string {
  const key = Object.keys(STYLE_LINES).find((k) => style.startsWith(k)) ?? "少言";
  const arr = STYLE_LINES[key] as string[];
  return arr[Math.abs(seed) % arr.length] as string;
}

export const fakeAgent: Agent = async (req: ModelRequest): Promise<ModelOutput | null> => {
  if (req.task === "decide") {
    const best = [...req.candidates].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))[0];
    if (!best) return null;
    const out: ModelOutput = { intent: best.id };
    if (best.target !== undefined) out.target = best.target;
    return out;
  }
  const seed = req.requestId.length + req.ctx.time.day * 7;
  // 规则层已经定好了完整的回应，保底直接原样说出，保证信息完整
  if (req.task === "speak" && req.reply) return { say: req.reply.say };
  if (req.task === "speak") return { say: lineFor(req.ctx.npc.style, seed) };
  // bubble：由规则层模板生成，假模型不改写
  return null;
};
