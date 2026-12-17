// Headless browser rendering of the actual desktop UI with synthetic public data only.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
async function main() {
  const stage = await mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-cosmos-ui-"),
  );
  const wallet = {
    id: "fixture",
    name: "本机治理钱包",
    address: "superfast1visualfixture000000000000000000000000000",
    ethereum: "0x0000000000000000000000000000000000000001",
  };
  const governor2 = "superfast1visualfixture222222222222222222222222222";
  const nodes = Array.from({ length: 4 }, (_, i) => ({
    id: "n" + i,
    name:
      "superfast 网络 · " +
      (i < 2 ? "验证者 " + (i + 1) : "普通节点 " + (i - 1)),
    home: "F:\\superfast-data\\independent-network\\node-" + i,
    ports: {
      comet: 26657 + i * 10,
      p2p: 26656 + i * 10,
      grpc: 9090 + i * 10,
      evm: 8545 + i * 10,
    },
    role: i < 2 ? "validator" : "full",
    chainId: "superfast-local-12345",
    chain: i < 3 ? "superfast-local-12345" : "",
    owned: i < 3,
    running: i < 3,
    height: i < 3 ? "128064" : "",
    peers: i < 3 ? 3 : null,
    ready: i < 3,
    logs: "Synthetic UI verification only",
    logSettings: { fileMB: 10, days: 7, totalMB: 100 },
    logDirectory: "F:\\superfast-data\\logs\\node-" + i,
  }));
  const intent = {
    kind: "release-budget",
    title: "为社区基础设施提供开发预算",
    reason: "用于建设网络监控和公开文档。此处为界面验收数据。",
    fund: "community",
    recipient: governor2,
    amount: "1200000000000000000000",
  };
  const gov = {
    nodeId: "n0",
    chainId: nodes[0].chainId,
    height: "128064",
    authority: "superfast1nh0an4aqquj3cs8hrfjnj8y7hk6pu5j4r8vl32",
    governors: [wallet.address, governor2],
    threshold: 2,
    founder: {
      beneficiary: "",
      allocation: "200000000000000000000000000",
      spent: "0",
      nonce: "0",
    },
    genesisMillis: "1700000000000",
    chainMillis: "1700000000000",
    governance: {
      version: "1",
      periods: { voting_blocks: "120000", waiting_blocks: "18000" },
      activated_height: "1",
      proposal_count: "2",
      event_count: "0",
    },
    proposals: [
      {
        id: "2",
        version: "1",
        intent,
        status: "voting",
        height: "128000",
        deadline: "248000",
        governors: [wallet.address, governor2],
        threshold: "2",
        periods: { voting_blocks: "120000", waiting_blocks: "18000" },
        votes: [],
        proposer: wallet.address,
      },
      {
        id: "1",
        version: "1",
        intent: {
          kind: "opinion",
          title: "讨论下一阶段网络建设方向",
          reason: "界面验收",
        },
        status: "passed",
        height: "100000",
        deadline: "220000",
        passed_height: "110000",
        execute_height: "128000",
        governors: [wallet.address, governor2],
        threshold: "2",
        periods: { voting_blocks: "120000", waiting_blocks: "18000" },
        votes: [
          { member: wallet.address, choice: "yes", height: "110000" },
          { member: governor2, choice: "yes", height: "110000" },
        ],
        proposer: wallet.address,
      },
    ],
    events: [],
    drafts: [],
    records: [],
    nextProposal: "0",
    nextEvent: "0",
    funds: [
      "community",
      "airdrop",
      "ecosystem",
      "network",
      "team",
      "founder",
      "operations",
      "liquidity",
    ].map((name) => ({
      name,
      allocation: "200000000000000000000000000",
      spent: "1000000000000000000000",
      nonce: "0",
    })),
  };
  const preload = join(stage, "fixture.cjs");
  const finance = {
    nodeId: "n0",
    walletId: "fixture",
    chainId: gov.chainId,
    height: "128064",
    address: wallet.address,
    ethereum: wallet.ethereum,
    balance: "1250000000000000000000",
    spendable: "1250000000000000000000",
    delegated: "500000000000000000000",
    unbondingTotal: "20000000000000000000",
    rewards: "1250000000000000000",
    commission: "250000000000000000",
    withdrawAddress: wallet.address,
    ownValidator: "superfastvaloper1fixture",
    unbondingSeconds: "604800",
    validators: [
      {
        address: "superfastvaloper1fixture",
        name: "superfast 验证者",
        status: 3,
        jailed: false,
        commission: "100000000000000000",
      },
    ],
    delegations: [
      {
        validator: "superfastvaloper1fixture",
        amount: "500000000000000000000",
        rewards: "1250000000000000000",
      },
    ],
    unbonding: [
      {
        validator: "superfastvaloper1fixture",
        amount: "20000000000000000000",
        completionTime: "2026-11-14T00:00:00Z",
      },
    ],
    records: [],
  };
  await writeFile(
    preload,
    `const {contextBridge}=require("electron");const wallet=${JSON.stringify(wallet)},nodes=${JSON.stringify(nodes)},gov=${JSON.stringify(gov)},finance=${JSON.stringify(finance)};let locked=true;const status=()=>({initialized:true,locked,wallets:locked?[]:[wallet],activeId:"fixture"});contextBridge.exposeInMainWorld("cosmos",{authStatus:async()=>status(),authUnlock:async()=>{locked=false;return status()},authLock:async()=>{locked=true;return status()},onLocked:()=>{},walletSelect:async()=>status(),profile:async()=>({version:"0.3.0-preview.11",distribution:"Windows 安装版",dataDirectory:"F:\\superfast\\data\\cosmos"}),status:async()=>({nodes,networks:[],progress:"",busy:false}),governanceState:async()=>gov,walletOverview:async()=>finance,walletHistory:async()=>({page:1,hasMore:false,items:[]}),remoteStatus:async()=>({servers:[],containers:[]}),deletePreview:async(id)=>({...nodes.find(n=>n.id===id),reason:""}),governancePrepare:async()=>({id:"fixture"}),governanceDraft:async()=>{},authCancel:async()=>{}});`,
  );
  const profile = join(stage, "browser");
  await mkdir(profile);
  const child = spawn(
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--remote-debugging-port=0",
      "--user-data-dir=" + profile,
      "about:blank",
    ],
    { windowsHide: true, stdio: "ignore" },
  );
  let ws;
  const watchdog = setTimeout(() => {
    console.error("UI acceptance timed out");
    child.kill();
    process.exitCode = 1;
  }, 45000);
  let port;
  for (let i = 0; i < 150; i++) {
    try {
      port = (
        await readFile(join(profile, "DevToolsActivePort"), "utf8")
      ).split(/\r?\n/)[0];
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  if (!port) throw new Error("Headless browser did not start");
  const targets = await (
    await fetch(`http://127.0.0.1:${port}/json/list`)
  ).json();
  ws = new WebSocket(
    targets.find((t) => t.type === "page").webSocketDebuggerUrl,
  );
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  const waiting = new Map();
  let serial = 0;
  const errors = [];
  ws.addEventListener("message", (e) => {
    const v = JSON.parse(e.data);
    if (v.id) {
      const p = waiting.get(v.id);
      waiting.delete(v.id);
      if (v.error) p.reject(new Error(JSON.stringify(v.error)));
      else p.resolve(v.result);
    }
    if (v.method === "Runtime.exceptionThrown")
      errors.push(
        v.params.exceptionDetails.exception?.description ||
          v.params.exceptionDetails.text,
      );
  });
  const command = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++serial;
      waiting.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  await command("Page.enable");
  await command("Runtime.enable");
  let mock = (await readFile(preload, "utf8"))
    .replace('const {contextBridge}=require("electron");', "")
    .replace('contextBridge.exposeInMainWorld("cosmos",', "window.cosmos=")
    .replace(/\);$/, ";");
  mock += `const initialAppearance={preset:'graphite',background:'#171717',surface:'#242424',text:'#d3d6d4',accent:'#a5c1aa'};window.cosmos.appearanceGet=async()=>({appearance:JSON.parse(sessionStorage.getItem('appearance')||'null')||initialAppearance,warning:''});window.cosmos.appearanceSave=async(value)=>{sessionStorage.setItem('appearance',JSON.stringify(value));return {appearance:value,warning:''}};`;
  mock += `window.cosmos.savePorts=async({id,ports,rest})=>{const n=nodes.find(n=>n.id===id);n.ports=ports;n.rest=rest};`;
  mock += `window.cosmos.status=async()=>({nodes,networks:[],nodeGroups:[{key:'genesis:'+'a'.repeat(64),name:'superfast 测试网络',kind:'本地开发网',chainId:'superfast-local-12345',genesisSHA256:'a'.repeat(64),verified:true,nodeIds:nodes.map(n=>n.id)}],progress:'',busy:false});`;
  await command("Page.addScriptToEvaluateOnNewDocument", {
    source: "(()=>{" + mock + "})()",
  });
  const run = async (expression) => {
    const result = await command("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description ||
          result.exceptionDetails.text,
      );
    return result.result.value;
  };
  const settle = () => new Promise((r) => setTimeout(r, 180));
  async function capture(name) {
    await settle();
    const r = await command("Page.captureScreenshot", { format: "png" });
    await writeFile(join(stage, name + ".png"), Buffer.from(r.data, "base64"));
  }
  try {
    await command("Emulation.setDeviceMetricsOverride", {
      width: 1500,
      height: 980,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await command("Page.navigate", {
      url: pathToFileURL(resolve("desktop/cosmos/index.html")).href,
    });
    await settle();
    await capture("unlock");
    await run(
      `document.getElementById('unlock-password').value='fixture-password';document.getElementById('unlock-form').requestSubmit();`,
    );
    await settle();
    assert.equal(await run("window.cosmosUnlocked"), true);
    await capture("nodes");
    await run(`document.querySelector('[data-view="remote"]').click();`);
    await settle();
    assert.equal(await run(`document.getElementById('remote-empty').hidden`), false);
    assert.equal(await run(`document.getElementById('remote-target-card').hidden`), true);
    assert.equal(await run(`document.getElementById('remote-container-card').hidden`), true);
    await capture("remote-empty");
    await run(
      `document.querySelector('[data-view="settings"]').click();document.getElementById('tab-appearance').click();document.querySelector('[data-view="node"]').click();Array.from(document.querySelectorAll('[data-node-id="n0"] button')).find(b=>b.textContent==='端口与 REST').click();`,
    );
    assert.deepEqual(
      await run(
        `({tab:document.getElementById('tab-ports').getAttribute('aria-selected'),node:document.getElementById('settings-node').value,ports:['evm','comet','grpc','p2p'].map(id=>document.getElementById(id).value),readonly:document.getElementById('grpc').readOnly,restLocked:document.getElementById('rest-enabled').disabled})`,
      ),
      {
        tab: "true",
        node: "n0",
        ports: ["8545", "26657", "9090", "26656"],
        readonly: true,
        restLocked: true,
      },
    );
    assert.match(
      await run(`document.getElementById('rest-switch-help').textContent`),
      /运行中.*先停止/,
    );
    assert.equal(
      await run(
        `getComputedStyle(document.getElementById('rest-enabled')).padding`,
      ),
      "0px",
    );
    await capture("ports-running");
    await run(
      `document.querySelector('[data-view="node"]').click();Array.from(document.querySelectorAll('[data-node-id="n3"] button')).find(b=>b.textContent==='端口与 REST').click();document.querySelector('label[for="rest-enabled"]').click();`,
    );
    assert.equal(
      await run(`document.getElementById('rest-enabled').checked`),
      true,
    );
    assert.match(
      await run(`document.getElementById('rest-switch-help').textContent`),
      /下次启动/,
    );
    assert.equal(
      await run(`document.getElementById('rest-port').value`),
      "1317",
    );
    await run(
      `document.getElementById('rest-port').value='9090';document.getElementById('rest-port').dispatchEvent(new Event('input',{bubbles:true}));`,
    );
    assert.equal(
      await run(`document.getElementById('save-ports').disabled`),
      true,
    );
    assert.match(
      await run(`document.getElementById('ports-error').textContent`),
      /端口/,
    );
    await run(
      `document.getElementById('rest-port').value='18432';document.getElementById('rest-port').dispatchEvent(new Event('input',{bubbles:true}));`,
    );
    assert.equal(
      await run(`document.getElementById('save-ports').disabled`),
      false,
    );
    await capture("ports-rest-ready");
    await run(`document.getElementById('ports-form').requestSubmit()`);
    await settle();
    assert.deepEqual(
      await run(
        `window.cosmos.status().then(s=>s.nodes.find(n=>n.id==='n3').rest)`,
      ),
      { enabled: true, port: 18432 },
    );
    await run(
      `document.querySelector('[data-view="node"]').click();Array.from(document.querySelectorAll('[data-node-id="n3"] button')).find(b=>b.textContent==='端口与 REST').click();`,
    );
    assert.equal(
      await run(
        `document.getElementById('rest-enabled').checked && document.getElementById('rest-port').value==='18432'`,
      ),
      true,
    );
    for (const width of [760, 506]) {
      await command("Emulation.setDeviceMetricsOverride", {
        width,
        height: 980,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await capture(`ports-rest-${width}`);
      assert.equal(
        await run(
          `document.documentElement.scrollWidth <= document.documentElement.clientWidth`,
        ),
        true,
        `ports page overflows at ${width}px`,
      );
    }
    await command("Emulation.setDeviceMetricsOverride", {
      width: 1500,
      height: 980,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await run(`document.getElementById('wallet-nav').click()`);
    await settle();
    await capture("wallet-assets");
    await run(
      `Array.from(document.querySelectorAll('#wallet-finance button')).find(b=>b.textContent==='质押与委托').click()`,
    );
    await capture("wallet-staking");
    await run(`document.getElementById('earnings-nav').click()`);
    await settle();
    await capture("earnings");
    await run(
      `document.getElementById('mode').value='founder';document.getElementById('mode').dispatchEvent(new Event('change'));document.getElementById('founder-nav').click();`,
    );
    await settle();
    assert.equal(await run(`document.getElementById('empty-networks').hidden`), false);
    await capture("network-empty");
    await run(`document.getElementById('governance-nav').click();`);
    await settle();
    await run(`document.querySelector('[data-gov-tab="proposals"]').click()`);
    await capture("governance");
    await run(`document.querySelector('[data-gov-tab="funds"]').click()`);
    await capture("funds");
    await run(`document.querySelector('[data-gov-tab="members"]').click()`);
    await capture("members");
    await run(
      `document.querySelector('[data-gov-tab="proposals"]').click();Array.from(document.querySelectorAll('#page-governance button')).find(b=>b.textContent==='查看提案').click();`,
    );
    await capture("proposal");
    await run(
      `document.getElementById('proposal-details').close();window.openNodeDelete('n3');`,
    );
    await capture("delete");
    await run(`document.getElementById('delete-dialog').close()`);
    const checks = [];
    for (const [width, zoom] of [
      [1500, 1],
      [1000, 1.25],
      [760, 1],
      [760, 1.5],
    ]) {
      await command("Emulation.setDeviceMetricsOverride", {
        width: Math.floor(width / zoom),
        height: Math.floor(980 / zoom),
        deviceScaleFactor: zoom,
        mobile: false,
      });
      await settle();
      checks.push(
        await run(
          `({width:innerWidth,zoom:${zoom},scroll:document.documentElement.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth+1})`,
        ),
      );
      await capture(`governance-${width}-${zoom}`);
      await run(`document.getElementById('wallet-nav').click()`);
      await settle();
      checks.push(
        await run(
          `({page:'wallets',width:innerWidth,zoom:${zoom},scroll:document.documentElement.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth+1})`,
        ),
      );
      await capture(`wallet-${width}-${zoom}`);
      await run(`document.getElementById('governance-nav').click()`);
      await settle();
    }
    assert.ok(
      checks.every((c) => !c.overflow),
      JSON.stringify(checks),
    );
    await command("Emulation.setDeviceMetricsOverride", {
      width: 1500,
      height: 980,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await run(
      `document.querySelector('[data-view="settings"]').click();document.getElementById('tab-appearance').click();`,
    );
    await settle();
    assert.equal(
      await run(`getComputedStyle(document.body).backgroundColor`),
      "rgb(23, 23, 23)",
    );
    assert.equal(
      await run(`document.getElementById('settings-picker').hidden`),
      true,
    );
    await capture("appearance-dark");
    await run(
      `document.querySelector('[data-appearance-preset="soft-dark"]').click()`,
    );
    assert.equal(
      await run(`getComputedStyle(document.body).backgroundColor`),
      "rgb(36, 40, 39)",
    );
    await run(
      `const accent=document.getElementById('appearance-accent');accent.value='#b1c9b5';accent.dispatchEvent(new Event('input',{bubbles:true}));`,
    );
    assert.equal(
      await run(
        `getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()`,
      ),
      "#b1c9b5",
    );
    assert.equal(
      await run(
        `document.querySelectorAll('[data-appearance-preset][aria-pressed="true"]').length`,
      ),
      0,
    );
    await run(`document.getElementById('appearance-cancel').click()`);
    assert.equal(
      await run(`getComputedStyle(document.body).backgroundColor`),
      "rgb(23, 23, 23)",
    );
    await run(
      `document.querySelector('[data-appearance-preset="soft-light"]').click()`,
    );
    await settle();
    assert.equal(
      await run(`getComputedStyle(document.body).backgroundColor`),
      "rgb(228, 231, 220)",
    );
    await capture("appearance-light");
    await run(`document.querySelector('[data-view="node"]').click()`);
    await capture("nodes-light");
    await run(`window.openNodeDelete('n3')`);
    await capture("delete-light");
    await run(
      `document.getElementById('delete-dialog').close();document.getElementById('governance-nav').click();`,
    );
    await settle();
    await capture("governance-light");
    await run(
      `document.querySelector('[data-view="settings"]').click();document.getElementById('tab-appearance').click();`,
    );
    await run(
      `const input=document.getElementById('appearance-text');input.value='#f2f2e9';input.dispatchEvent(new Event('input',{bubbles:true}));`,
    );
    assert.equal(
      await run(`document.getElementById('appearance-error').hidden`),
      false,
    );
    assert.equal(
      await run(`document.getElementById('appearance-save').disabled`),
      true,
    );
    assert.equal(
      await run(
        `getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()`,
      ),
      "#303832",
    );
    await run(
      `document.querySelector('[data-appearance-preset="soft-light"]').click();document.getElementById('appearance-form').requestSubmit();`,
    );
    await settle();
    assert.equal(
      await run(`document.getElementById('appearance-save').disabled`),
      true,
    );
    await run(`document.getElementById('appearance-default').click()`);
    assert.equal(
      await run(`getComputedStyle(document.body).backgroundColor`),
      "rgb(23, 23, 23)",
    );
    await run(`document.getElementById('appearance-cancel').click()`);
    assert.equal(
      await run(`getComputedStyle(document.body).backgroundColor`),
      "rgb(228, 231, 220)",
    );
    await run(
      `window.cosmos.status=async()=>({nodes:[],networks:[],nodeGroups:[],progress:'',busy:false});document.getElementById('earnings-nav').click();`,
    );
    await settle();
    assert.equal(
      await run(`document.querySelector('#earnings-finance > select') === null`),
      true,
    );
    assert.equal(
      await run(`document.querySelector('#earnings-finance .finance-empty h3')?.textContent`),
      "还没有可查询的节点",
    );
    await capture("earnings-empty");
    await run(`document.querySelector('[data-view="logs"]').click();`);
    await new Promise((resolve) => setTimeout(resolve, 2300));
    assert.equal(await run(`document.getElementById('logs-empty').hidden`), false);
    assert.equal(await run(`document.getElementById('log-toolbar').hidden`), true);
    await capture("logs-empty");
    await run(`document.getElementById('governance-nav').click();`);
    await settle();
    assert.equal(
      await run(`document.querySelector('#page-governance .governance-empty')?.hidden`),
      false,
    );
    assert.equal(
      await run(`document.querySelector('#page-governance .governance-tabs')?.hidden`),
      true,
    );
    await capture("governance-empty");
    await run(`document.querySelector('[data-view="settings"]').click();document.getElementById('tab-ports').click();`);
    await settle();
    assert.equal(await run(`document.getElementById('no-settings-node').hidden`), false);
    assert.equal(await run(`document.getElementById('ports-form').hidden`), true);
    await capture("settings-empty");
    await command("Emulation.setDeviceMetricsOverride", {
      width: 506,
      height: 653,
      deviceScaleFactor: 1.5,
      mobile: false,
    });
    await settle();
    const appearanceCheck = await run(
      `({page:'appearance',width:innerWidth,zoom:1.5,scroll:document.documentElement.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth+1})`,
    );
    checks.push(appearanceCheck);
    assert.equal(
      appearanceCheck.overflow,
      false,
      JSON.stringify(appearanceCheck),
    );
    await capture("appearance-narrow");
    await command("Page.reload");
    await settle();
    assert.equal(
      await run(`getComputedStyle(document.body).backgroundColor`),
      "rgb(228, 231, 220)",
    );
    assert.equal(
      await run(`document.documentElement.dataset.appearanceScheme`),
      "light",
    );
    assert.deepEqual(errors, []);
    await writeFile(
      join(stage, "verification.json"),
      JSON.stringify(
        {
          kind: "offscreen-renderer-synthetic",
          checks,
          errors,
          files: [
            "unlock",
            "nodes",
            "governance",
            "funds",
            "members",
            "proposal",
            "delete",
            "wallet-assets",
            "wallet-staking",
            "earnings",
            "appearance-dark",
            "appearance-light",
            "nodes-light",
            "delete-light",
            "governance-light",
            "appearance-narrow",
          ],
        },
        null,
        2,
      ),
    );
    console.log(JSON.stringify({ stage, checks, errors }));
  } catch (error) {
    console.error(
      JSON.stringify({
        errors,
        finance: await run(
          "document.getElementById('wallet-finance').textContent",
        ),
        loaded: await run(
          "!!document.getElementById('wallet-transaction-dialog')",
        ),
      }),
    );
    throw error;
  } finally {
    clearTimeout(watchdog);
    await command("Browser.close").catch(() => {});
    ws.close();
  }
}
void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
