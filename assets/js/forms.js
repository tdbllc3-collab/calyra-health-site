/* Forms on marketing pages: login, signup, password reset, contact, peptide waitlist. */
API.ready.then(function () {
  const { $, $$, setBusy, showError, formData, toast } = window.UI;
  const root = (document.querySelector('link[href$="assets/css/styles.css"]').getAttribute("href").match(/^(\.\.\/)*/) || [""])[0];
  const next = new URLSearchParams(location.search).get("next");
  const safeNext = next && /^[a-z0-9\-\/]+\.html(\?[\w=&\-]*)?$/i.test(next) ? root + next : root + "account/index.html";

  $$(".pw-toggle").forEach((b) => b.addEventListener("click", () => { const i = b.previousElementSibling; const show = i.type === "password"; i.type = show ? "text" : "password"; b.textContent = show ? "Hide" : "Show"; }));

  function bind(id, handler, busyLabel) {
    const f = $(id); if (!f) return;
    f.addEventListener("submit", async (e) => {
      e.preventDefault(); const btn = $("button[type=submit]", f); showError(f, ""); setBusy(btn, true, busyLabel);
      try { await handler(formData(f), f); }
      catch (err) { showError(f, err.userMessage || "Something went wrong. Please try again."); }
      setBusy(btn, false);
    });
  }

  /* already logged in? skip the auth pages */
  if (($("#f-login-page") || $("#f-signup-page")) && API.me()) location.replace(safeNext);

  bind("#f-login-page", async (d) => { await API.login(d.email, d.password); location.href = safeNext; }, "Logging in…");
  bind("#f-signup-page", async (d, f) => {
    if (!f.agree.checked) { const e = new Error(); e.userMessage = "Please agree to the Terms and Privacy Policy."; throw e; }
    await API.signup(d); location.href = safeNext;
  }, "Creating account…");
  bind("#f-forgot", async (d, f) => {
    const r = await API.requestReset(d.email);
    f.hidden = true; const ok = $("#forgot-ok"); ok.hidden = false; $("[data-reset-email]", ok).textContent = r.email;
  }, "Sending…");
  bind("#f-contact", async (d, f) => {
    const r = await API.contact(d);
    f.hidden = true; const ok = $("#contact-ok"); ok.hidden = false; $("[data-ref]", ok).textContent = r.ref;
  }, "Sending…");
  bind("#waitlist", async (d, f) => {
    await API.joinWaitlist({ ...d, consent: f.consent.checked });
    f.hidden = true; const ok = $("#waitlist-ok"); ok.hidden = false; $("[data-wl-email]", ok).textContent = d.email;
    toast("You're on the waitlist");
  }, "Joining…");

  /* prefill contact form for logged-in users */
  const me = API.me(), cf = $("#f-contact");
  if (me && cf) { cf.name.value = `${me.first} ${me.last}`; cf.email.value = me.email; }
});
