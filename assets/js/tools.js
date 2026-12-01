/* Interactive tools: pricing table, BMI calculator, FAQ search. Each runs only if its markup exists. */
(function () {
  const C = window.CONFIG, { $, $$, esc, money } = window.UI;
  const root = (document.querySelector('link[href$="assets/css/styles.css"]').getAttribute("href").match(/^(\.\.\/)*/) || [""])[0];

  /* ---------------- pricing ---------------- */
  const pricing = $("#pricing-app");
  if (pricing) {
    const cats = Object.entries(C.catalog).filter(([, c]) => !c.comingSoon);
    let cat = new URLSearchParams(location.search).get("c");
    if (!C.catalog[cat] || C.catalog[cat].comingSoon) cat = cats[0][0];
    let months = 6;
    const INCL = { "weight-loss": ["Clinician care & check-ins", "Medication at every dose step", "Supplies & free shipping", "Unlimited messaging"],
      "skin-care": ["Photo review by a clinician", "Custom formula from a licensed pharmacy", "Strength adjustments", "Free shipping"],
      "mens-health": ["Confidential clinician review", "FDA-approved generic medicine", "Dose changes at no cost", "Discreet shipping"] };
    const catTabs = $("#p-cats"), termTabs = $("#p-terms"), grid = $("#p-grid");
    catTabs.innerHTML = cats.map(([k, c]) => `<button type="button" data-cat="${k}">${esc(c.label)}</button>`).join("") + `<button type="button" disabled title="Coming soon">Peptides <span class="soon">Soon</span></button>`;
    termTabs.innerHTML = [[1, "Monthly"], [3, "3 months"], [6, "6 months"]].map(([m, l]) => `<button type="button" data-m="${m}">${l}${m === 6 ? '<span class="tag">Best value</span>' : ""}</button>`).join("");
    function draw() {
      $$("button[data-cat]", catTabs).forEach((b) => b.setAttribute("aria-pressed", b.dataset.cat === cat));
      $$("button[data-m]", termTabs).forEach((b) => b.setAttribute("aria-pressed", +b.dataset.m === months));
      const prods = Object.entries(C.catalog[cat].products);
      grid.innerHTML = prods.map(([k, p], i) => {
        const rate = p.prices[months], save = (p.prices[1] - rate) * months;
        return `<div class="plan-card ${i === 0 ? "featured" : ""}">
          <span class="tagline">${i === 0 ? "Most popular" : ""}</span>
          <h3>${esc(p.name)}</h3><p class="muted" style="font-size:14px">${esc(p.rx)}</p>
          <div class="price">${money(rate)}<small>/mo</small></div>
          <div class="billed">${months === 1 ? "Billed monthly" : `${money(rate * months)} billed every ${months} months`}${save > 0 ? ` · <b style="color:var(--green)">save ${money(save)}</b>` : ""}</div>
          <ul>${INCL[cat].map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          <a class="btn ${i === 0 ? "btn-primary" : "btn-ghost"}" href="${root}quiz.html?c=${cat}">Get started</a>
        </div>`;
      }).join("");
      $("#p-note").hidden = cat !== "weight-loss";
      history.replaceState(null, "", "?c=" + cat);
    }
    catTabs.addEventListener("click", (e) => { const b = e.target.closest("button[data-cat]"); if (b) { cat = b.dataset.cat; draw(); } });
    termTabs.addEventListener("click", (e) => { const b = e.target.closest("button[data-m]"); if (b) { months = +b.dataset.m; draw(); } });
    draw();
  }

  /* ---------------- BMI ---------------- */
  const bmiForm = $("#bmi-form");
  if (bmiForm) {
    let unit = "us";
    const out = $("#bmi-out");
    $$("#bmi-units button").forEach((b) => b.addEventListener("click", () => {
      unit = b.dataset.unit; $$("#bmi-units button").forEach((x) => x.setAttribute("aria-pressed", x === b));
      $("#bmi-us").hidden = unit !== "us"; $("#bmi-metric").hidden = unit !== "metric"; calc();
    }));
    const val = (n) => parseFloat(bmiForm.elements[n].value);
    function calc() {
      let bmi = 0;
      if (unit === "us") { const h = (val("ft") || 0) * 12 + (val("in") || 0), w = val("lb"); if (h >= 48 && w >= 60) bmi = (w * 703) / (h * h); }
      else { const h = val("cm") / 100, w = val("kg"); if (h >= 1.2 && w >= 27) bmi = w / (h * h); }
      if (!bmi || !isFinite(bmi) || bmi > 90) { out.hidden = true; return; }
      out.hidden = false;
      const cond = bmiForm.elements.cond.checked;
      const cat = bmi < 18.5 ? "Underweight" : bmi < 25 ? "Healthy weight" : bmi < 30 ? "Overweight" : "Obesity";
      $("#bmi-num").textContent = bmi.toFixed(1);
      $("#bmi-cat").textContent = cat;
      $("#bmi-gauge").style.left = Math.max(0, Math.min(100, ((bmi - 15) / 30) * 100)) + "%";
      const ok = bmi >= 30 || (bmi >= 27 && cond);
      const near = bmi >= 27 && bmi < 30 && !cond;
      $("#bmi-msg").innerHTML = ok
        ? `<div class="notice green"><b>You may be eligible for GLP-1 treatment.</b> FDA-approved GLP-1 weight medicines are for adults with a BMI of 30 or more, or 27 or more with a weight-related condition. A clinician makes the final decision after reviewing your health.</div><a class="btn btn-primary btn-lg" style="margin-top:18px" href="${root}quiz.html?c=weight-loss">Start the assessment <span class="arrow">→</span></a>`
        : near ? `<div class="notice">With a BMI between 27 and 30, GLP-1 medicines are approved only if you also have a weight-related condition, such as high blood pressure, type 2 diabetes, high cholesterol or sleep apnea. Tick the box above if one applies.</div>`
        : `<div class="notice">GLP-1 weight medicines aren't approved at this BMI. If you're concerned about your weight or health, your own doctor is the best place to start.</div>`;
    }
    bmiForm.addEventListener("input", calc);
    bmiForm.addEventListener("submit", (e) => { e.preventDefault(); calc(); });
  }

  /* ---------------- FAQ search ---------------- */
  const faq = $("#faq-app");
  if (faq) {
    const input = $("#faq-q"), chips = $$(".chip", faq), items = $$("details", faq), heads = $$(".faq-cat", faq);
    let filter = "all";
    function apply() {
      const q = input.value.trim().toLowerCase(); let shown = 0;
      items.forEach((d) => {
        const hit = (filter === "all" || d.dataset.cat === filter) && (!q || d.textContent.toLowerCase().includes(q));
        d.hidden = !hit; if (hit) shown++;
        if (q && hit) d.open = true;
      });
      heads.forEach((h) => (h.hidden = !items.some((d) => d.dataset.cat === h.dataset.cat && !d.hidden)));
      $("#faq-none").hidden = shown > 0;
    }
    input.addEventListener("input", apply);
    chips.forEach((c) => c.addEventListener("click", () => { filter = c.dataset.f; chips.forEach((x) => x.setAttribute("aria-pressed", x === c)); apply(); }));
    const hash = location.hash.slice(1); if (hash) { const c = chips.find((x) => x.dataset.f === hash); if (c) c.click(); }
  }
})();
