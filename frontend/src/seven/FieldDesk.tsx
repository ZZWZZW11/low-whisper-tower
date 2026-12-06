import { useState } from "react";
import { limitPlayerText } from "./input";
import { locationConfirmation, noteText, people, type Send, type View } from "./client";

const kinds = {
  free: "自由发言",
  ask: "询问",
  probe: "试探",
  lie: "撒谎",
  threat: "威胁",
  friendly: "示好",
  promise: "承诺",
  help: "求助",
  soothe: "安抚",
};
const methods = {
  money: "钱",
  info: "情报",
  promise: "承诺",
  deed: "办成一件事",
};
const objects: Record<string, string> = {
  O02: "广场公告",
  O03: "封签药柜",
  O04: "药材清点册",
  O05: "半盏酒牌",
  O06: "值班簿",
  O07: "书房账本",
  O08: "水车暗格",
  agenda: "公开议程",
};
const evidenceKinds: Record<string, string> = {
  physical: "物证",
  witness: "人证",
  hearsay: "传闻",
};
export function targetName(v: View, id: string) {
  return (
    v.choices.find((c) => c.loc === id)?.name ??
    v.here.find((n) => n.id === id)?.name ??
    objects[id] ??
    "修钟匠手记"
  );
}
function options(values: Record<string, string>) {
  return Object.entries(values).map(([key, label]) => (
    <option key={key} value={key}>
      {label}
    </option>
  ));
}
export function FieldDesk({
  v,
  id,
  send,
}: {
  v: View;
  id: string;
  send: Send;
}) {
  const [text, write] = useState(""),
    [utterance, setUtterance] = useState(''),
    [about, setAbout] = useState(""),
    [kind, setKind] = useState(v.here.find(n=>n.id===id)?.conversation ? 'ask' : 'free');
  const [ev, setEvidence] = useState(""),
    [gift, setGift] = useState(false),
    [as, setAs] = useState(""),
    [method, setMethod] = useState("money");
  const npc = v.here.find((n) => n.id === id),
    atBoard = id === "O05",
    journal = id === "journal";
  const textLimit = v.textLimit ?? 100;
  const limitText = (value: string) => limitPlayerText(value, textLimit);
  const act = v.phase === "act",
    choice = v.choices.find((c) => c.loc === id);
  const topic = (
    <label>
      说的是谁
      <select value={about} onChange={(e) => setAbout(e.target.value)}>
        <option value="">不指名</option>
        {options(people)}
      </select>
    </label>
  );
  const words = (
    <label>
      你的话
      <textarea
        value={text}
        rows={2}
        onChange={(e) => write((e.nativeEvent as InputEvent).isComposing ? e.target.value : limitText(e.target.value))}
        onCompositionEnd={(e) => write(limitText(e.currentTarget.value))}
        placeholder="写下你愿意让人听见的话…"
      />
      <small>{Array.from(text).length}/{textLimit} 字</small>
    </label>
  );
  const showNotices = journal || id === "O02" || id === "agenda";
  if (choice && v.phase === "choose_location")
    return (
      <>
        <p>{choice.reason ?? "钟响之前，你只能在这一处调查。"}</p>
        <button
          disabled={!choice.open}
          onClick={() => send("choose", { loc: id }, locationConfirmation(v, choice))}
        >
          本段留在{choice.name}
        </button>
      </>
    );
  return (
    <>
      {act && (journal||npc||id.startsWith('O')||id==='agenda') && <section className="seven-fieldwork" aria-label="现场事项">
        {journal && <p>已接手的事项记在这里。要找新事项，先到现场观察，或找当事人交谈。</p>}
        {(v.fieldwork??[]).filter(f=>journal ? f.step>0 : !f.blocked && f.label && (npc?f.actor===id:!f.actor)).map(f=><details key={f.id} data-field-thread={f.id}>
          <summary>{f.step ? f.title : f.label} · {f.step ? `已完成 ${f.step} 步，共 ${f.total} 步` : `尚未开始，共 ${f.total} 步`}</summary>
          {f.history.map((entry,i)=><p key={i}>{entry}</p>)}
          {f.label && <><p>{f.label}{f.blocked?` · ${f.blocked}`:''}</p>
            {!f.blocked && (journal||f.actor===id||!f.actor) && <>{f.actor && <label>当面怎么说 · {people[f.actor as keyof typeof people]}<textarea rows={2} value={utterance} onChange={e=>setUtterance((e.nativeEvent as InputEvent).isComposing ? e.target.value : limitText(e.target.value))} onCompositionEnd={e=>setUtterance(limitText(e.currentTarget.value))} placeholder={f.label}/></label>}
            <button onClick={()=>send('fieldwork',{thread:f.id,step:String(f.step),text:utterance})}>{f.actor?'开口商量':'在现场办理'}</button></>}
            </>}
        </details>)}
      </section>}
      {showNotices && (
        <section>
          {v.actions.includes('file_ledger') && <button onClick={() => send('file_ledger', {}, '将书房账本页提交本场集会存查？')}>向集会上交账本页</button>}
          <h3>已张贴的公告</h3>
          {v.announcements.map((a, i) => (
            <p key={i}>
              第 {a.day} 日 · {a.text}
            </p>
          ))}
        </section>
      )}
      {journal && (
        <>
          <h3>证物袋</h3>
          {v.evidence.length ? (
            v.evidence.map((e) => (
              <p key={e.id}>
                {evidenceKinds[e.kind] || "证物"} · {e.text}{" "}
                {act && (
                  <button
                    onClick={() =>
                      send(
                        "destroy",
                        { ev: e.id },
                        "花 1 行动尝试销毁这条证据？",
                      )
                    }
                  >
                    销毁
                  </button>
                )}
              </p>
            ))
          ) : (
            <p>尚未收得证物。</p>
          )}
          <h3>最近见闻</h3>
          {v.clueBook.length ? (
            [...v.clueBook].reverse().map((n) => (
              <p key={n.id}>
                第 {n.day} 日 · {({morning:'上午',afternoon:'下午',evening:'晚上'} as Record<string,string>)[n.slot]} · {n.source}｜{noteText(n.text)}
              </p>
            ))
          ) : (
            <p>走近人物或物件，留下第一条见闻。</p>
          )}
          {act && (
            <details>
              <summary>修钟匠的手段</summary>
              {topic}
              {words}
              <button
                disabled={!about || !text.trim()}
                onClick={() =>
                  send(
                    "forge",
                    { npc: about, text },
                    "花 2 行动与 1 余音伪造证物？失败会留下痕迹。",
                  )
                }
              >
                伪造证物
              </button>
              {v.actions.includes("echo") && (
                <button
                  onClick={() =>
                    send("echo", {}, "花 1 余音，让上次指控在下一段回响？")
                  }
                >
                  留下回声
                </button>
              )}
              <button
                onClick={() =>
                  send(
                    "handle",
                    { obj: "KEY", how: "hide" },
                    "若持有钥匙，花 1 行动藏起？",
                  )
                }
              >
                尝试藏钥匙
              </button>
            </details>
          )}
        </>
      )}
      {act && objects[id] && id !== "agenda" && (
        <button onClick={() => send("observe")}>观察四周 · 1 行动</button>
      )}
      {act && ["O04", "O06", "O07"].includes(id) && (
        <button onClick={() => send("search", { obj: id })}>
          翻查{objects[id]} · 2 行动
        </button>
      )}
      {act && id === "O08" && (
        <button
          onClick={() =>
            send(
              "handle",
              { obj: id, how: "take" },
              "花 2 行动从暗格取走钥匙？",
            )
          }
        >
          取钥匙
        </button>
      )}
      {act && atBoard && (
        <>
          {topic}
          {words}
          <label>
            署名
            <select value={as} onChange={(e) => setAs(e.target.value)}>
              <option value="">匿名</option>
              {options(people)}
            </select>
          </label>
          <button
            disabled={!text.trim() || !about || as === about}
            onClick={() =>
              send("board", { text, about, as }, "把这句话留在酒牌上？")
            }
          >
            留下{as ? "借声" : "匿名"}酒牌 · 1 行动{as ? " + 1 余音" : ""}
          </button>
        </>
      )}
      {act && npc && (
        <>
          <p>
            心声 · {npc.bubble.text || npc.bubble.mood}
          </p>
          {npc.conversation && <>
            <label>自由对话<textarea value={utterance} rows={2} onChange={e=>setUtterance((e.nativeEvent as InputEvent).isComposing ? e.target.value : limitText(e.target.value))} onCompositionEnd={e=>setUtterance(limitText(e.currentTarget.value))} placeholder={npc.conversation.question ?? '想聊什么，想打听什么，都可以直接说…'}/></label>
            <button disabled={!utterance.trim() && !npc.conversation.question} onClick={()=>{
              const line=utterance.trim() || npc.conversation?.question;
              if(line) { send('conversation',{npc:id,text:line,action:'say'}); setUtterance(''); }
            }}>开口</button>
            <small>可以请对方核实、引见或约个时间再谈。闲聊免费；自己问中线索只计 1 轮。本段调查 {npc.conversation.rounds}/{npc.conversation.limit} 轮。</small>
            {npc.conversation.offer && (npc.conversation.question ? <small>已看提示：问这条线索需确认花 1 行动，也可以另问。</small>
              : <button onClick={()=>send('conversation',{npc:id,action:'preview',token:npc.conversation!.offer!})}>看看怎么问（看后追问需 1 行动）</button>)}
          </>}
          <details><summary>回应 · 发言与出示证物</summary>
          <small>开口方式会影响关系和对方的记忆。这次没问到，可以换个问法再来。只询问或试探、没有得到消息或承诺时不扣行动；出示证物、付价或交易按原价结算。</small>
          <label>
            开口方式
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              {options(npc.conversation?Object.fromEntries(Object.entries(kinds).filter(([k])=>k!=='free')):kinds)}
            </select>
          </label>
          {words}
          {topic}
          <label>
            出示证据
            <select value={ev} onChange={(e) => setEvidence(e.target.value)}>
              <option value="">不出示</option>
              {v.evidence.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.text}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={gift}
              onChange={(e) => setGift(e.target.checked)}
            />{" "}
            付出价码
          </label>
          <button
            disabled={!npc.conversation && kind === "free" && !text.trim()}
            onClick={() =>
              send("talk", {
                npc: id,
                 kind: ev && kind==='ask' ? 'free' : kind,
                text,
                about,
                ev,
                gift,
                lie: kind === "lie",
              })
            }
          >
            {kind === 'ask' || kind === 'probe' ? '询问 · 最多 1 行动' : '开口 · 1 行动'}
          </button>
          </details>
          {id === "N05" && (
            <button
              onClick={() =>
                send("talk", {
                  npc: id,
                  kind: "ask",
                  buy: true,
                  gift,
                  text: utterance.trim() || "你手上有什么消息？",
                })
              }
            >
              买消息 · 1 行动
            </button>
          )}
          <button onClick={() => send("listen", { npc: id })}>
            听心声 · 1 行动 + 1 余音
          </button>
          {(id === "N06" || id === "N01") && (
            <button
              onClick={() =>
                send(
                  "handle",
                  {
                    obj: "KEY",
                    how: id === "N01" ? "give_mayor" : "give_shao",
                  },
                  "若持有钥匙，花 1 行动交给对方？",
                )
              }
            >
              交钥匙
            </button>
          )}
          {v.actions.includes("corrupt") && (
            <details>
              <summary>拉拢</summary>
              <label>
                手段
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                >
                  {options(methods)}
                </select>
              </label>
              <button onClick={() => send("corrupt", { npc: id, method, text:utterance.trim() })}>
                试着拉拢 · 1 行动
              </button>
            </details>
          )}
          {npc.bondLevel >= 2 && (
            <button
              disabled={!about || about === id || !text.trim()}
              onClick={() =>
                send(
                  "false_witness",
                  { npc: id, about, text },
                  "请他为这句指控作证？",
                )
              }
            >
              请他作证 · 1 行动
            </button>
          )}
          {v.actions.includes("sever") && (
            <button
              onClick={() =>
                send(
                  "sever",
                  { npc: id },
                  "花 3 余音断弦？无论成败，今夜不能再试。",
                )
              }
            >
              夜间断弦
            </button>
          )}
          {v.scene
            .filter((s) => s.a === npc.name || s.b === npc.name)
            .map((s) => (
              <section key={s.id}>
                <h3>
                  {s.a}与{s.b}的谈话
                </h3>
                <p>
                  {s.lines?.join("\n") ||
                    (s.caught ? "两人已停下。" : "只听见低语。")}
                </p>
                <p>谈话距离：{s.distance} 格。</p>
                <button
                  disabled={s.caught || s.distance > 3}
                  onClick={() => send("eavesdrop", { talk: s.id })}
                >
                  旁听 · 1 行动
                </button>
                <button
                  disabled={s.caught || !text.trim() || s.distance > 2}
                  onClick={() => send("join", { talk: s.id, text, about })}
                >
                  加入谈话 · 1 行动
                </button>
              </section>
            ))}
        </>
      )}
    </>
  );
}
