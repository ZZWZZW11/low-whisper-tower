import type { Save } from "../src/roam/world.ts";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { newGame, RuleError, move, perform, view, type Game } from "./rules.ts";
import type { Provider } from "./provider.ts";
import type {
  Mode,
  Command,
  Envelope,
  Result,
  WalkPacket,
} from "../src/echo/shared.ts";
export class Sessions {
  private db: DatabaseSync;
  private busy = new Set<string>();
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS echo_sessions(token TEXT PRIMARY KEY, state TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS echo_commands(token TEXT NOT NULL REFERENCES echo_sessions(token) ON DELETE CASCADE, id TEXT NOT NULL, payload TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY(token,id));`);
  }
  private read(token: string): Game {
    const r = this.db
      .prepare("SELECT state FROM echo_sessions WHERE token=?")
      .get(token);
    if (!r) throw new RuleError("这份调查已失效，请回到标题重新进入。");
    return JSON.parse(r.state as string);
  }
  private save(token: string, s: Game) {
    this.db
      .prepare("UPDATE echo_sessions SET state=? WHERE token=?")
      .run(JSON.stringify(s), token);
  }
  exists(token: string) {
    return !!this.db
      .prepare("SELECT 1 FROM echo_sessions WHERE token=?")
      .get(token);
  }
  owns(token: string, mode: Mode) {
    return (
      !!token &&
      this.exists(token) &&
      (this.read(token).mode ?? "echo") === mode
    );
  }
  create(prior: Save | null = null, mode: Mode = "echo") {
    const token = randomBytes(32).toString("hex"),
      s = newGame(mode);
    if (prior && mode === "echo") s.pose = prior;
    this.db
      .prepare("INSERT INTO echo_sessions VALUES(?,?)")
      .run(token, JSON.stringify(s));
    return token;
  }
  forget(token: string) {
    if (this.busy.has(token)) throw new RuleError("请等本次发言完成再重开。");
    this.db.prepare("DELETE FROM echo_sessions WHERE token=?").run(token);
  }
  snapshot(token: string): Envelope {
    const s = this.read(token);
    return { view: view(s), pose: s.pose };
  }
  walk(token: string, p: WalkPacket) {
    if (this.busy.has(token)) throw new RuleError("正在交谈，请稍候。");
    const s = this.read(token);
    move(s, p);
    this.save(token, s);
    return this.snapshot(token);
  }
  async act(token: string, c: Command, model: Provider): Promise<Envelope> {
    if (
      !c ||
      typeof c.id !== "string" ||
      !/^[-\w]{8,80}$/.test(c.id) ||
      !Number.isSafeInteger(c.revision)
    )
      throw new RuleError("动作编号无效。");
    const payload = JSON.stringify([c.revision, c.action]);
    const old = this.db
      .prepare(
        "SELECT payload,result FROM echo_commands WHERE token=? AND id=?",
      )
      .get(token, c.id);
    if (old) {
      if (payload !== old.payload) throw new RuleError("动作编号已被使用。");
      return {
        ...this.snapshot(token),
        result: JSON.parse(old.result as string) as Result,
      };
    }
    const s = this.read(token);
    if (this.busy.has(token) || s.revision !== c.revision)
      throw new RuleError("现场已变化，请重新查看。");
    this.busy.add(token);
    try {
      const result = await perform(s, c.action, model);
      if (result.committed) {
        s.revision++;
        this.db.exec("BEGIN IMMEDIATE");
        try {
          this.save(token, s);
          this.db
            .prepare("INSERT INTO echo_commands VALUES(?,?,?,?)")
            .run(token, c.id, payload, JSON.stringify(result));
          this.db.exec("COMMIT");
        } catch (e) {
          this.db.exec("ROLLBACK");
          throw e;
        }
      }
      return { ...this.snapshot(token), result };
    } finally {
      this.busy.delete(token);
    }
  }
  close() {
    this.db.close();
  }
}
