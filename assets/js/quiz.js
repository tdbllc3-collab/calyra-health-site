/* Intake quiz: schema-driven.
   Pre-screen rules follow the FDA labels for chronic weight management
   (BMI >= 30, or >= 27 with a weight-related condition) and their main contraindications.
   A licensed clinician makes the final decision; this only screens people out early. */
API.ready.then(function () {
  const C = window.CONFIG || {};
  const DEFS = window.QUIZ_DEFS || {};
  const CAT = new URLSearchParams(location.search).get("c");
  const PRODUCT_HINT = new URLSearchParams(location.search).get("p"); // e.g. from a product page
  const NONE = "None of these";
  const form = document.getElementById("quiz");
  const bar = document.getElementById("progress");
  const backBtn = document.getElementById("back");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const check = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M2.5 6.2l2.3 2.3 4.7-4.9"/></svg>';

  /* No category chosen: show the chooser and stop */
  if (!DEFS[CAT]) {
    bar.style.width = "4%";
    const cats = Object.entries(C.catalog || {});
    form.outerHTML = `<div class="q-step"><span class="q-kicker">Let's begin</span><h1 class="q-title">What would you like help with?</h1>
      <p class="q-sub">Each treatment has its own short assessment. You can add another later from your account.</p>
      <div class="q-opts">${cats.map(([k, c]) => c.comingSoon
        ? `<a class="q-opt cat-choice" href="${c.path}"><span>${esc(c.label)}</span><span class="soon">Coming soon</span></a>`
        : `<a class="q-opt cat-choice" href="quiz.html?c=${k}"><span>${esc(c.label)}</span><span class="from-p">from $${Math.min(...Object.values(c.products).filter((p) => !p.careOnly).flatMap((p) => Object.values(p.prices)))}/mo →</span></a>`).join("")}</div></div>`;
    return;
  }
  const KEY = "calyra_intake_" + CAT;

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}
  const A = saved.answers || {};
  let history = [];

  /* ---------- computed values ---------- */
  const calc = {
    heightIn: () => (+A.height_ft || 0) * 12 + (+A.height_in || 0),
    bmi: () => { const h = calc.heightIn(); return h && A.weight ? (A.weight * 703) / (h * h) : 0; },
    toLose: () => Math.max(0, (+A.weight || 0) - (+A.goal_weight || 0)),
    age: () => {
      const y = +A.dob_y, m = +A.dob_m, d = +A.dob_d;
      if (!y || !m || !d) return 0;
      const t = new Date(); let a = t.getFullYear() - y;
      if (t.getMonth() + 1 < m || (t.getMonth() + 1 === m && t.getDate() < d)) a--;
      return a;
    },
  };
  const has = (key, v) => Array.isArray(A[key]) && A[key].includes(v);
  const anyReal = (key) => Array.isArray(A[key]) && A[key].some((v) => v !== NONE);

  /* Prefill contact details for logged-in patients */
  const me = window.API && API.me();
  if (me) { A.first_name = A.first_name || me.first; A.last_name = A.last_name || me.last; A.email = A.email || me.email; A.phone = A.phone || me.phone; }

  /* ---------- schema (from quiz-defs.js) ---------- */
  const DEF = DEFS[CAT]({ A, calc, has, anyReal, NONE, C });
  const STEPS = DEF.steps, DQ = DEF.dq;
  // ?pre=<option> from a landing page answers the first question, so the visitor starts on step 2
  const PRE_ANSWER = new URLSearchParams(location.search).get("pre");
  const first = STEPS[0], firstField = first && first.fields && first.fields[0];
  if (PRE_ANSWER && firstField && firstField.type === "radio" && firstField.options.includes(PRE_ANSWER)) {
    A[firstField.key] = PRE_ANSWER;
    if (!saved.step || saved.step === first.id) saved.step = (STEPS.find((x, i) => i > 0 && (!x.showIf || x.showIf())) || first).id;
  }
  document.title = `${DEF.name} Assessment | ${C.brand || "Calyra Health"}`;

  /* ---------- rendering ---------- */
  const visible = () => STEPS.filter((s) => !s.showIf || s.showIf());
  let current = saved.step && STEPS.find((s) => s.id === saved.step) ? saved.step : STEPS[0].id;

  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify({ answers: A, step: current, updated: Date.now() })); } catch (e) {}
  }

  function fieldHTML(f) {
    if (f.showIf && !f.showIf()) return "";
    if (f.type === "row") return `<div class="q-row">${f.fields.map(fieldHTML).join("")}</div>`;
    const err = '<div class="q-err" role="alert"></div>';
    const label = f.label ? `<span class="q-label">${f.label}</span>` : "";
    const hint = f.hint ? `<p class="q-hint">${f.hint}</p>` : "";
    switch (f.type) {
      case "radio":
      case "checkbox": {
        const multi = f.type === "checkbox";
        const opts = f.options.map((o) => {
          const on = multi ? has(f.key, o) : A[f.key] === o;
          return `<label class="q-opt ${multi ? "" : "radio"}"><input type="${f.type}" name="${f.key}" value="${esc(o)}" ${on ? "checked" : ""}><span class="box">${check}</span>${esc(o)}</label>`;
        }).join("");
        return `<div class="q-field" data-key="${f.key}" role="group">${label}${hint}<div class="q-opts ${f.two ? "two" : ""}">${opts}</div>${err}</div>`;
      }
      case "height": {
        const ft = [4, 5, 6, 7].map((v) => `<option ${+A.height_ft === v ? "selected" : ""}>${v}</option>`).join("");
        const inch = [...Array(12).keys()].map((v) => `<option ${A.height_in !== undefined && +A.height_in === v ? "selected" : ""}>${v}</option>`).join("");
        return `<div class="q-field" data-key="height">${label}<div class="q-row">
          <select class="q-input" name="height_ft" aria-label="Feet"><option value="">Feet</option>${ft}</select>
          <select class="q-input" name="height_in" aria-label="Inches"><option value="">Inches</option>${inch}</select></div>${err}</div>`;
      }
      case "dob": {
        const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"].map((m, i) => `<option value="${i + 1}" ${+A.dob_m === i + 1 ? "selected" : ""}>${m}</option>`).join("");
        return `<div class="q-field" data-key="dob">${label}<div class="q-row3">
          <select class="q-input" name="dob_m" aria-label="Month" autocomplete="bday-month"><option value="">Month</option>${months}</select>
          <input class="q-input" name="dob_d" type="number" inputmode="numeric" min="1" max="31" placeholder="Day" aria-label="Day" value="${esc(A.dob_d)}" autocomplete="bday-day">
          <input class="q-input full" name="dob_y" type="number" inputmode="numeric" min="1900" max="${new Date().getFullYear()}" placeholder="Year" aria-label="Year" value="${esc(A.dob_y)}" autocomplete="bday-year"></div>${err}</div>`;
      }
      case "select":
        return `<div class="q-field" data-key="${f.key}"><label><span class="q-label">${f.label}</span>
          <select class="q-input" name="${f.key}"><option value="">Select…</option>${f.options.map((o) => `<option ${A[f.key] === o ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></label>${err}</div>`;
      case "textarea":
        return `<div class="q-field" data-key="${f.key}"><label><span class="q-label">${f.label}${f.optional ? ' <span class="muted">(optional)</span>' : ""}</span>
          <textarea class="q-input" name="${f.key}" placeholder="${esc(f.placeholder || "")}">${esc(A[f.key])}</textarea></label>${err}</div>`;
      case "photo":
        return `<div class="q-field" data-key="${f.key}"><label class="photo-drop ${A[f.key] ? "has" : ""}"><span class="q-label">${f.label}${f.optional ? ' <span class="muted">(optional)</span>' : ""}</span>
          <input type="file" name="${f.key}" accept="image/*" capture="user"><span class="photo-name">${A[f.key] ? "✓ " + esc(A[f.key]) : "Tap to take or upload a photo"}</span></label>${err}</div>`;
      case "consent":
        return `<div class="q-field" data-key="${f.key}"><label class="q-opt" style="align-items:flex-start;font-weight:500;font-size:14.5px">
          <input type="checkbox" name="${f.key}" value="yes" ${A[f.key] ? "checked" : ""}><span class="box" style="margin-top:2px">${check}</span><span>${f.label}</span></label>${err}</div>`;
      default:
        return `<div class="q-field" data-key="${f.key}"><label><span class="q-label">${f.label}</span>
          <input class="q-input" name="${f.key}" type="${f.type}" ${f.type === "number" ? 'inputmode="numeric"' : ""} ${f.min ? `min="${f.min}"` : ""} ${f.max ? `max="${f.max}"` : ""}
            placeholder="${esc(f.placeholder || "")}" autocomplete="${f.autocomplete || "off"}" value="${esc(A[f.key])}"></label>${err}</div>`;
    }
  }

  function render() {
    const step = STEPS.find((s) => s.id === current);
    const vis = visible();
    const idx = vis.indexOf(step);
    bar.style.width = Math.round(((idx + 1) / (vis.length + 1)) * 100) + "%";
    backBtn.hidden = idx <= 0;

    let body;
    if (step.type === "info") body = step.render() + `<button type="submit" class="btn btn-primary btn-lg q-next">Continue <span class="arrow">→</span></button>`;
    else body = `${step.kicker ? `<span class="q-kicker">${step.kicker}</span>` : ""}
      <h1 class="q-title">${step.title}</h1>${step.sub ? `<p class="q-sub">${step.sub}</p>` : ""}
      ${step.fields.map(fieldHTML).join("")}
      ${step.auto ? "" : `<button type="submit" class="btn btn-primary btn-lg q-next">${step.id === "contact" ? "See my options" : "Continue"} <span class="arrow">→</span></button>`}
      ${step.id === "contact" ? '<p class="q-note">🔒 Your health information is encrypted and only shared with your care team.</p>' : ""}`;
    form.innerHTML = `<div class="q-step">${body}</div>`;
    const first = form.querySelector("input:not([type=radio]):not([type=checkbox]),select,textarea");
    if (first && !matchMedia("(max-width:760px)").matches) first.focus({ preventScroll: true });
    scrollTo({ top: 0 });
  }

  /* collect inputs into answers; re-render when a conditional field may change */
  form.addEventListener("change", (e) => {
    const t = e.target, step = STEPS.find((s) => s.id === current);
    if (t.type === "checkbox" && t.name !== "consent") {
      const boxes = [...form.querySelectorAll(`input[name="${t.name}"]`)];
      if (t.value === NONE && t.checked) boxes.forEach((b) => b !== t && (b.checked = false));
      if (t.value !== NONE && t.checked) boxes.forEach((b) => b.value === NONE && (b.checked = false));
      A[t.name] = boxes.filter((b) => b.checked).map((b) => b.value);
    } else if (t.type === "checkbox") A[t.name] = t.checked;
    else if (t.type === "file") {
      // PREVIEW: only the file name is kept. LAUNCH: upload the file to HIPAA storage and keep its ID.
      A[t.name] = t.files[0] ? t.files[0].name : "";
      const lab = t.closest(".photo-drop"); if (lab) { lab.classList.toggle("has", !!A[t.name]); lab.querySelector(".photo-name").textContent = A[t.name] ? "✓ " + A[t.name] : "Tap to take or upload a photo"; }
    }
    else A[t.name] = t.value;
    t.closest(".q-field")?.classList.remove("invalid");
    persist();
    const hasConditional = step.fields?.some((f) => f.showIf);
    if (step.auto && t.type === "radio") return setTimeout(next, 220);
    if (hasConditional && (t.type === "radio")) { const y = scrollY; render(); scrollTo({ top: y }); }
  });
  form.addEventListener("input", (e) => { const t = e.target; if (t.type !== "radio" && t.type !== "checkbox" && t.type !== "file") { A[t.name] = t.value; persist(); } });

  function invalid(key, msg) {
    const el = form.querySelector(`.q-field[data-key="${key}"]`);
    if (!el) return;
    el.classList.add("invalid");
    el.querySelector(".q-err").textContent = msg;
  }

  function validate(step) {
    if (step.type === "info") return true;
    let ok = true;
    const fields = step.fields.flatMap((f) => (f.type === "row" ? f.fields : [f])).filter((f) => !f.showIf || f.showIf());
    for (const f of fields) {
      const k = f.key;
      if (f.type === "height") { if (!A.height_ft || A.height_in === undefined || A.height_in === "") { invalid("height", "Please choose feet and inches."); ok = false; } continue; }
      if (f.type === "dob") {
        const a = calc.age();
        if (!A.dob_m || !A.dob_d || !A.dob_y || +A.dob_d > 31 || +A.dob_y < 1900 || a <= 0 || a > 110) { invalid("dob", "Please enter a valid date of birth."); ok = false; }
        continue;
      }
      const v = A[k];
      if (f.optional && (v === undefined || v === "")) continue;
      const empty = v === undefined || v === "" || v === false || (Array.isArray(v) && !v.length);
      if (empty) { invalid(k, f.type === "consent" ? "Please agree to continue." : f.type === "checkbox" ? `Select all that apply, or "${NONE}".` : f.type === "photo" ? "Please add this photo so your clinician can see your skin." : "This field is required."); ok = false; continue; }
      if (f.type === "number" && (+v < f.min || +v > f.max)) { invalid(k, `Please enter a number between ${f.min} and ${f.max}.`); ok = false; continue; }
      if (f.validate) { const r = f.validate(String(v)); if (r !== true) { invalid(k, r); ok = false; } }
    }
    if (!ok) form.querySelector(".invalid")?.scrollIntoView({ behavior: "smooth", block: "center" });
    return ok;
  }

  function disqualify(reason) {
    const r = typeof reason === "function" ? reason() : reason;
    bar.style.width = "100%"; backBtn.hidden = false;
    form.innerHTML = `<div class="q-step q-dq">
      <div class="icon"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z"/></svg></div>
      <span class="q-kicker">Thanks for your honesty</span>
      <h1 class="q-title">${esc(DEF.dqTitle)}</h1>
      <p class="q-sub">${esc(r)}</p>
      <div class="q-info" style="text-align:left"><b>What you can do next</b>
        <ul><li>Talk to your own doctor, who can look at your full medical history in person.</li>
        <li>You haven't been charged anything.</li>
        <li>If you picked an answer by mistake, use the back arrow to change it.</li></ul></div>
      <a href="index.html" class="btn btn-ghost btn-lg">Back to home</a> <a href="quiz.html" class="btn btn-ghost btn-lg">Other treatments</a></div>`;
    try { localStorage.removeItem(KEY); } catch (e) {}
  }

  function next() {
    const step = STEPS.find((s) => s.id === current);
    if (!validate(step)) return;
    const rule = DQ.find((r) => r.after === step.id && r.when());
    if (rule) { history.push(current); return disqualify(rule.reason); }
    const vis = visible(), idx = vis.indexOf(step);
    if (idx === vis.length - 1) return finish();
    history.push(current);
    current = vis[idx + 1].id;
    persist(); render();
  }

  function finish() {
    const intake = { category: CAT, answers: A, bmi: calc.heightIn() ? +calc.bmi().toFixed(1) : null, age: calc.age(),
      submittedAt: new Date().toISOString(), flags: DEF.flags ? DEF.flags() : [] };
    const btn = form.querySelector("button[type=submit]"); if (btn) { btn.disabled = true; btn.textContent = "Saving…"; }
    return Promise.resolve(window.API.saveIntake(intake)).then(() => {
      try { localStorage.removeItem(KEY); } catch (e) {}
    const hint = PRODUCT_HINT && C.catalog?.[CAT]?.products?.[PRODUCT_HINT] ? "&p=" + encodeURIComponent(PRODUCT_HINT) : "";
    location.href = "results.html?c=" + CAT + hint;
    }).catch((err) => { if (btn) { btn.disabled = false; btn.textContent = "See my options"; } alert(err.userMessage || "We couldn't save your answers. Please try again."); });
  }

  form.addEventListener("submit", (e) => { e.preventDefault(); next(); });
  backBtn.addEventListener("click", () => {
    if (!history.length) return;
    current = history.pop(); persist(); render();
  });

  // Rebuild history when resuming mid-quiz
  if (current !== STEPS[0].id) { const vis = visible(); history = vis.slice(0, Math.max(0, vis.findIndex((s) => s.id === current))).map((s) => s.id); }
  render();
});
