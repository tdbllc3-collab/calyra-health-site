#!/usr/bin/env node
/* End-to-end test over the Chrome DevTools Protocol. No npm packages (Node 22+ has WebSocket).
   Usage: serve site/ on a port, then:  node tools/e2e.js http://127.0.0.1:8791 "<chrome.exe>" "<profile dir without spaces>"
   Exits non-zero on the first failed check. */
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path");
const BASE = process.argv[2] || "http://127.0.0.1:8791";
const CHROME = process.argv[3] || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PROFILE = process.argv[4];
const PORT = 9333;
const PREFIX = new URL(BASE).pathname.replace(/\/$/, ""); // e.g. "/calyra-health-site" on GitHub Pages
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(new URL(BASE).hostname);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
const ok = (cond, msg) => { if (!cond) throw new Error("FAIL: " + msg); passed++; console.log("  ✓ " + msg); };

(async () => {
  const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, "--no-first-run", "--window-size=1280,900", "about:blank"], { stdio: "ignore" });
  let target;
  for (let i = 0; i < 40 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === "page"); } catch (e) {} if (!target) await sleep(250); }
  if (!target) throw new Error("Chrome did not start");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0; const pending = new Map(); const errors = []; const waiters = [];
  ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value || a.description).join(" "));
    if (m.method === "Page.loadEventFired") waiters.splice(0).forEach((w) => w());
  });
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  await send("Page.enable"); await send("Runtime.enable"); await send("DOM.enable");
  const loaded = () => new Promise((r) => waiters.push(r));
  async function go(url) {
    const [p, h] = url.split("#");
    let here = ""; try { here = await ev("return location.pathname"); } catch (e) {}
    if (h !== undefined && here === PREFIX + "/" + p) { await ev(`location.hash = ${JSON.stringify("#" + h)}`); await sleep(250); return; } // same document: no load event
    const l = loaded(); await send("Page.navigate", { url: BASE + "/" + url }); await l; await sleep(150);
  }
  async function ev(expr) {
    const r = await send("Runtime.evaluate", { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error("eval error: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + "\n  in: " + expr.slice(0, 160));
    return r.result.value;
  }
  const url = () => ev("return location.pathname + location.search");
  async function waitFor(expr, ms = 4000) { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(`try{return !!(${expr})}catch(e){return false}`)) return true; await sleep(100); } throw new Error("timeout waiting for " + expr); }
  async function waitNav(pathPart, ms = 5000) { const t = Date.now(); while (Date.now() - t < ms) { try { if ((await url()).startsWith(PREFIX + "/" + pathPart) && (await ev("return document.readyState")) === "complete") { await sleep(200); return; } } catch (e) {} await sleep(150); } throw new Error("timeout waiting for navigation to " + pathPart + " (at " + (await url()) + ")"); }
  const noErrors = (where) => { ok(errors.length === 0, `no JS errors on ${where}${errors.length ? ": " + errors.join(" | ") : ""}`); errors.length = 0; };

  /* in-page quiz driver: answers the current step, then submits */
  const DRIVER = `
    window.__answer = (map) => {
      const f = document.getElementById("quiz");
      for (const [k, v] of Object.entries(map)) {
        const els = [...f.querySelectorAll('[name="' + k + '"]')];
        if (!els.length) throw new Error("no field " + k + " on step: " + document.querySelector(".q-title")?.textContent);
        if (els[0].type === "radio") { const el = els.find((e) => e.value === v); if (!el) throw new Error("no option " + v + " for " + k); el.checked = true; el.dispatchEvent(new Event("change", { bubbles: true })); }
        else if (els[0].type === "checkbox" && k !== "consent") { (Array.isArray(v) ? v : [v]).forEach((val) => { const el = els.find((e) => e.value === val); if (!el) throw new Error("no option " + val); el.checked = true; el.dispatchEvent(new Event("change", { bubbles: true })); }); }
        else if (els[0].type === "checkbox") { els[0].checked = !!v; els[0].dispatchEvent(new Event("change", { bubbles: true })); }
        else { els[0].value = v; els[0].dispatchEvent(new Event("input", { bubbles: true })); els[0].dispatchEvent(new Event("change", { bubbles: true })); }
      }
    };`;
  async function step(map, opts = {}) {
    await ev(DRIVER + `__answer(${JSON.stringify(map)});`);
    if (!opts.auto) await ev(`document.getElementById("quiz").requestSubmit()`);
    await sleep(opts.auto ? 450 : 150);
  }
  const title = () => ev(`return document.querySelector(".q-title")?.textContent || ""`);
  const contact = { first_name: "Test", last_name: "Patient", email: "test@example.com", phone: "5550100000", consent: true };

  try {
    /* ---------- 1. every page loads without errors ---------- */
    console.log("\n1. Every page loads");
    await go("index.html"); await ev("localStorage.clear()");
    const pages = fs.readdirSync(path.join(__dirname, "..", "site"), { recursive: true }).filter((p) => p.endsWith(".html")).map((p) => p.split(path.sep).join("/"));
    for (const p of pages) {
      await go(p);
      const t = await ev("return document.title");
      ok(t && !/undefined|\{\{/.test(t), `${p} → "${t}"`);
      const tbd = await ev(`return [...document.querySelectorAll("[data-price]")].filter(e=>e.textContent==="TBD").map(e=>e.dataset.price)`);
      ok(tbd.length === 0, `${p}: all prices filled${tbd.length ? " (missing " + tbd.join(",") + ")" : ""}`);
      noErrors(p);
    }

    /* ---------- 2. quiz chooser ---------- */
    console.log("\n2. Quiz chooser");
    await go("quiz.html");
    ok((await ev(`return document.querySelectorAll(".cat-choice").length`)) === 4, "chooser lists 4 categories");
    ok(await ev(`return document.querySelector('.cat-choice[href="peptides/index.html"]')?.textContent.includes("Coming soon")`), "peptides marked coming soon");

    /* ---------- 3. disqualification paths ---------- */
    console.log("\n3. Disqualification paths");
    await go("quiz.html?c=weight-loss"); await ev("localStorage.clear()"); await go("quiz.html?c=weight-loss");
    await step({ goal: "21–50 lbs" }, { auto: true });
    await step({ height_ft: "5", height_in: "9", weight: "160", goal_weight: "150" });
    await step({}); // info
    await step({ sex: "Male", dob_m: "4", dob_d: "12", dob_y: "1985" });
    await step({ exclusions: ["None of these"] });
    await step({ conditions: ["None of these"] });
    ok((await title()).includes("isn't the right fit"), "weight loss: BMI 23.6 is disqualified");
    await go("quiz.html?c=mens-health"); await step({ ed_goal: "Both" }, { auto: true });
    await step({ sex: "Male", dob_m: "1", dob_d: "2", dob_y: "1970" });
    await step({ ed_freq: "Sometimes", ed_onset: "Gradually", ed_morning: "Sometimes" });
    await step({ ed_heart: ["None of these"] });
    await step({ ed_meds: ['Nitrates (nitroglycerin, isosorbide) or "poppers"'] });
    ok((await title()).includes("isn't safe"), "men's health: nitrates are disqualified");
    await go("quiz.html?c=skin-care"); await ev("localStorage.clear()"); await go("quiz.html?c=skin-care");
    await step({ concern: "Acne and breakouts" }, { auto: true });
    await step({ skin_type: "Oily", retinoid: "No" });
    await step({ sex: "Male", dob_m: "6", dob_d: "6", dob_y: "1995" });
    await step({ skin_history: ["Skin cancer on the face (current or past)"] });
    ok((await title()).includes("isn't the right fit"), "skin care: facial skin cancer is disqualified");
    noErrors("DQ paths");

    /* ---------- 4. weight loss happy path → checkout → order ---------- */
    console.log("\n4. Weight loss: quiz → plan → checkout → order");
    await ev("localStorage.clear()"); await go("quiz.html?c=weight-loss");
    await step({ goal: "21–50 lbs" }, { auto: true });
    await step({ height_ft: "5", height_in: "9", weight: "230", goal_weight: "190" });
    ok((await title()).includes("lose 40 lbs"), "reference screen shows goal");
    await step({});
    await step({ sex: "Female", dob_m: "3", dob_d: "14", dob_y: "1988" });
    await step({ pregnancy: ["None of these"] });
    await step({ exclusions: ["None of these"] });
    await step({ conditions: ["High blood pressure"] });
    await step({ glp_history: "No, never" });
    await step({ rx: "No", allergy: "No" });
    await step({ bp: "120–139 / 80–89", hr: "60–100 bpm" });
    await step({ state: "Texas" });
    await step(contact);
    await waitNav("results.html");
    ok((await ev(`return document.getElementById("hello").textContent`)) === "Test, your options are ready.", "plan page greets by name");
    ok((await ev(`return document.querySelectorAll("#meds .med").length`)) === 3, "3 weight loss options shown");
    await ev(`document.querySelector('input[name=term][value="6"]').click()`);
    ok((await ev(`return document.getElementById("s-total").textContent`)) === "$954", "6-month semaglutide total = $954");
    await ev(`document.getElementById("checkout").click()`);
    await waitNav("checkout.html");
    ok(await ev(`return document.getElementById("ship-block").classList.contains("locked")`), "shipping locked before sign-in");
    await ev(`document.getElementById("su-pw").value="weak"; document.getElementById("f-signup").requestSubmit()`);
    await waitFor(`document.querySelector("#f-signup .form-error:not([hidden])")`);
    ok(true, "weak password rejected");
    await ev(`document.getElementById("su-pw").value="Testpass123"; document.getElementById("f-signup").requestSubmit()`);
    await waitFor(`!document.getElementById("acct-done").hidden`);
    ok((await ev(`return document.getElementById("sh-state").value`)) === "Texas", "account created; state carried from assessment");
    await ev(`document.getElementById("f-pay").requestSubmit()`);
    await waitFor(`document.querySelector("#f-pay .form-error:not([hidden])")`);
    ok(true, "order blocked without address/consents");
    await ev(`const s=(id,v)=>document.getElementById(id).value=v; s("sh-line1","1 Test St"); s("sh-city","Austin"); s("sh-zip","78701"); s("sh-phone","5550100000");
      document.querySelectorAll("#f-pay input[type=checkbox]").forEach(c=>c.checked=true); document.getElementById("f-pay").requestSubmit()`);
    await waitNav("order-confirmed.html");
    ok((await ev(`return document.getElementById("o-med").textContent`)) === "Semaglutide", "order confirmed for Semaglutide");
    noErrors("weight loss funnel");

    /* ---------- 5. men's health happy path (logged in, prefilled) ---------- */
    console.log("\n5. Men's health: quiz → order (logged in)");
    await go("quiz.html?c=mens-health");
    await step({ ed_goal: "Being ready any time (daily option)" }, { auto: true });
    await step({ sex: "Male", dob_m: "1", dob_d: "2", dob_y: "1975" });
    await step({ ed_freq: "Sometimes", ed_onset: "Gradually", ed_morning: "Yes" });
    await step({ ed_heart: ["None of these"] });
    await step({ ed_meds: ["None of these"] });
    await step({ ed_exertion: "Yes", bp: "Under 120/80" });
    await step({ rx: "No", allergy: "No" });
    await step({ state: "Texas" });
    ok((await ev(`return document.querySelector('[name=email]').value`)) === "test@example.com", "contact step prefilled from account");
    await step({ consent: true });
    await waitNav("results.html?c=mens-health");
    ok((await ev(`return document.querySelector('input[name=med]:checked').value`)) === "tadalafil-daily", "daily goal preselects daily tadalafil");
    await ev(`document.getElementById("checkout").click()`); await waitNav("checkout.html");
    await waitFor(`!document.getElementById("acct-done").hidden`);
    ok((await ev(`return document.getElementById("sh-line1").value`)) === "1 Test St", "saved address prefilled");
    await ev(`document.querySelectorAll("#f-pay input[type=checkbox]").forEach(c=>c.checked=true); document.getElementById("f-pay").requestSubmit()`);
    await waitNav("order-confirmed.html");
    ok((await ev(`return document.getElementById("o-med").textContent`)) === "Daily Tadalafil", "second order placed");
    noErrors("men's health funnel");

    /* ---------- 6. skin care with a photo upload ---------- */
    console.log("\n6. Skin care: quiz with photo upload");
    await go("quiz.html?c=skin-care");
    await step({ concern: "Dark spots or melasma" }, { auto: true });
    await step({ skin_type: "Combination", retinoid: "No" });
    await step({ sex: "Female", dob_m: "2", dob_d: "2", dob_y: "1990" });
    await step({ skin_pregnancy: ["None of these"] });
    await step({ skin_history: ["Rosacea"] });
    await ev(`document.getElementById("quiz").requestSubmit()`); await sleep(150);
    ok(await ev(`return !!document.querySelector('.q-field.invalid[data-key="photo_front"]')`), "front photo required");
    const png = path.join(PROFILE, "face.png"); fs.writeFileSync(png, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
    const doc = await send("DOM.getDocument"); const { nodeId } = await send("DOM.querySelector", { nodeId: doc.root.nodeId, selector: 'input[name="photo_front"]' });
    await send("DOM.setFileInputFiles", { nodeId, files: [png] }); await sleep(200);
    ok((await ev(`return document.querySelector('.photo-drop .photo-name').textContent`)).includes("face.png"), "photo attached");
    await ev(`document.getElementById("quiz").requestSubmit()`); await sleep(150);
    await step({ rx: "No", allergy: "No" });
    await step({ state: "Texas" });
    await step({ consent: true });
    await waitNav("results.html?c=skin-care");
    ok((await ev(`return document.querySelector('input[name=med]:checked').value`)) === "dark-spots", "dark spot concern preselects Dark Spot Formula");
    ok((await ev(`return document.querySelectorAll("#meds .med").length`)) === 9, "skin plan page offers all 9 skin treatments");
    await go("results.html?c=skin-care&p=tazarotene");
    ok((await ev(`return document.querySelector('input[name=med]:checked').value`)) === "tazarotene", "starting from a product page preselects that product");
    noErrors("skin funnel");

    /* ---------- 7. portal ---------- */
    console.log("\n7. Patient portal");
    await go("account/index.html");
    ok((await ev(`return document.querySelector(".p-h1").textContent`)) === "Hi, Test", "overview greets patient");
    ok(await ev(`return document.body.textContent.includes("Skin Care assessment is complete")`), "unpaid skin assessment prompts plan choice");
    await go("account/index.html#orders");
    ok((await ev(`return document.querySelectorAll(".order").length`)) === 2, "2 orders listed");
    const MODE = await ev("return API.mode");
    if (LOCAL && MODE === "preview") {
      await ev(`document.querySelector("[data-advance]").click()`); await sleep(200);
      ok((await ev(`return document.querySelector(".order .pill").textContent`)) === "Prescribed", "simulate next step moves order to Prescribed");
    } else ok(await ev(`return !document.querySelector("[data-advance]")`), `preview-only 'simulate next step' is hidden (${MODE} mode)`);
    await go("account/index.html#messages");
    await ev(`document.getElementById("msg-text").value="Is nausea normal in week one?"; document.getElementById("f-msg").requestSubmit()`);
    await waitFor(`[...document.querySelectorAll(".msg.me")].some(m=>m.textContent.includes("nausea normal"))`);
    ok(true, "message sent and shown");
    await go("account/index.html#checkins");
    await ev(`const f=document.getElementById("f-ck"); f.date.value="2026-11-01"; f.weight.value="230"; f.requestSubmit()`);
    await waitFor(`document.querySelectorAll(".ck-list li").length===1`);
    await ev(`const f=document.getElementById("f-ck"); f.date.value="2026-11-29"; f.weight.value="224.5"; f.querySelector('[value="Nausea"]').checked=true; f.severity.value="mild"; f.requestSubmit()`);
    await waitFor(`document.querySelector("svg.chart")`);
    ok((await ev(`return document.querySelectorAll(".ck-list li").length`)) === 2, "2 check-ins saved, chart drawn");
    await ev(`const f=document.getElementById("f-ck"); f.date.value="2030-01-01"; f.requestSubmit()`);
    await waitFor(`document.querySelector("#f-ck .form-error:not([hidden])")`);
    ok(true, "future-dated check-in rejected");
    await go("account/index.html#plans");
    ok((await ev(`return document.querySelectorAll(".sub").length`)) === 2, "2 plans listed");
    await ev(`document.querySelector('.sub[data-cat="weight-loss"] [data-act="pause"]').click()`);
    await waitFor(`document.querySelector('.sub[data-cat="weight-loss"] .pill').textContent==="Paused"`);
    ok(true, "plan paused");
    await ev(`document.querySelector('.sub[data-cat="weight-loss"] [data-act="resume"]').click()`);
    await waitFor(`document.querySelector('.sub[data-cat="weight-loss"] .pill').textContent==="Active"`);
    ok(true, "plan resumed");
    await ev(`const c=document.querySelector('.sub[data-cat="weight-loss"]'); c.querySelector('[data-act="show-change"]').click(); const f=c.querySelector('[data-form="change"]'); f.product.value="tirzepatide"; f.months.value="3"; f.requestSubmit()`);
    await waitFor(`document.querySelector('.sub[data-cat="weight-loss"]').textContent.includes("From next renewal")`);
    ok(true, "plan change scheduled");
    await ev(`const c=document.querySelector('.sub[data-cat="mens-health"]'); c.querySelector('[data-act="show-cancel"]').click(); const f=c.querySelector('[data-form="cancel"]'); f.reason.value="Too expensive"; f.requestSubmit()`);
    await waitFor(`document.querySelector('.sub[data-cat="mens-health"] .pill').textContent==="Cancelled"`);
    ok(true, "plan cancelled");
    await ev(`document.querySelector('.sub[data-cat="mens-health"] [data-act="reactivate"]').click()`);
    await waitFor(`document.querySelector('.sub[data-cat="mens-health"] .pill').textContent==="Active"`);
    ok(true, "plan reactivated");
    await go("account/index.html#profile");
    await ev(`const f=document.getElementById("f-profile"); f.first.value="Tess"; f.requestSubmit()`);
    await waitFor(`document.getElementById("pu-name").textContent.startsWith("Tess")`);
    ok(true, "profile name updated");
    await ev(`const f=document.getElementById("f-pw"); f.old.value="wrongpass1"; f.new.value="Newpass456"; f.requestSubmit()`);
    await waitFor(`document.querySelector("#f-pw .form-error:not([hidden])")`);
    ok(true, "wrong current password rejected");
    await ev(`const f=document.getElementById("f-pw"); f.old.value="Testpass123"; f.new.value="Newpass456"; f.requestSubmit()`);
    await sleep(500);
    noErrors("portal");

    /* ---------- 8. auth ---------- */
    console.log("\n8. Log out / log in");
    await ev(`document.getElementById("logout").click()`); await waitNav("index.html");
    await go("account/index.html"); await waitNav("login.html");
    ok(true, "portal redirects to login when logged out");
    await ev(`const f=document.getElementById("f-login-page"); f.email.value="test@example.com"; f.password.value="Testpass123"; f.requestSubmit()`);
    await waitFor(`document.querySelector("#f-login-page .form-error:not([hidden])")`);
    ok(true, "old password rejected after change");
    await ev(`const f=document.getElementById("f-login-page"); f.password.value="Newpass456"; f.requestSubmit()`);
    await waitNav("account/index.html");
    ok((await ev(`return document.querySelector(".p-h1").textContent`)) === "Hi, Tess", "logged back in with new password");
    await go("index.html");
    ok((await ev(`return document.querySelector(".nav-cta .login").textContent`)) === "My account", "header shows My account when logged in");
    await go("forgot-password.html");
    await ev(`const f=document.getElementById("f-forgot"); f.email.value="someone@example.com"; f.requestSubmit()`);
    await waitFor(`!document.getElementById("forgot-ok").hidden`); ok(true, "password reset request confirmed");
    noErrors("auth");

    /* ---------- 9. tools and forms ---------- */
    console.log("\n9. Tools and forms");
    await go("contact.html");
    ok((await ev(`return document.getElementById("c-email").value`)) === "test@example.com", "contact form prefilled for patient");
    await ev(`const f=document.getElementById("f-contact"); f.message.value="Where is my order please?"; f.requestSubmit()`);
    await waitFor(`!document.getElementById("contact-ok").hidden`); ok(true, "contact form sent with reference");
    await go("peptides/index.html");
    await ev(`const f=document.getElementById("waitlist"); f.name.value="Sam"; f.email.value="sam@example.com"; f.requestSubmit()`);
    await waitFor(`document.querySelector("#waitlist .form-error:not([hidden])")`); ok(true, "waitlist requires consent");
    await ev(`const f=document.getElementById("waitlist"); f.consent.checked=true; f.requestSubmit()`);
    await waitFor(`!document.getElementById("waitlist-ok").hidden`); ok(true, "waitlist joined");
    await go("bmi-calculator.html");
    await ev(`const f=document.getElementById("bmi-form"); f.ft.value="5"; f.in.value="9"; f.lb.value="200"; f.dispatchEvent(new Event("input"))`);
    ok((await ev(`return document.getElementById("bmi-num").textContent`)) === "29.5", "BMI 5ft 9in, 200 lb = 29.5");
    ok(await ev(`return document.getElementById("bmi-msg").textContent.includes("between 27 and 30")`), "BMI 27–30 asks about conditions");
    await ev(`const f=document.getElementById("bmi-form"); f.cond.checked=true; f.dispatchEvent(new Event("input"))`);
    ok(await ev(`return document.getElementById("bmi-msg").textContent.includes("may be eligible")`), "with a condition → may be eligible");
    await go("pricing.html");
    await ev(`document.querySelector('[data-cat="skin-care"]').click(); document.querySelector('[data-m="1"]').click()`);
    ok((await ev(`return document.querySelector("#p-grid .price").textContent`)) === "$49/mo", "pricing tabs: skin care monthly $49");
    await go("index.html");
    await ev(`document.getElementById("ix-t2").click()`);
    ok((await ev(`return document.querySelector(".ix-panel:not([hidden]) h3").textContent`)) === "Hydroquinone", "ingredient explorer: clicking a tab shows that ingredient");
    await ev(`document.getElementById("ix-t2").dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true}))`);
    ok((await ev(`return document.querySelector(".ix-panel:not([hidden]) h3").textContent`)) === "Clindamycin", "ingredient explorer: arrow keys move between ingredients");
    ok((await ev(`return document.querySelectorAll(".ix-panel:not([hidden])").length`)) === 1, "only one ingredient panel visible at a time");
    await ev(`localStorage.removeItem("calyra_intake_skin-care"); document.querySelectorAll(".goal-chip")[1].click()`);
    await waitNav("quiz.html?c=skin-care");
    ok((await title()).includes("Tell us about your skin"), "hero goal chip opens the skin assessment at step 2");
    await go("skin-care/start.html");
    ok((await ev(`return document.querySelector("#lp-match h3").textContent`)) === "Anti-Aging Formula", "landing page picker starts on fine lines");
    await ev(`document.querySelector('.lp-chips [data-c="redness"]').click()`);
    ok((await ev(`return document.querySelector("#lp-match h3").textContent`)) === "Azelaic Acid Cream", "picker: redness matches azelaic acid");
    await ev(`localStorage.removeItem("calyra_intake_skin-care"); document.querySelector('#lp-q input[value="Acne and breakouts"]').checked=true; document.getElementById("lp-q").requestSubmit()`);
    await waitNav("quiz.html?c=skin-care");
    ok((await title()).includes("Tell us about your skin"), "inline first question skips to step 2 of the skin assessment");
    ok((await ev(`return JSON.parse(localStorage.getItem("calyra_intake_skin-care")||"{}").answers?.concern || document.querySelector(".q-title").textContent`)) !== "", "pre-answer kept");
    await go("faq.html");
    await ev(`const q=document.getElementById("faq-q"); q.value="nitroglycerin"; q.dispatchEvent(new Event("input"))`);
    ok((await ev(`return [...document.querySelectorAll("#faq-app details")].filter(d=>!d.hidden).length`)) === 1, "FAQ search narrows to 1 answer");
    await go("reviews.html");
    if (LOCAL) ok((await ev(`return document.querySelectorAll(".r-card").length`)) === 4, "reviews page shows 4 SAMPLE cards in local preview");
    else ok(await ev(`return document.querySelectorAll(".r-card").length === 0 && !document.querySelector(".t-empty").hidden`), "live domain hides SAMPLE reviews and shows the empty state");
    noErrors("tools");

    /* ---------- 10. delete account ---------- */
    console.log("\n10. Delete account");
    await go("account/index.html#profile");
    await ev(`const f=document.getElementById("f-del"); f.confirm.value="DELETE"; f.requestSubmit()`);
    await waitNav("index.html");
    ok((await ev(`return API.me()`)) === null, "account deleted and logged out");
    noErrors("delete");

    console.log(`\nALL PASSED (${passed} checks)`);
    process.exitCode = 0;
  } catch (e) {
    console.log("\n" + e.message + `\n  at ${await url().catch(() => "?")}\n  (${passed} checks passed before this)`);
    process.exitCode = 1;
  } finally { ws.close(); chrome.kill(); }
})();
