#!/usr/bin/env node
/* Full-page screenshots over CDP. Usage: node tools/shots.js <base> <chrome> <profile> <outdir> <width> page1 page2 ...
   A page named "@portal" seeds a demo account first. Reveal animations are forced visible. */
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path");
const [BASE, CHROME, PROFILE, OUT, WIDTH, ...PAGES] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=9334", `--user-data-dir=${PROFILE}`, "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
  let t; for (let i = 0; i < 40 && !t; i++) { try { t = (await (await fetch("http://127.0.0.1:9334/json/list")).json()).find((x) => x.type === "page"); } catch (e) {} if (!t) await sleep(250); }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0; const pend = new Map(), loads = [];
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result || {}); pend.delete(m.id); } if (m.method === "Page.loadEventFired") loads.splice(0).forEach((f) => f()); });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = (x) => send("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true });
  await send("Page.enable");
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }); // stills: no running animations
  const w = +WIDTH, mobile = w < 600;
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: mobile ? 800 : 900, deviceScaleFactor: 1, mobile });
  const go = async (u) => { console.error("nav", u); const l = new Promise((r) => loads.push(r)); await send("Page.navigate", { url: BASE + "/" + u }); await Promise.race([l, sleep(15000).then(() => console.error("load event timeout", u))]); await sleep(700); };
  for (const p of PAGES) {
    let page = p;
    if (p === "@portal") {
      await go("index.html");
      await ev(`(async()=>{localStorage.clear();
        API.saveIntake({category:"weight-loss",answers:{first_name:"Jordan",weight:"230",state:"Texas"},bmi:34,age:38,submittedAt:new Date().toISOString(),flags:[]});
        await API.signup({first:"Jordan",last:"Lee",email:"jordan@example.com",password:"Demo12345"});
        API.setCart({product:"semaglutide",months:3});
        await API.placeOrder({address:{line1:"1 Demo St",city:"Austin",state:"Texas",zip:"78701"},consents:{terms:1,telehealth:1,renewal:1}});
        API.previewAdvance(); API.previewAdvance();
        await API.addCheckin({date:"2026-10-20",weight:230}); await API.addCheckin({date:"2026-11-10",weight:226}); await API.addCheckin({date:"2026-11-28",weight:222.5});})()`);
      page = "account/index.html";
    }
    await go(page);
    await ev(`document.querySelectorAll(".reveal").forEach(e=>e.classList.add("in")); document.querySelectorAll(".bar i[data-w]").forEach(i=>i.style.width=i.dataset.w+"%")`);
    await sleep(300);
    const { result } = await ev(`Math.min(document.documentElement.scrollHeight, 16000)`);
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: result.value, deviceScaleFactor: 1, mobile });
    await ev(`Promise.race([Promise.all([...document.images].map(i=>{i.loading="eager";return i.complete?1:new Promise(r=>{i.onload=i.onerror=r})})), new Promise(r=>setTimeout(r,5000))])`);
    await sleep(500);
    const name = (p === "@portal" ? "portal" : p.replace(/[\/?=#]/g, "_").replace(/\.html/, "")) + `-${w}.png`;
    if (result.value <= 6000) {
      const shot = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(OUT, name), Buffer.from(shot.data, "base64"));
    } else { // very tall pages hang a single capture: save 3000px parts instead
      for (let y = 0, n = 1; y < result.value; y += 3000, n++) {
        const shot = await send("Page.captureScreenshot", { format: "png", clip: { x: 0, y, width: w, height: Math.min(3000, result.value - y), scale: 1 } });
        fs.writeFileSync(path.join(OUT, name.replace(".png", `-part${n}.png`)), Buffer.from(shot.data, "base64"));
      }
    }
    console.log("saved", name, result.value + "px");
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: mobile ? 800 : 900, deviceScaleFactor: 1, mobile });
  }
  ws.close(); chrome.kill();
})();
