// 规则层共用的上下文：世界、配置、随机数。
import type { Config } from "./config.ts";
import type { Rng } from "./rng.ts";
import type { World } from "./types.ts";

export interface Ctx {
  w: World;
  cfg: Config;
  rng: Rng;
}
