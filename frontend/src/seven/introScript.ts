import playerArt from './aged/P-aged.png';
import agedN01 from './aged/N01-aged.png';
import agedN02 from './aged/N02-aged.png';
import agedN03 from './aged/N03-aged.png';
import agedN04 from './aged/N04-aged.png';
import agedN05 from './aged/N05-aged.png';
import agedN06 from './aged/N06-aged.png';
import type { Resident } from './client';

/** 导入专用做旧版立绘（泛黄+裂纹已烘进图里）；游戏内对话立绘仍用原图。 */
const AGED_PORTRAITS: Record<Resident, string> = {
  N01: agedN01, N02: agedN02, N03: agedN03, N04: agedN04, N05: agedN05, N06: agedN06,
};

export type IntroNpc = {
  id: Resident;
  name: string;
  role: string;
  note: string;
  whisper: string;
};

/** 名册只给公开身份；whisper 只演性格，不涉及任何角色的秘密。 */
export const INTRO_NPCS: IntroNpc[] = [
  { id: 'N01', name: '沈砚庭', role: '镇长', note: '出钱请你来修钟的人', whisper: '…钟必须在集会前修好…' },
  { id: 'N02', name: '贺铁', role: '巡查员', note: '正在查钥匙案', whisper: '…内鬼就在镇上…' },
  { id: 'N03', name: '白芷', role: '药剂师', note: '药铺「白芷堂」的老板', whisper: '…封签的事，别再提了…' },
  { id: 'N04', name: '戚守', role: '守夜人', note: '钥匙丢的那晚，是他值夜', whisper: '…困死了，别问那晚…' },
  { id: 'N05', name: '柳三娘', role: '酒馆店主', note: '镇上的消息，没有她不知道的', whisper: '…这话能卖几个钱…' },
  { id: 'N06', name: '阿朔', role: '钟楼见习生', note: '钟停了，这几天是他在摇铃报时', whisper: '…铃又该摇了…' },
];

export const INTRO_PLAYER_ART: string = playerArt;
export const introPortrait = (id: Resident): string => AGED_PORTRAITS[id];
