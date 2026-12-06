import type {LocId,NpcId,Slot} from '../../core/types.ts';

// Physical actions and subject matter, never a resident's reply or an ending.
export interface Beat {label:string; site?:LocId; actor?:NpcId|'first'|'second'; action?:string; time?:Slot|'assembly'|'last'; afterDay?:boolean}
export interface Thread {id:string; title:string; beats:Beat[]}
const at=(site:LocId,label:string,action?:string):Beat=>({site,label,action});
const ask=(actor:Beat['actor'],label:string,action?:string):Beat=>({actor,label,action});
const assembly=(label:string,action?:string):Beat=>({...at('L1',label,action),time:'assembly'});
const nextDay=(beat:Beat):Beat=>({...beat,afterDay:true});
const last=(beat:Beat):Beat=>({...beat,time:'last'});
const line=(id:string,title:string,...beats:Beat[]):Thread=>({id,title,beats});
export const threads:Thread[]=[
 line('01','最后一笔没有收条',at('L5','翻看修缮账末行的签收栏'),ask('N05','只核实当日酒馆是否开门，不请她证明付款'),ask('N01','请经手人说明空栏，并许可原账交集会','ledger')),
 line('02','把钥匙交给反对你的人',ask('N01','商量由巡查员保管书房钥匙'),ask('N02','当面交钥匙，请他陪同开门','escortLedger'),at('L5','两人到齐后开书房门查账','jointKey')),
 line('03','账本上的药钱',at('L5','摘记混在修缮账里的药费栏'),ask('N03','只辨认记账格式，给病人姓名压上纸条'),assembly('让集会收存原件，仅展示遮姓名的副页','archive')),
 line('04','镇长坐到台下',ask('N01','请镇长让出查账议程的主位'),ask('N02','征询巡查员是否愿意接手主持'),assembly('核对两个座位并向接任者递交原账','chair')),
 line('05','柳三娘的退单',ask('N05','带第一笔购得的消息回来，申请核验','hasSale'),at('L4','把消息与值班簿的时刻逐项比对'),ask('N05','请她更正不符的细节，另议独立消息','correction')),
 line('06','只问最后一桌',ask('N04','先问酒客是否愿意公开名单'),ask('N05','不买客人姓名，只询最后一桌的结账时刻','lastTable'),nextDay(ask('N05','核对打烊以后的另一笔记录','afterClose'))),
 line('07','替别人付账',ask('N03','约定由我付钱，消息只交给你本人'),ask('N05','请柳三娘登记付款人与收信人','privateOrder'),ask('N03','转交封好的消息，请收信人亲自拆封','deliverOrder')),
 line('08','打烊以后才谈',ask('N05','谈妥第一笔后，另约收店再来','hasSale'),ask('N02','请巡查员代为向集会提出议题'),{...ask('N05','留在酒馆等打烊后再付第二笔价码','lateSale'),site:'L3',time:'evening'}),
 line('09','贺铁请人查自己',ask('N02','要求巡查员先开放自己的旧卷'),at('L4','只核对授权页码，把旁页扣在桌上'),ask('N02','请他复核已经公开的那一页','warrant')),
 line('10','药铺留一盏值夜灯',ask('N03','商量由别人值夜，给药铺留灯'),ask('N02','询问巡查员当晚能否接班','watch'),at('L2','到药铺核对灯和上一班留下的灯签','lamp')),
 line('11','戚守交出守夜牌',ask('N04','请他区分失职与偷钥匙，询问是否愿意交牌'),at('L4','把守夜牌暂挂回巡查所','hangBadge'),ask('N02','只核实交牌事实，继续单独调查钥匙案','warrant')),
 line('12','阿朔只答应做一件事',ask('N06','只请他带一次路，不索取效忠','guide'),at('L6','到水车旁和向导核对路线','atMill'),ask('N06','交还引路标记，到此为止','independent')),
 line('13','只有经手人才知道的缺页',at('L5','掀开封页，查看折住的行末','openSeal'),ask('N02','说出折页内侧的内容，接受来源追问'),ask('N01','让封存见证人辨认打开过的折痕','against')),
 line('14','两头担保',ask('N01','向镇长独家许诺交出原件'),ask('N02','向巡查员也许诺独家交件'),assembly('请两位收件人当场比对承诺','competing')),
 line('15','空椅子上的名字',assembly('在空椅旁留下代为表态的署名','proxy'),ask('first','请被代言者核对授权范围'),nextDay(assembly('把代理发言和本人答复一并登记','against'))),
 line('16','自愿打开自己的手记',ask('N02','限定供查阅的手记页码'),at('L4','展开玩家实际到访地点的一页','journal'),ask('N02','让巡查员核对这一页上公开的行程','against')),
 line('17','归还不等于无罪',at('L5','取下有登记号的借阅物','borrow'),ask('N01','当面交还，保留借取和归还两次记录','return'),ask('N01','允许失主把两件事一起作证','mitigate')),
 line('18','让最恨你的人先说',ask('N01','提出让指控人先说完'),ask('N05','请第二位发言者只纠正一处事实'),assembly('按双方接受的次序递交发言牌','sequence')),
 line('19','只认自己的那一半',at('L1','把共同经办的事项拆为两份说明'),ask('N04','当面核对由自己经手的部分'),ask('N05','出示限定范围的自认，不替同伴认罪','mitigate')),
 line('20','保人也要付代价',ask('N01','把查账权限交镇长保管，不再私查'),ask('N02','请巡查员实际接手保管证物','custody'),assembly('让集会核对两份交接回执','handover')),
 line('21','三班药铺',ask('N03','核定药铺早班','shift'),ask('N04','商量接下午的班','shift'),ask('N02','请巡查员承担当夜末班','shift')),
 line('22','每天只公布一项已核实的事实',ask('N02','征求公告栏留一栏给查实事实的许可'),at('L1','只张贴一件自己已经取得的物证','post'),nextDay(at('L1','次日复核；没有新依据便留白','blank'))),
 line('23','把钟调回大家都听见的那一刻',at('L1','校记一次镇钟响起的时段'),ask('N04','回忆在自己的站位能听清什么'),ask('N06','从另一处站位独立核对钟声','warrant')),
 line('24','第七夜还一件人情',ask('N03','约定末夜不办案，陪她守店'),last(at('L2','最后一晚赴约，放弃去别处调查','keepLast'))),
 line('25','从听众到发言人',ask('N06','让阿朔自己限定可以代说的范围'),ask('N04','向师傅转交授权范围内的说法'),ask('N06','由他决定是否反过来替玩家隐去细节','bond')),
 line('26','学徒的工单',ask('N06','把查钟工单交给学徒自行完成'),at('L1','在钟楼门核对完工标记并保留阿朔署名'),ask('N06','由署名人决定如何回应镇长的追问','bond')),
 line('27','磨坊寄存处',ask('N06','登记第一件来源清楚的寄存物'),at('L6','取回寄存物，将收条一并销去'),ask('N06','再递上一件不愿公开经手的物品','bond')),
 line('28','母亲的时刻',ask('N06','征询他是否愿意提起母亲的时刻','mother'),at('L1','在广场陪他等到约定时刻','waitBell'),nextDay(ask('N06','次日再问愿不愿长期互助','bond'))),
 line('29','停战只到散会',ask('N01','约定暂时停战，先限定适用时段'),assembly('在票箱上标记散会即到期','untilClose'),nextDay(ask('N01','确认此前的承诺是否仍然适用','expired'))),
 line('30','陪同只到门口',ask('N02','邀请巡查员送到书房门外','escortDoor'),at('L5','在门槛停步，确认同行者的边界'),at('L5','独自越过门槛，留下进门登记','alone')),
 line('31','有人替你答应了和解',ask('N05','请酒馆店主表明她自己的和解判断'),ask('N02','区分转达者的看法与当事人的答复'),at('L5','带着尚未经本人证实的口信赴约','noTruce')),
 line('32','作证之后没有退路',ask('N03','答应替她在集会上公开陈述'),assembly('发言后送证人离席回药铺','depart'),at('L5','留下回应另一人的质询，不再结伴','alone')),
 line('33','最后一任保管人',at('L1','领取有第三人签收栏的封存袋'),ask('first','问一方是否肯交给中立保管人'),ask('second','请另一方说明是否肯接受封存'),at('ANY' as LocId,'无人接手时请双方亲自到场','meeting')),
 line('34','同一个空班',at('L1','取下公告栏的一块排班牌'),ask('first','拿一块排班牌比对本人的交接安排'),ask('second','向另一人核对空班；另一块仍待取回'),at('ANY' as LocId,'仅凭目前取到的班牌安排见面','meeting')),
 line('35','遗物交给谁',at('L1','查看待认领遗物的两处签收栏'),ask('first','询问较早一份托付的来历'),ask('second','听取另一份托付但暂不认定归属'),at('ANY' as LocId,'把遗物带到双方在场的地方','meeting')),
 line('36','钟声不是答复',at('L1','在钟楼门边备好约见信号牌'),ask('first','让一方解释钟响后为何赴约'),ask('second','另问一人，他把钟声理解成什么'),at('ANY' as LocId,'保留会面信号，等待双方亲自回应','meeting')),
];
