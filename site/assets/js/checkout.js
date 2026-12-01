/* Checkout: account → shipping → consent → place order. */
API.ready.then(function () {
  const C = window.CONFIG, { $, $$, esc, money, setBusy, showError, formData } = window.UI;
  const cart = API.cart();
  if (!cart) { location.replace(API.lastIntake() ? "results.html" : "quiz.html"); return; }
  const p = C.product(cart.product);
  const intake = API.intake(cart.cat);
  if (!p || !intake) { location.replace("quiz.html?c=" + cart.cat); return; }
  const a = intake.answers || {};
  const termName = cart.months === 1 ? "month" : cart.months + " months";

  /* summary */
  $("#c-cat").textContent = C.catalog[cart.cat].label;
  $("#c-med").textContent = p.name;
  $("#c-term").textContent = cart.months === 1 ? "Monthly" : cart.months + " months";
  $("#c-rate").textContent = money(cart.rate) + "/mo";
  $("#c-total").textContent = money(cart.rate * cart.months);
  $$("[data-cart-months]").forEach((el) => (el.textContent = termName));
  $$("[data-cart-total]").forEach((el) => (el.textContent = money(cart.rate * cart.months)));
  $("#c-change").href = "results.html?c=" + cart.cat + "&p=" + cart.product;

  /* password show/hide */
  $$(".pw-toggle").forEach((b) => b.addEventListener("click", () => { const i = b.previousElementSibling; const show = i.type === "password"; i.type = show ? "text" : "password"; b.textContent = show ? "Hide" : "Show"; }));

  /* step 1: account */
  const setMode = (m) => { $$("#acct-forms .seg button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === m)); $("#f-signup").hidden = m !== "signup"; $("#f-login").hidden = m !== "login"; };
  $$("#acct-forms .seg button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
  $("#su-first").value = a.first_name || ""; $("#su-last").value = a.last_name || ""; $("#su-email").value = a.email || ""; $("#li-email").value = a.email || "";

  function unlock() {
    const me = API.me();
    $("#acct-done").hidden = !me; $("#acct-forms").hidden = !!me;
    if (me) $("#acct-email").textContent = me.email;
    $("#ship-block").classList.toggle("locked", !me); $("#pay-block").classList.toggle("locked", !me);
    $$("#f-ship input, #f-pay input, #f-pay button").forEach((el) => (el.disabled = !me && el.id !== "sh-state"));
    if (me) {
      const ad = me.address || {};
      $("#sh-line1").value ||= ad.line1 || ""; $("#sh-line2").value ||= ad.line2 || ""; $("#sh-city").value ||= ad.city || ""; $("#sh-zip").value ||= ad.zip || "";
      $("#sh-phone").value ||= me.phone || a.phone || "";
    }
  }
  $("#sh-state").value = a.state || "";
  unlock();

  $("#f-signup").addEventListener("submit", async (e) => {
    e.preventDefault(); const f = e.target, btn = $("button[type=submit]", f); showError(f, ""); setBusy(btn, true, "Creating account…");
    try { await API.signup({ ...formData(f), phone: a.phone }); unlock(); $("#sh-line1").focus(); UI.toast("Account created"); }
    catch (err) { showError(f, err.userMessage || "Something went wrong. Please try again."); }
    setBusy(btn, false);
  });
  $("#f-login").addEventListener("submit", async (e) => {
    e.preventDefault(); const f = e.target, btn = $("button[type=submit]", f); showError(f, ""); setBusy(btn, true, "Logging in…");
    try { const d = formData(f); await API.login(d.email, d.password); unlock(); $("#sh-line1").focus(); UI.toast("Welcome back"); }
    catch (err) { showError(f, err.userMessage || "Something went wrong. Please try again."); }
    setBusy(btn, false);
  });
  $("#acct-switch").addEventListener("click", async (e) => { e.preventDefault(); await API.logout(); $("#f-ship").reset(); $("#sh-state").value = a.state || ""; unlock(); });

  /* step 3: place order */
  $("#f-pay").addEventListener("submit", async (e) => {
    e.preventDefault(); const f = e.target, btn = $("#place"); showError(f, "");
    const ship = formData($("#f-ship"));
    if (!ship.phone || ship.phone.replace(/\D/g, "").length < 10) { showError(f, "Please enter a 10-digit phone number for delivery updates."); return; }
    const consents = { terms: f.terms.checked, telehealth: f.telehealth.checked, renewal: f.renewal.checked };
    setBusy(btn, true, "Placing order…");
    try {
      await API.updateProfile({ phone: ship.phone });
      const o = await API.placeOrder({ address: { line1: ship.line1, line2: ship.line2, city: ship.city, state: $("#sh-state").value, zip: ship.zip }, consents });
      location.href = "order-confirmed.html?id=" + encodeURIComponent(o.id);
    } catch (err) { showError(f, err.userMessage || "Something went wrong. Please try again."); setBusy(btn, false); }
  });
});
