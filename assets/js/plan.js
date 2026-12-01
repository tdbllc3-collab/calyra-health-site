/* Plan selection (results.html): choose product + term for one category, then go to checkout. */
API.ready.then(function () {
  const C = window.CONFIG, { $, esc, money } = window.UI;
  const params = new URLSearchParams(location.search);
  let cat = params.get("c");
  let intake = cat ? API.intake(cat) : API.lastIntake();
  if (!intake) { location.replace("quiz.html" + (cat ? "?c=" + cat : "")); return; }
  cat = intake.category || cat || "weight-loss";
  const catalog = C.catalog[cat];
  const a = intake.answers || {};

  const INCLUDES = {
    "weight-loss": ["Review by a clinician licensed in {state}", "Medication at any dose step, at the same price", "Injection supplies and step-by-step instructions", "Free, discreet shipping from a licensed US pharmacy", "Unlimited messaging and monthly check-ins", "Full refund if the clinician decides treatment isn't right for you"],
    "skin-care": ["Photo review by a clinician licensed in {state}", "A formula mixed for your skin by a licensed pharmacy", "Strength adjustments at no extra cost", "Free, discreet shipping", "Progress check-ins and unlimited messaging", "Full refund if the clinician decides treatment isn't right for you"],
    "mens-health": ["Confidential review by a clinician licensed in {state}", "FDA-approved generic medication", "Dose changes or switching medicine at no extra cost", "Plain packaging and a neutral billing name", "Unlimited messaging with your care team", "Full refund if the clinician decides treatment isn't right for you"],
  };
  const TERMS = [{ m: 1, name: "Monthly", note: "Pay month to month" }, { m: 3, name: "3 months", note: "Billed every 3 months" }, { m: 6, name: "6 months", note: "Billed every 6 months" }];

  /* sensible preselection from the assessment */
  const preselect = () => {
    if (cat === "skin-care") return { "Fine lines and wrinkles": "anti-aging", "Rough texture or dullness": "anti-aging", "Acne and breakouts": "acne", "Dark spots or melasma": "dark-spots" }[a.concern];
    if (cat === "mens-health") return a.ed_goal === "Being ready any time (daily option)" ? "tadalafil-daily" : "sildenafil";
    return "semaglutide";
  };
  const keys = Object.keys(catalog.products);
  let product = keys.includes(params.get("p")) ? params.get("p") : preselect() || keys[0];
  let term = 3;

  $("#cat-label").textContent = catalog.label;
  if (a.first_name) $("#hello").textContent = `${a.first_name}, your options are ready.`;
  const notes = [];
  const flags = intake.flags || [];
  if (flags.includes("current_glp")) notes.push("Because you're already taking a GLP-1, your clinician will review your current dose so you can continue without starting over.");
  if (flags.includes("high_bp") || flags.includes("high_hr")) notes.push("Your clinician may ask for a recent blood pressure or heart-rate reading before prescribing.");
  if (flags.includes("pregnancy_safe_only")) notes.push("Because you may be pregnant or breastfeeding, your clinician will only consider ingredients suitable for you, or may recommend waiting.");
  if (flags.includes("alpha_blocker") || flags.includes("cyp3a4")) notes.push("Because of a medicine you take, your clinician may start you on a lower dose.");
  if (flags.includes("sudden_onset")) notes.push("Because your symptoms started suddenly, your clinician may suggest an in-person check-up as well.");
  if (notes.length) $("#hello-sub").insertAdjacentHTML("beforeend", " " + notes.map(esc).join(" "));
  $("#incl").innerHTML = INCLUDES[cat].map((t) => `<li>${esc(t.replace("{state}", a.state || "your state"))}</li>`).join("");

  $("#meds").innerHTML = keys.map((k) => { const p = catalog.products[k];
    return `<label class="med"><input type="radio" name="med" value="${k}" ${k === product ? "checked" : ""}>
      <b>${esc(p.name)}</b><span>${esc(p.rx)}</span><p class="tagline">${esc(p.note)}</p></label>`; }).join("");
  $("#med-fine").textContent = { "weight-loss": "Trial figures are for FDA-approved versions at their top dose. Compounded medications are not FDA-approved. Your clinician may recommend a different option.",
    "skin-care": "Custom formulas are compounded by a state-licensed pharmacy and are not FDA-approved. Your clinician chooses the final ingredients and strength.",
    "mens-health": "Generic sildenafil and tadalafil are FDA-approved. Your clinician chooses the dose and may recommend a different option." }[cat];

  function draw() {
    const p = catalog.products[product], base = p.prices[1];
    $("#terms").innerHTML = TERMS.map((t) => {
      const rate = p.prices[t.m], save = (base - rate) * t.m;
      return `<label class="term"><input type="radio" name="term" value="${t.m}" ${t.m === term ? "checked" : ""}>
        <div><b>${t.name}${save > 0 ? `<span class="save">Save ${money(save)}</span>` : ""}</b><small>${t.note}${t.m > 1 ? ` · ${money(rate * t.m)} total` : ""}</small></div>
        <div class="amt">${money(rate)}<small>/mo</small></div></label>`;
    }).join("");
    const rate = p.prices[term];
    $("#s-med").textContent = p.name;
    $("#s-term").textContent = TERMS.find((t) => t.m === term).name;
    $("#s-rate").textContent = `${money(rate)}/mo`;
    $("#s-total").textContent = money(rate * term);
  }
  document.addEventListener("change", (e) => {
    if (e.target.name === "term") term = +e.target.value;
    if (e.target.name === "med") product = e.target.value;
    if (e.target.name === "med" || e.target.name === "term") draw();
  });
  draw();

  $("#checkout").addEventListener("click", () => { API.setCart({ product, months: term }); location.href = "checkout.html"; });
});
