#!/usr/bin/env node
/* Admin dashboard end-to-end test against the running backend.
   Usage: node tools/admin-e2e.js http://127.0.0.1:8792 "<chrome.exe>" "<profile dir>" <admin email> <admin password> */
const { spawn } = require("child_process");
const [BASE, CHROME, PROFILE, AEMAIL, APW] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
const ok = (c, m) => { if (!c) throw new Error("FAIL: " + m); passed++; console.log("  ✓ " + m); };
(async () => {
  const ch = spawn(CHROME, ["--headless=new", "--remote-debugging-port=9341", "--user-data-dir=" + PROFILE, "--no-first-run", "about:blank"], { stdio: "ignore" });
  let t; for (let i = 0; i < 40 && !t; i++) { try { t = (await (await fetch("http://127.0.0.1:9341/json/list")).json()).find((x) => x.type === "page"); } catch (e) {} if (!t) await sleep(250); }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0; const pend = new Map(), errors = [], loads = [];
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result || {}); pend.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === "Page.loadEventFired") loads.splice(0).forEach((f) => f()); });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (x) => { const r = await send("Runtime.evaluate", { expression: `(async()=>{${x}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error("eval: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value; };
  const go = async (u) => { const l = new Promise((r) => loads.push(r)); await send("Page.navigate", { url: BASE + "/" + u }); await Promise.race([l, sleep(10000)]); await sleep(400); };
  const waitFor = async (x, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`try{return !!(${x})}catch(e){return false}`)) return; await sleep(150); } throw new Error("timeout: " + x); };
  await send("Page.enable"); await send("Runtime.enable");
  const stamp = Date.now().toString(36), PEMAIL = `pat-${stamp}@example.com`;
  try {
    console.log("1. Patient journey through the backend");
    await go("index.html");
    await waitFor(`window.API && API.ready`); await ev("await API.ready");
    await waitFor(`API.mode === "server"`, 8000); ok(true, "site is in server mode");
    await ev(`await API.saveIntake({category:"skin-care",answers:{concern:"Acne and breakouts",first_name:"Pat",state:"Texas",email:"${PEMAIL}"},bmi:null,age:31,flags:["rosacea"],submittedAt:new Date().toISOString()})`);
    await ev(`await API.signup({first:"Pat",last:"Lee",email:"${PEMAIL}",password:"Patient123"})`);
    ok((await ev("return Object.keys(API.intakes())")).includes("skin-care"), "anonymous assessment claimed by the new account");
    await ev(`API.setCart({product:"acne",months:3}); await API.placeOrder({address:{line1:"1 Main St",city:"Austin",state:"Texas",zip:"78701"},consents:{terms:1,telehealth:1,renewal:1}})`);
    const order = await ev("return API.orders()[0]");
    ok(order && order.status === "review" && order.total === 39 * 3, `order ${order.id} placed at server price ($${order.total})`);
    await ev(`await API.sendMessage("Hi, is mild peeling normal?")`);
    await ev("await API.logout()"); ok((await ev("return API.me()")) === null, "patient logged out");

    console.log("2. Admin dashboard");
    await go("admin/index.html");
    await waitFor(`!document.getElementById("login").hidden`);
    ok(true, "admin shows the staff sign-in");
    await ev(`const f=document.getElementById("f-login"); f.email.value="wrong@x.com"; f.password.value="nope12345"; f.requestSubmit()`);
    await waitFor(`!document.getElementById("login-err").hidden`); ok(true, "wrong credentials rejected");
    await ev(`const f=document.getElementById("f-login"); f.email.value=${JSON.stringify(AEMAIL)}; f.password.value=${JSON.stringify(APW)}; f.requestSubmit()`);
    await waitFor(`!document.getElementById("app").hidden && document.querySelector(".ad-stat")`);
    const stats = await ev(`return [...document.querySelectorAll(".ad-stat")].map(s=>s.querySelector("small").textContent+"="+s.querySelector("b").textContent)`);
    const num = (label) => +((stats.find((x) => x.startsWith(label + "=")) || "=0").split("=")[1]);
    ok(num("Awaiting review") >= 1 && num("Unread messages") >= 1, `overview shows orders awaiting review (${num("Awaiting review")}) and unread messages (${num("Unread messages")})`);
    location: {
      await ev(`location.hash="orders"`); await waitFor(`document.querySelector("[data-order]")`);
      await ev(`document.querySelector("[data-order='${order.id}']").click()`); await waitFor(`!document.getElementById("drawer").hidden && document.querySelector("[data-to=approved]")`);
      await ev(`document.querySelector("[data-to=approved]").click()`); await waitFor(`document.getElementById("drawer").hidden`);
      ok(true, "order approved (sent to pharmacy)");
      await ev(`document.querySelector('[data-f="approved"]').click()`); await waitFor(`document.querySelector("[data-order='${order.id}']")`);
      await ev(`document.querySelector("[data-order='${order.id}']").click()`); await waitFor(`document.getElementById("trk")`);
      await ev(`document.querySelector("[data-to=shipped]").click()`); await sleep(400);
      ok(await ev(`return document.getElementById("toast").textContent.includes("tracking")`), "shipping without a tracking number is blocked");
      await ev(`document.getElementById("trk").value="9400 1000 0000 1234"; document.querySelector("[data-to=shipped]").click()`); await waitFor(`document.getElementById("drawer").hidden`);
      ok(true, "order shipped with tracking number");
    }
    await ev(`location.hash="messages"`); await waitFor(`document.querySelector("[data-t]")`);
    await ev(`[...document.querySelectorAll("[data-t]")].find(b=>b.textContent.includes("Pat Lee")).click()`); await waitFor(`document.getElementById("reply")`);
    ok(await ev(`return document.getElementById("log").textContent.includes("mild peeling")`), "admin sees the patient's message");
    await ev(`const f=document.getElementById("reply"); f.text.value="Yes, mild peeling is normal in the first weeks. Use it every other night for now."; f.requestSubmit()`);
    await waitFor(`document.getElementById("log") && document.getElementById("log").textContent.includes("every other night")`); ok(true, "admin reply sent");
    await ev(`location.hash="patients"`); await waitFor(`document.querySelector("[data-p]")`);
    await ev(`document.getElementById("pq").value="${PEMAIL}"; document.getElementById("pq").dispatchEvent(new Event("input"))`); await sleep(900);
    await ev(`document.querySelector("[data-p]").click()`); await waitFor(`document.querySelector(".answers")`);
    ok(await ev(`return document.body.textContent.includes("Acne and breakouts") && !!document.querySelector(".flag")`), "patient record shows assessment answers and safety flags");
    await ev(`location.hash="audit"`); await waitFor(`document.querySelector("tbody tr td code")`);
    ok(await ev(`return document.querySelector("tbody").textContent.includes("patient.view") && document.querySelector("tbody").textContent.includes("order.shipped")`), "audit log recorded the record view and order changes");
    await ev(`location.hash="staff"`); await waitFor(`document.getElementById("f-staff")`);
    await ev(`const f=document.getElementById("f-staff"); f.first.value="Sam"; f.last.value="Support"; f.email.value="support-${stamp}@test.local"; f.role.value="support"; f.password.value="Support123"; f.requestSubmit()`);
    await waitFor(`document.querySelector("tbody") && document.querySelector("tbody").textContent.includes("support-${stamp}")`); ok(true, "support staff account created");
    if (errors.length) throw new Error("JS errors: " + errors.join(" | "));
    ok(true, "no JS errors in the admin dashboard");
    await ev(`document.getElementById("logout").click()`); await waitFor(`!document.getElementById("login").hidden`);

    console.log("3. Patient sees the updates");
    await go("account/index.html#orders");
    await ev(`await API.login("${PEMAIL}","Patient123")`); await go("account/index.html#orders");
    await waitFor(`document.querySelector(".order .pill")`);
    ok((await ev(`return document.querySelector(".order .pill").textContent`)) === "Shipped", "patient portal shows the order as Shipped");
    ok(await ev(`return document.querySelector(".order").textContent.includes("9400 1000 0000 1234")`), "tracking number visible to the patient");
    await go("account/index.html#messages"); await waitFor(`document.getElementById("chat-log")`);
    ok(await ev(`return document.getElementById("chat-log").textContent.includes("every other night")`), "patient received the care team's reply");

    console.log("4. Roles");
    await ev(`await API.logout()`);
    const r = await ev(`const l=await fetch("../api/auth/login",{method:"POST",headers:{"Content-Type":"application/json","X-Calyra":"1"},body:JSON.stringify({email:"support-${stamp}@test.local",password:"Support123"})}); const a=await fetch("../api/admin/audit"); const o=await fetch("../api/admin/orders"); return [l.status,a.status,o.status]`);
    ok(r[0] === 200 && r[1] === 403 && r[2] === 200, `support can see orders but not the audit log (${r.join("/")})`);
    const p = await ev(`await fetch("../api/auth/logout",{method:"POST",headers:{"X-Calyra":"1"}}); await fetch("../api/auth/login",{method:"POST",headers:{"Content-Type":"application/json","X-Calyra":"1"},body:JSON.stringify({email:"${PEMAIL}",password:"Patient123"})}); return (await fetch("../api/admin/stats")).status`);
    ok(p === 403, "patients cannot reach the admin API (403)");
    console.log(`\nALL PASSED (${passed} checks)`);
  } catch (e) { console.log("\n" + e.message + `\n  (${passed} passed before this)`); process.exitCode = 1; }
  finally { ws.close(); ch.kill(); }
})();
