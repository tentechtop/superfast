// Chrome side panels are excluded from Playwright's page inventory. Drive only
// their rendered DOM and trusted input events; never call extension controllers.
export async function sidePanel(context, extensionID) {
  const cdp = await context.browser().newBrowserCDPSession();
  const targets = (await cdp.send("Target.getTargets")).targetInfos;
  const target = targets.find(
    (t) =>
      t.type === "page" &&
      t.url.startsWith(`chrome-extension://${extensionID}/sidepanel.html`),
  );
  if (!target) {
    await cdp.detach();
    throw new Error("Actual MetaMask side panel not open");
  }
  const { sessionId } = await cdp.send("Target.attachToTarget", {
    targetId: target.targetId,
    flatten: false,
  });
  let next = 0;
  const pending = new Map();
  cdp.on("Target.receivedMessageFromTarget", (event) => {
    if (event.sessionId !== sessionId) return;
    const m = JSON.parse(event.message),
      p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    clearTimeout(p.timer);
    m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++next,
        timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error("Side panel command timed out: " + method));
        }, 8000);
      pending.set(id, { resolve, reject, timer });
      cdp
        .send("Target.sendMessageToTarget", {
          sessionId,
          message: JSON.stringify({ id, method, params }),
        })
        .catch(reject);
    });
  const evaluate = async (expression) => {
    const f = await send("Page.getFrameTree"),
      w = await send("Page.createIsolatedWorld", {
        frameId: f.frameTree.frame.id,
        worldName: "superfast-confirmation-dom",
      });
    const r = await send("Runtime.evaluate", {
      contextId: w.executionContextId,
      returnByValue: true,
      expression,
    });
    if (r.exceptionDetails)
      throw new Error(
        "Side panel DOM operation failed: " +
          r.exceptionDetails.exception?.description,
      );
    return r.result.value;
  };
  const read = async () =>
    JSON.parse(
      await evaluate(
        `JSON.stringify({url:location.href,text:document.body.innerText.slice(-10000),buttons:[...document.querySelectorAll('button,[role=button],input[type=checkbox]')].map(e=>({text:e.textContent,aria:e.getAttribute('aria-label'),testid:e.getAttribute('data-testid'),id:e.id,disabled:e.disabled,checked:e.checked}))})`,
      ),
    );
  const click = async ({ testid, text, id, aria }) => {
    const point = await evaluate(
      `(()=>{const match=${JSON.stringify({ testid, text, id, aria })};const el=[...document.querySelectorAll('button,[role=button],input,label')].find(e=>(match.testid&&e.getAttribute('data-testid')===match.testid)||(match.id&&e.id===match.id)||(match.aria&&e.getAttribute('aria-label')===match.aria)||(match.text&&e.textContent.trim()===match.text));if(!el||el.disabled)throw new Error('Enabled UI control missing');el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`,
    );
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
    await send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      button: "left",
      clickCount: 1,
      ...point,
    });
    await send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      button: "left",
      clickCount: 1,
      ...point,
    });
  };
  const fill = async (testid, text) => {
    await click({ testid });
    await send("Input.insertText", { text });
  };
  const wait = async (predicate) => {
    const until = Date.now() + 20000;
    while (Date.now() < until) {
      const state = await read();
      if (predicate(state)) return state;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error("Expected actual side panel UI did not appear");
  };
  return { read, click, fill, evaluate, wait, close: () => cdp.detach() };
}
