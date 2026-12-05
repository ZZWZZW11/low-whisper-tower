import type { Lead, Note, SceneAnchor, VisitPlace } from '../src/echo/shared.ts';

// Public options and the resulting private text travel separately. Costs and lines are slice fixtures.
type Entry = Lead & { who: string; kind: Note['kind']; text: string; requires?: string; from?: number };
const entries: Record<VisitPlace, Entry[]> = {
  watch: [
    { id: 'page', target: 'ledger', label: '抄下空栏', cost: 2, kind: 'seen', who: '我 · O06 值班簿', text: '02:10 至 03:40 没有签名。簿页记的是班次，不能证明是谁拿了钥匙。' },
    { id: 'file-page', target: 'he', label: '向贺铁出示抄页', cost: 1, requires: 'page', kind: 'seen', who: '我 · 出示记录', text: '贺铁收下抄页，在空栏旁写下「待核」。来源仍是同一页值班簿。' },
    { id: 'file-flask', target: 'he', label: '向贺铁交付酒壶', cost: 1, requires: 'flask', kind: 'seen', who: '我 · 交付记录', text: '贺铁包起刻名酒壶，将来处登记为半盏酒馆。' },
    { id: 'admit', target: 'qi', label: '请戚守回应证人', cost: 1, requires: 'witness', from: 3, kind: 'said', who: '戚守 · 当面答我', text: '「那一班我离开过。你照我的话记，别替我认下旁的事。」' },
  ],
  inn: [
    { id: 'witness', target: 'liu', label: '请掌柜作证', cost: 1, kind: 'said', who: '柳三娘 · 当面答我', text: '「那晚戚守来过半盏。我肯当面说这句。至于钥匙，我没看见。」' },
    { id: 'flask', target: 'liu', label: '查看并收起刻名酒壶', cost: 1, kind: 'seen', who: '我 · 半盏酒馆', text: '柳三娘递过一只旧酒壶。壶底刻着「戚守」，我记下了取物处。' },
  ],
  herbs: [
    { id: 'seal', target: 'bai', label: '查验药柜封签', cost: 1, kind: 'seen', who: '我 · O03 药柜封签', text: '封签角上有两道错开的黏痕。仅凭这道痕迹，认不出动过封签的人。' },
  ],
};
const cast: Record<VisitPlace, SceneAnchor[]> = {
  watch: [{ id: 'ledger', place: 'watch', x: 8, y: 8 }, { id: 'he', place: 'watch', x: 11, y: 8 }, { id: 'qi', place: 'watch', x: 15, y: 8 }],
  inn: [{ id: 'liu', place: 'inn', x: 7, y: 8 }],
  herbs: [{ id: 'bai', place: 'herbs', x: 14, y: 8 }],
};
export const destinations = (turn: number): VisitPlace[] => turn >= 3 ? ['watch', 'inn', 'herbs'] : ['watch', 'inn'];
export function visitData(place: VisitPlace, turn: number, notes: Note[]) {
  const has = (id: string) => notes.some(n => n.id === `lead:${id}`);
  const actors = cast[place].filter(a => a.id !== 'qi' || turn >= 3);
  const available = entries[place].filter(e => turn >= (e.from ?? 1) && (!e.requires || has(e.requires)));
  const leads = available.map(({ id, target, label, cost }) => ({ id, target, label, cost: has(id) ? 0 : cost }));
  return { actors, available, leads };
}
