// 操作分发：把 HTTP 请求体（或录像里的一步）转成对 Game 的调用。serve.ts 和 replay.ts 共用，保证录像和现场走同一条路。
import type { Game } from "../engine/game.ts";
import type { DialogueKind } from "../engine/dialogue.ts";
import type { LocId, NpcId } from "../core/types.ts";

export const OPS = ["choose", "observe", "eavesdrop", "join", "search", "listen", "handle", "forge", "destroy", "sever", "board", "echo", "corrupt", "false_witness", "talk", "conversation", "vote", "end", "file_ledger", "fieldwork"] as const;

/** 返回操作结果。字段类型不对一律当缺失处理，由 Game 入口的校验拒绝。 */
export async function dispatch(game: Game, op: string, b: Record<string, unknown>): Promise<unknown> {
  const s = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : undefined);
  switch (op) {
    case 'fieldwork': return game.fieldwork(s('thread')??'',Number(s('step')??-1),s('text')??'');
    case 'conversation': return game.conversation(s('npc') as NpcId,s('action')??'say',s('text')??'',s('token')??'');
    case 'file_ledger': return game.fileLedger();
    case "choose": return await game.chooseLocation(s("loc") as LocId);
    case "observe": return game.observe();
    case "eavesdrop": return game.eavesdrop(s("talk") ?? "");
    case "join": return game.join(s("talk") ?? "", s("text") ?? "", s("about"));
    case "search": return game.search(s("obj") ?? "");
    case "listen": return game.listen(s("npc") as NpcId);
    case "handle": return game.handle(s("obj") ?? "", (s("how") ?? "take") as "take");
    case "forge": return game.forge(s("npc") as NpcId, s("text") ?? "");
    case "destroy": return game.destroy(s("ev") ?? "");
    case "sever": return game.sever(s("npc") as NpcId);
    case "board": { const as = s("as"); return game.board(s("about") ?? "", s("text") ?? "", as ? (as as NpcId) : undefined); }
    case "echo": return game.echo();
    case "corrupt": return game.corrupt(s("npc") as NpcId, (s("method") ?? "money") as "money",s('text'));
    case "false_witness": return game.falseWitness(s("npc") as NpcId, s("about") as NpcId, s("text") ?? "");
    case "talk": {
      const t: Parameters<Game["talk"]>[0] = { target: s("npc") as NpcId, kind: (s("kind") ?? "free") as DialogueKind };
      const text = s("text"); if (text) t.text = text;
      const about = s("about"); if (about) t.about = about;
      const ev = s("ev"); if (ev) t.evidenceId = ev;
      if (b["gift"] === true) t.gift = true;
      if (b["lie"] === true) t.fabricated = true;
      if (b["buy"] === true) t.buy = true;
      const result=await game.talk(t);
      if (!result.ok || !result.data) return result;
      // Show the public response label; keep internal weights and diagnostics private.
      const {say,notes}=result.data;
        const visible=t.buy && Array.isArray(notes)?notes.filter(n=>typeof n==='string' && n.startsWith('买到一条消息：')):[];
        return {ok:true,msg:String(say??''),data:{say,notes:visible,stance:result.data.stance,source:result.data.source,cost:result.data.cost}};
    }
    case "vote": return await game.vote((s("choice") ?? "弃权") as "弃权");
    case "end": return await game.endSlot();
    default: return { ok: false, msg: `未知操作 ${op}` };
  }
}
