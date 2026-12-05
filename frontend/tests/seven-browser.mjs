// Always owns a fresh backend and proxy. Never reset a player's running game.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { FREE_SLOT, fresh, maps } from '../src/roam/world.ts';

const children = [];
async function launch(script, args, cwd, ready, env = {}) {
  const child = spawn(process.execPath, [script, ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(child);
  let output = "";
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("服务启动超时：" + output)),
      20000,
    );
    child.stdout.on("data", (b) => {
      output += b;
      if (ready.test(output)) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.stderr.on("data", (b) => {
      output += b;
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error("服务退出 " + code + ": " + output));
    });
  });
}
let browser;
const sandbox = await mkdtemp(join(tmpdir(), 'seven-calibration-'));
const testKey = crypto.randomUUID();
const model = createServer(async(req,res) => {
  if(req.headers.authorization !== `Bearer ${testKey}`){res.writeHead(401);res.end();return;}
  // Deterministic model replies for the browser's two-step preview/confirmation path.
  let body=''; for await (const chunk of req) body+=chunk;
  let content='pong';
  try {
    const q=JSON.parse(JSON.parse(body).messages[1].content);
    if(q.task==='conversation') content=JSON.stringify(q.playerSaid==='你对失钥案的判断有目击依据吗？'
      ? {say:'我猜是内部人，但不能当目击。',source:'belief:N02'}
      : {say:'我看的是依据。你也可以问我怎么看这桩案子。',source:null,hint:{key:'belief:N02',question:'你对失钥案的判断有目击依据吗？'}});
    if(q.task==='verify_speech') content='{"ok":true}';
  } catch { /* calibration or unrelated NPC behaviour */ }
  res.writeHead(200,{'content-type':'application/json'});
  res.end(JSON.stringify({choices:[{message:{content}}]}));
});
try {
  const frontend = fileURLToPath(new URL("../", import.meta.url));
  await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
  for(const dir of ['scripts','data','src','agent']) {
    await cp(new URL(`../../backend-temp/${dir}/`,import.meta.url),join(sandbox,dir),{recursive:true,filter:path=>!path.endsWith('config.json')});
  }
  await writeFile(join(sandbox,'package.json'),'{"type":"module"}');
  await writeFile(join(sandbox,'agent','config.json'),JSON.stringify({baseUrl:`http://127.0.0.1:${model.address().port}/v1`,model:'local-fixture',timeoutMs:2000,maxRetries:0}));
  await launch(
    "scripts/serve.ts",
    ["18787", "1"],
    sandbox,
    /127\.0\.0\.1:18787/,
  );
  await launch(
    "node_modules/vite/bin/vite.js",
    [...(process.env.SEVEN_TEST_DEV ? [] : ["preview"]), "--port", "14196", "--strictPort"],
    frontend,
    /14196/,
    { LWT_SEVEN_PORT: "18787" },
  );
  const base = "http://127.0.0.1:14196";
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const playerContext = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    reducedMotion: "reduce",
  });
  const errors = [],
    posts = [];
  const page = await playerContext.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (req) => {
    if (req.method() === "POST" && !req.url().endsWith('/agent/key')) posts.push(new URL(req.url()).pathname);
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const phase = (p) => page.locator(`.seven[data-phase="${p}"]`).waitFor();
  const api = async (op, fields = {}) => {
    const authorization = 'Bearer '+await page.evaluate(()=>sessionStorage.getItem('whisperclock.seven.pass'));
    const response = await fetch(
      `${base}/seven-api/${op}`,
      op === "view"
        ? {headers:{authorization}}
        : {
            method: "POST",
            headers:{authorization},
            body: JSON.stringify({ ...fields, rid: crypto.randomUUID() }),
          },
    );
    assert.equal(response.status, 200);
    return response.json();
  };
  await mkdir("test-results", { recursive: true });
  // Screen each film in isolation, including motion, the deliberately still last frame, and replay.
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto(`${base}/?endings=E07`);
  await page.getByRole('heading',{name:'片匣 E07 · 未解锁'}).waitFor();
  assert.equal(await page.locator('.ending-film').count(),0);
  assert.equal(await page.getByText('新的低语者',{exact:false}).count(),0);
  assert.equal(await button('连播已解锁结局').count(),0);
  // Fixture for reviewing all nine films; never seed a player's browser or ship a preview bypass.
  await page.evaluate(()=>{ for(let n=1;n<=9;n++) localStorage.setItem(`whisperclock.seven.ending.v1.E0${n}`,'1'); });
  await page.reload();
  for (let n = 1; n <= 9; n++) {
    const id = `E0${n}`;
    await button(`${id} 已解锁`).click();
    const film = page.locator(`.ending-film[data-ending=${id}]`);
    const frames = await film.locator('svg').evaluate(svg => {
      const animations = svg.getAnimations({subtree:true});
      const framesAt = time => {
        animations.forEach(a => { a.pause(); a.currentTime = time; });
        return animations.map(a => {
          const style = getComputedStyle(a.effect.target);
          return [style.opacity, style.transform];
        });
      };
      return [framesAt(0), framesAt(1700), framesAt(3300)];
    });
    assert.notDeepEqual(frames[0], frames[1], `${id}: visible motion`);
    assert.notDeepEqual(frames[0], frames[2], `${id}: distinct final frame`);
    await button('跳至定格').click();
    await button('重播动画').click();
    assert.equal(await film.getAttribute('data-still'), 'false');
  }
  assert.deepEqual(posts, []);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('.ending-film[data-still=true]').waitFor();
  assert.equal(await button('跳至定格').count(), 0);
  await page.evaluate(()=>{for(let n=1;n<=9;n++)localStorage.removeItem(`whisperclock.seven.ending.v1.E0${n}`);});
  // Count actual animation starts, including the free-roam cover, in normal motion.
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.addInitScript(() => {
    // Returning prototype players see the same public menu as new players.
    localStorage.setItem('jeekathon.whisperclock.first-morning.resume.v1', '首晨测试存档');
    localStorage.setItem('jeekathon.whisperclock.echo.resume.v1', '空栏测试存档');
    window.mistPasses = 0;
    window.mistCovers = 0;
    document.addEventListener('animationstart', e => {
      if (e.animationName === 'mist-pass') window.mistPasses++;
      if (e.animationName === 'mist-cover') window.mistCovers++;
    });
  });
  await page.goto(base);
  const checkMist = async (passes, covers = 0) => {
    // Let React, the host and CSS animationstart finish their next paints before asserting absence.
    const counts = await page.evaluate(async () => {
      for (let i=0; i<4; i++) await new Promise(requestAnimationFrame);
      return [window.mistPasses,window.mistCovers];
    });
    assert.deepEqual(counts,[passes,covers]);
  };
  await checkMist(0);
  assert.deepEqual(await page.getByRole('navigation', {name:'主菜单'}).getByRole('button').allTextContents(), ['进入七日局', '自由漫游', '结局放映室', '操作说明']);
  await button('结局放映室').click();
  await page.getByText('已入藏 0 / 9').waitFor();
  await button('E09 未解锁').click();
  await page.getByRole('heading',{name:'片匣 E09 · 未解锁'}).waitFor();
  await checkMist(0);
  await button('返回主菜单').click();
  await page.getByRole('button', {name:/操作说明/}).click();
  await checkMist(0);
  await page.locator('dialog[open]').getByRole('button',{name:'返回木牌'}).click();
  const door = maps.town.doors.find(d => d.to === 'inn');
  await page.evaluate(([key,save])=>localStorage.setItem(key,JSON.stringify(save)),[FREE_SLOT,{...fresh(),x:door.x,y:door.y+1}]);
  await button('自由漫游').click();
  await page.locator('.walk-surface[data-ready=true]').waitFor();
  await page.locator('.screen-mist').waitFor({state:'detached'});
  await checkMist(0,1);
  await page.keyboard.press('ArrowUp');
  await page.locator('.walk-surface[data-place=inn]').waitFor();
  await checkMist(1,1);
  await page.keyboard.press('ArrowDown');
  await page.locator('.walk-surface[data-place=town]').waitFor();
  await checkMist(1,1);
  await page.keyboard.press('Escape');
  await button('进入七日局').waitFor();
  await checkMist(1,1);
  await button("进入七日局").click();
  assert.equal((await fetch(`${base}/seven-api/view`)).status,401);
  assert.equal((await fetch(`${base}/seven-api/new`,{method:'POST'})).status,401);
  const keyInput=page.getByLabel('模型 API Key',{exact:true});
  await button('测试连接').waitFor();
  assert.ok(await button('测试连接').isDisabled());
  await page.screenshot({path:'test-results/seven-calibration.png'});
  await keyInput.fill('invalid-fixture');
  await button('测试连接').click();
  await page.getByRole('status').filter({hasText:'401'}).waitFor();
  assert.equal(await button('开始七日局').count(),0);
  await page.route('**/seven-api/agent/key', route=>route.abort('timedout'));
  await button('测试连接').click();
  await page.getByRole('status').filter({hasText:'没有收到模型回执'}).waitFor();
  assert.equal(await button('开始七日局').count(),0);
  await page.unroute('**/seven-api/agent/key');
  await keyInput.fill(testKey);
  await button('测试连接').click();
  await button('开始七日局').waitFor();
  await checkMist(0);
  await button('开始七日局').click();
  await phase("choose_location");
  await page.waitForFunction(() => window.mistPasses === 1);
  await button('手记').click();
  await checkMist(1);
  await button('木牌').click();
  await checkMist(1);
  await button('合上').click();
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await checkMist(1);
  await page.locator('.page-mist-layer').waitFor({state:'detached'});
  await page.emulateMedia({reducedMotion:'reduce'});
  await button('手记').click();
  await button('合上').click();
  await checkMist(1);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.locator(".walk-surface[data-ready=true]").waitFor();
  await page.keyboard.press("e");
  await button("本段留在钟楼广场").click();
  await phase("act");
  assert.deepEqual(posts, ["/seven-api/choose"]);
  await checkMist(1); // Staying at the outdoor square is not crossing a doorway.
  await page.reload();
  await phase("act");
  assert.equal(posts.length, 1);
  const surface = page.locator(".walk-surface[data-ready=true]");
  await surface.waitFor();
  await checkMist(0); // Refresh restores the current view without re-entering it.
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.keyboard.down("ArrowLeft");
  await page.waitForFunction(
    () => Number(document.querySelector(".walk-surface").dataset.x) <= 37,
  );
  await page.keyboard.up("ArrowLeft");
  await page.getByRole("button", { name: /E.*广场公告/ }).click();
  await button("观察四周 · 1 行动").click();
  await page.waitForFunction(() =>
    document.querySelector(".seven-counts")?.textContent.includes("行动 2"),
  );
  assert.equal((await api("view")).player.ap, 2);
  const beforeCalibration=await api('view');
  const second=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  await second.goto(`${base}/?seven`);
  await second.getByRole('button',{name:'测试连接'}).waitFor();
  assert.equal(await second.locator('.seven[data-phase]').count(),0);
  await second.screenshot({path:'test-results/seven-calibration-mobile.png'});
  await second.close();
  // Enter from the title again in this same tab. A failed test and a successful one both preserve the old world.
  await page.goto(base);
  await button('进入七日局').click();
  await keyInput.fill('invalid-fixture');
  await button('测试连接').click();
  await page.getByRole('status').filter({hasText:'401'}).waitFor();
  await keyInput.fill(testKey);
  await button('测试连接').click();
  await button('继续第 1 天 · 上午').click();
  await phase('act');
  assert.deepEqual(await api('view'),beforeCalibration);
  await page.screenshot({ path: "test-results/seven-observe.png" });
  await button("敲钟").click();
  await button("确认").click();
  await phase("choose_location");
  const after = await api("view");
  assert.equal(after.time.slot, "afternoon");
  await page.route("**/seven-api/view", (route) => route.abort());
  await page.reload();
  await button("读回进度").waitFor();
  await page.unroute("**/seven-api/view");
  await button("读回进度").click();
  await phase("choose_location");
  // Exercise public HTTP routes without manipulating the world, then check the terminal UI on reload.
  let v = after,
    slots = 1,
    votes = 0;
  while (v.phase !== "ended" && slots < 22) {
    const loc = slots === 1 ? "L4" : "L1";
    v = (await api("choose", { loc })).view;
    if (slots === 1) {
      const r = await api("search", { obj: "O06" });
      assert.equal(r.view.player.ap, 1);
    }
    v = (await api("end")).view;
    slots++;
    if (v.phase === "assembly_vote") {
      v = (await api("vote", { choice: "弃权" })).view;
      votes++;
    }
  }
  assert.equal(v.result.ending, "E06");
  assert.equal(slots, 21);
  await page.reload();
  await phase("ended");
  await page.getByRole("heading", { name: "钟停之日" }).waitFor();
  await page.locator('.seven-sheet .ending-film[data-ending=E06][data-still=true]').waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/seven-ending.png" });
  await button("重开七日局").click();
  await button("再想想").click();
  await phase("ended");
  await button("重开七日局").click();
  await button("确认").click();
  await phase("choose_location");
  assert.deepEqual((await api("view")).time, {
    day: 1,
    slot: "morning",
    slotName: "上午",
  });
  // Second seed-1 route: find the inscribed jug, repeat the accusation with that evidence.
  const archive = await page.context().newPage();
  await archive.goto(`${base}/?endings`);
  await archive.getByText('已入藏 1 / 9').waitFor();
  await archive.locator('.ending-film[data-ending=E06]').waitFor();
  await archive.getByRole('button',{name:'E07 未解锁'}).click();
  assert.equal(await archive.locator('.ending-film').count(),0);
  await archive.close();
  await api("new", { seed: 1 });
  for (let i = 0; i < 6; i++) {
    await api("choose", { loc: i % 3 === 0 ? "L3" : "L1" });
    if (i === 0) await api("observe");
    const current = await api("view"),
      ev = current.evidence.find((e) => e.pointsTo === "N04"),
      npc = current.here.find((n) => n.id !== "N04");
    for (let j = 0; npc && j < current.player.ap; j++)
      await api("talk", {
        npc: npc.id,
        kind: "free",
        about: "N04",
        text: "酒壶刻着他的名字。",
        ev: ev?.id,
      });
    v = (await api("end")).view;
  }
  assert.equal(v.phase, "assembly_vote");
  assert.equal(v.assembly.accused, "N04");
  await page.reload();
  await phase("assembly_vote");
  await button("反对").click();
  await button("确认").click();
  await phase("choose_location");
  assert.match(await page.locator(".seven-status").textContent(), /裁决/);
  assert.equal((await api("view")).time.day, 3);
  for (const seed of [1, 6]) {
    await api('new', {seed});
    await api('choose', {loc:'L4'});
    await page.setViewportSize({width:1280,height:720});
    await page.reload();
    await surface.waitFor();
    assert.equal(await button('E 翻看值班簿').isVisible(),false);
    const clickCell=async (x,y)=>{
      const pixel=await surface.evaluate((el,[x,y])=>{
        const d=el.dataset,b=el.getBoundingClientRect();
        return {x:b.x+((x+.5)*16-(+d.cameraX))*b.width/(+d.viewW),y:b.y+((y+.5)*16-(+d.cameraY))*b.height/(+d.viewH)};
      },[x,y]);
      await page.mouse.click(pixel.x,pixel.y);
    };
    await clickCell(7,8);
    await page.getByRole('button',{name:/E.*值班簿/}).click();
    await button('翻查值班簿 · 2 行动').click();
    await page.waitForFunction(()=>document.querySelector('.seven-counts')?.textContent.includes('行动 1'));
    const status=await page.locator('.seven-status').textContent();
    const checked=await api('view');
    assert.match(status,seed===1 ? /找到/ : /搜查被打断/);
    assert.equal(checked.evidence.some(e=>e.text.includes('值班簿抄页')),seed===1);
    await button('合上').click();
    await clickCell(10,10);
    await button('E 与贺铁交谈').click();
    const conversation=page.getByLabel('现场对话');await conversation.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await page.evaluate(()=>document.fonts.check('18px 镇志点阵','贺铁值班簿')));
    const art=conversation.getByRole('img',{name:'贺铁半身立绘'});
    await page.waitForFunction(() => {
      const image = document.querySelector('.seven-portrait img');
      return image?.naturalWidth === 768 && image.naturalHeight === 768;
    });
    for(const width of [1280,390]) {
      await page.setViewportSize({width,height:width===390?844:720});
      const a=await art.boundingBox(),n=await conversation.locator('.seven-name').boundingBox(),box=await conversation.boundingBox();
      assert.ok(a.width>48 && a.x+a.width<=n.x+1 && box.y>250);
      await page.screenshot({path:`test-results/seven-portrait-${width}.png`});
    }
    assert.equal((await api('view')).player.ap,1); // Walk and open have no cost.
    await conversation.getByLabel('自由对话').fill('你是怎么做巡查的？');
    await button('开口').click();
    await page.waitForFunction(()=>document.querySelector('.seven-inline')?.textContent.includes('依据'));
    await conversation.getByLabel('自由对话').fill('你核对值班簿时怎么区分亲见和传闻？');
    await button('开口').click();
    await button('看看怎么问（看后追问需 1 行动）').click();
    await conversation.getByPlaceholder('你对失钥案的判断有目击依据吗？').waitFor();
    assert.equal((await api('view')).player.ap,1);
    await button('开口').click();
    await button('确认').click();
    await page.waitForFunction(()=>document.querySelector('.seven-counts')?.textContent.includes('行动 0'));
    assert.ok((await conversation.locator('.seven-inline').textContent()).trim());
    await button('告辞').click();
  }
  assert.deepEqual(errors, []);
  console.log(
    `通过：木牌、E 选址、步行查公告、扣点、刷新、断线恢复、搜簿、21段 HTTP、终局页与重开；空跑待投票 ${votes} 次；酒壶路线 D2 晚待投票、刷新、浏览器投反对、裁决后 D3 早。`,
  );
} finally {
  model.close();
  await browser?.close();
  await Promise.all(
    children.map(async (child) => {
      if (child.exitCode === null && child.signalCode === null) {
        const end = once(child, "close");
        child.kill();
        await end;
      }
    }),
  );
  await rm(sandbox,{recursive:true,force:true});
}
