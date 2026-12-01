/* ============================================================
   API: the ONLY data layer. Dual mode:
   - SERVER: if /api/health answers (node server/server.js), everything goes to the backend + database.
   - PREVIEW: otherwise (GitHub Pages, static preview) data stays in this browser's localStorage.
   Pages call the same methods either way, and wait for API.ready before reading account data.
   Every page calls these methods; none touch storage directly.

   PREVIEW: data lives in this browser's localStorage, so nothing leaves the device.
   LAUNCH:  replace each method body with a fetch() to your HIPAA-compliant backend (with a
            signed BAA). Keep the method names and return shapes, and the pages keep working.
            Passwords must be hashed server-side (bcrypt/argon2); the hashing here only keeps
            plain text out of localStorage in the preview.
   ============================================================ */
const LocalAPI = (function () {
  const K = { users: "calyra_users", session: "calyra_session", intakes: "calyra_intakes", cart: "calyra_cart", contact: "calyra_contact_msgs", waitlist: "calyra_waitlist" };
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const del = (k) => { try { localStorage.removeItem(k); } catch (e) {} };
  const uid = (p) => p + "-" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
  const now = () => new Date().toISOString();
  const norm = (e) => String(e || "").trim().toLowerCase();
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const fail = (msg) => { const e = new Error(msg); e.userMessage = msg; throw e; };
  const tick = () => new Promise((r) => setTimeout(r, 250)); // simulates network latency
  const C = () => window.CONFIG || {};

  async function hash(pw) {
    const data = new TextEncoder().encode("calyra-preview:" + pw);
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest("SHA-256", data);
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    let h = 0; for (const b of data) h = (h * 31 + b) | 0; return "f" + (h >>> 0).toString(16);
  }
  function addMonths(d, n) { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; }

  const users = () => get(K.users, {});
  const sessionEmail = () => get(K.session, null);
  const current = () => { const e = sessionEmail(); const u = e ? users()[e] || null : null; return u ? upgrade(u) : null; };
  const saveUser = (u) => { const all = users(); all[u.email] = u; set(K.users, all); return u; };
  const publicUser = (u) => u && ({ email: u.email, first: u.first, last: u.last, phone: u.phone, address: u.address, created: u.created });
  const requireUser = () => current() || fail("Please log in again.");
  const anonIntakes = () => get(K.intakes, {});
  /* keeps accounts created by older preview builds working */
  function upgrade(u) {
    u.intakes = u.intakes || {}; u.subscriptions = u.subscriptions || {};
    if (u.intake) { u.intakes[u.intake.category || "weight-loss"] = u.intake; delete u.intake; }
    if (u.subscription) { u.subscriptions[u.subscription.cat || "weight-loss"] = u.subscription; delete u.subscription; }
    u.orders = u.orders || []; u.messages = u.messages || []; u.checkins = u.checkins || [];
    return u;
  }
  /* copy assessments taken before signing in onto the account */
  function claimIntakes(u) { const a = anonIntakes(); let changed = false; for (const [k, v] of Object.entries(a)) if (!u.intakes[k] || u.intakes[k].submittedAt < v.submittedAt) { u.intakes[k] = v; changed = true; } return changed; }

  const STATUS = ["review", "approved", "shipped", "delivered"];
  const STATUS_LABEL = { review: "Clinician review", approved: "Prescribed", shipped: "Shipped", delivered: "Delivered", refunded: "Refunded", cancelled: "Cancelled" };
  const PASSWORD_RULE = (p) => p && p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);

  return {
    STATUS, STATUS_LABEL, PASSWORD_RULE,

    /* ---------- auth ---------- */
    async signup({ first, last, email, password, phone }) {
      await tick();
      email = norm(email);
      if (!first || !last) fail("Please enter your first and last name.");
      if (!EMAIL.test(email)) fail("Please enter a valid email address.");
      if (!PASSWORD_RULE(password)) fail("Use at least 8 characters, including a letter and a number.");
      if (users()[email]) fail("An account with this email already exists. Log in instead.");
      const u = upgrade({ email, first: first.trim(), last: last.trim(), phone: phone || "", pw: await hash(password), created: now(), address: null });
      claimIntakes(u);
      u.messages.push({ id: uid("M"), from: "team", at: now(), text: `Welcome to Calyra, ${u.first}. This is your secure inbox for questions about your care, side effects, dosing or billing.` });
      saveUser(u); set(K.session, email);
      return publicUser(u);
    },
    async login(email, password) {
      await tick();
      const raw = users()[norm(email)];
      if (!raw || raw.pw !== (await hash(password))) fail("That email and password don't match an account.");
      const u = upgrade(raw);
      set(K.session, u.email);
      claimIntakes(u); saveUser(u);
      return publicUser(u);
    },
    logout() { del(K.session); return Promise.resolve(); },
    me() { return publicUser(current()); },
    async requestReset(email) {
      await tick();
      if (!EMAIL.test(norm(email))) fail("Please enter a valid email address.");
      // LAUNCH: the backend emails a single-use, expiring reset link. Always respond the same
      // way whether or not the email exists, so the form can't be used to discover accounts.
      return { ok: true, email: norm(email) };
    },
    async changePassword(oldPw, newPw) {
      await tick();
      const u = requireUser();
      if (u.pw !== (await hash(oldPw))) fail("Your current password isn't right.");
      if (!PASSWORD_RULE(newPw)) fail("Use at least 8 characters, including a letter and a number.");
      u.pw = await hash(newPw); saveUser(u); return true;
    },
    async updateProfile(patch) {
      await tick();
      const u = requireUser();
      if (patch.first != null && !String(patch.first).trim()) fail("First name can't be empty.");
      ["first", "last", "phone"].forEach((k) => { if (patch[k] != null) u[k] = String(patch[k]).trim(); });
      if (patch.address) u.address = patch.address;
      saveUser(u); return publicUser(u);
    },
    async deleteAccount() {
      await tick();
      const u = requireUser(); const all = users(); delete all[u.email]; set(K.users, all);
      [K.session, K.intakes, K.cart].forEach(del);
      Object.keys(localStorage).filter((k) => k.startsWith("calyra_intake")).forEach(del);
      return true;
    },

    /* ---------- intake + cart ---------- */
    saveIntake(intake) {
      // LAUNCH: POST to the backend (encrypted, BAA-covered) instead of storing in the browser.
      const a = anonIntakes(); a[intake.category] = intake; set(K.intakes, a);
      const u = current(); if (u) { u.intakes[intake.category] = intake; saveUser(u); }
    },
    intake(cat) { const u = current(); return (u && u.intakes[cat]) || anonIntakes()[cat] || null; },
    intakes() { const u = current(); return { ...anonIntakes(), ...(u ? u.intakes : {}) }; },
    lastIntake() { return Object.values(this.intakes()).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0] || null; },
    setCart({ product, months }) {
      const p = C().product(product); if (!p || !p.prices[months]) fail("That plan isn't available.");
      set(K.cart, { product, cat: p.cat, months: +months, rate: p.prices[months], at: now() });
    },
    cart() { return get(K.cart, null); },

    /* ---------- orders ---------- */
    async placeOrder({ address, consents }) {
      await tick();
      const u = requireUser(); const cart = this.cart();
      if (!cart) fail("Please choose a plan first.");
      const p = C().product(cart.product); if (!p) fail("That product is no longer available.");
      const intake = this.intake(cart.cat);
      if (!intake) fail("We couldn't find your assessment. Please complete it again.");
      if (!consents || !consents.terms || !consents.telehealth || !consents.renewal) fail("Please accept the consents to continue.");
      for (const k of ["line1", "city", "state", "zip"]) if (!address || !String(address[k] || "").trim()) fail("Please complete your shipping address.");
      if (!/^\d{5}(-\d{4})?$/.test(address.zip.trim())) fail("Please enter a valid ZIP code.");
      const o = { id: uid("CAL"), created: now(), cat: cart.cat, product: cart.product, name: p.name, months: cart.months, rate: cart.rate, total: cart.rate * cart.months,
        status: "review", address, paid: false, events: [{ at: now(), status: "review", note: "Order placed. Your assessment is waiting for clinician review." }] };
      // LAUNCH: create a Stripe Checkout session server-side and redirect to it; mark paid via webhook.
      u.address = address; u.intakes[cart.cat] = intake; u.orders.unshift(o);
      u.subscriptions[cart.cat] = { cat: cart.cat, product: cart.product, name: p.name, months: cart.months, rate: cart.rate, status: "active", started: now(), renews: addMonths(new Date(), cart.months).toISOString() };
      u.messages.push({ id: uid("M"), from: "team", at: now(), text: `We've received order ${o.id} for ${p.name}. A licensed clinician in ${intake.answers?.state || "your state"} will review your assessment, and you'll see the outcome here and by email.` });
      saveUser(u); del(K.cart);
      return o;
    },
    orders() { const u = current(); return u ? u.orders : []; },
    order(id) { return this.orders().find((o) => o.id === id) || null; },
    /* PREVIEW ONLY: moves an order to its next status so the portal's states can be seen. */
    previewAdvance(id) {
      const u = requireUser(); const o = id ? u.orders.find((x) => x.id === id) : u.orders[0]; if (!o) return null;
      const i = STATUS.indexOf(o.status); if (i < 0 || i === STATUS.length - 1) return o;
      o.status = STATUS[i + 1];
      const notes = { approved: "A clinician approved your treatment plan and sent the prescription to the pharmacy.", shipped: "Your order has shipped in discreet packaging.", delivered: "Your package was delivered." };
      o.events.push({ at: now(), status: o.status, note: notes[o.status] + " (preview simulation)" });
      saveUser(u); return o;
    },

    /* ---------- subscriptions (one per category) ---------- */
    subscriptions() { const u = current(); return u ? Object.values(u.subscriptions) : []; },
    async updateSubscription(cat, action, value) {
      await tick();
      const u = requireUser(); const s = u.subscriptions[cat] || fail("You don't have an active plan for that treatment.");
      if (action === "pause") { if (s.status !== "active") fail("Only active plans can be paused."); s.status = "paused"; s.renews = addMonths(new Date(s.renews), 1).toISOString(); }
      else if (action === "resume") { s.status = "active"; }
      else if (action === "cancel") { s.status = "cancelled"; s.cancelled = now(); s.cancelReason = value || ""; }
      else if (action === "reactivate") { s.status = "active"; delete s.cancelled; }
      else if (action === "change") {
        const p = C().product(value.product); if (!p || p.cat !== cat || !p.prices[value.months]) fail("That plan isn't available.");
        s.next = { product: value.product, name: p.name, months: +value.months, rate: p.prices[value.months] };
      } else fail("Unknown action.");
      saveUser(u); return s;
    },

    /* ---------- messages ---------- */
    messages() { const u = current(); return u ? u.messages : []; },
    async sendMessage(text) {
      await tick();
      const u = requireUser(); text = String(text || "").trim();
      if (!text) fail("Write a message first.");
      if (text.length > 2000) fail("Please keep messages under 2,000 characters.");
      const m = { id: uid("M"), from: "me", at: now(), text };
      u.messages.push(m); saveUser(u); return m;
    },

    /* ---------- check-ins ---------- */
    checkins() { const u = current(); return u ? u.checkins.slice().sort((a, b) => a.date.localeCompare(b.date)) : []; },
    async addCheckin({ date, weight, sideEffects, severity, note }) {
      await tick();
      const u = requireUser();
      if (!date) fail("Choose a date.");
      if (date > new Date().toISOString().slice(0, 10)) fail("Check-ins can't be in the future.");
      if (weight !== "" && weight != null && !(+weight >= 70 && +weight <= 700)) fail("Enter a weight between 70 and 700 lbs, or leave it blank.");
      const c = { id: uid("C"), date, weight: weight === "" || weight == null ? null : +weight, sideEffects: sideEffects || [], severity: severity || "none", note: (note || "").trim(), at: now() };
      u.checkins = u.checkins.filter((x) => x.date !== date).concat(c);
      if (severity === "severe") u.messages.push({ id: uid("M"), from: "team", at: now(), text: "You reported severe side effects in your check-in. If you have severe stomach pain that won't go away, chest pain, trouble breathing, swelling of the face or throat, or an erection lasting more than 4 hours, call 911 or go to the nearest emergency room now. Your clinician will also review your check-in." });
      saveUser(u); return c;
    },
    async deleteCheckin(id) { await tick(); const u = requireUser(); u.checkins = u.checkins.filter((c) => c.id !== id); saveUser(u); },

    /* ---------- contact + waitlist ---------- */
    async contact({ name, email, topic, message }) {
      await tick();
      if (!name || !name.trim()) fail("Please enter your name.");
      if (!EMAIL.test(norm(email))) fail("Please enter a valid email address.");
      if (!message || message.trim().length < 10) fail("Please write a little more so we can help.");
      // LAUNCH: POST to your helpdesk. Never ask for health details on a non-HIPAA form.
      const list = get(K.contact, []); const ref = uid("REQ");
      list.push({ ref, name: name.trim(), email: norm(email), topic, message: message.trim(), at: now() }); set(K.contact, list);
      return { ref };
    },
    async joinWaitlist({ name, email, interest, consent }) {
      await tick();
      if (!name || !name.trim()) fail("Please enter your first name.");
      if (!EMAIL.test(norm(email))) fail("Please enter a valid email address.");
      if (!consent) fail("Please tick the box so we can email you.");
      // LAUNCH: POST to your email platform with double opt-in.
      const list = get(K.waitlist, []);
      if (!list.some((x) => x.email === norm(email))) list.push({ name: name.trim(), email: norm(email), interest: interest || "", at: now() });
      set(K.waitlist, list); return { ok: true };
    },
  };
})();

const RemoteAPI = (function () {
  const root = (document.querySelector('link[href$="assets/css/styles.css"]')?.getAttribute("href").match(/^(\.\.\/)*/) || [""])[0];
  const BASE = root + "api/";
  let cache = { user: null, intakes: {}, orders: [], subscriptions: [], messages: [], checkins: [] };
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const del = (k) => { try { localStorage.removeItem(k); } catch (e) {} };
  const fail = (msg) => { const e = new Error(msg); e.userMessage = msg; throw e; };
  async function call(method, path, body) {
    let r;
    try { r = await fetch(BASE + path, { method, credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Calyra": "1" }, body: body ? JSON.stringify(body) : undefined }); }
    catch (e) { fail("We couldn't reach the server. Check your connection and try again."); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) fail(data.error || "Something went wrong. Please try again.");
    return data;
  }
  const absorb = (b) => { cache = { user: null, intakes: {}, orders: [], subscriptions: [], messages: [], checkins: [], ...b }; return cache; };
  const refresh = async () => absorb(await call("GET", "bootstrap"));
  const pub = () => cache.user && { email: cache.user.email, first: cache.user.first, last: cache.user.last, phone: cache.user.phone, address: cache.user.address, created: cache.user.created };
  return {
    mode: "server",
    STATUS: ["review", "approved", "shipped", "delivered"],
    STATUS_LABEL: { review: "Clinician review", approved: "Prescribed", shipped: "Shipped", delivered: "Delivered", refunded: "Refunded", cancelled: "Cancelled" },
    PASSWORD_RULE: (p) => p && p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p),
    init: refresh,
    /* auth */
    async signup(d) { absorb(await call("POST", "auth/signup", d)); return pub(); },
    async login(email, password) { absorb(await call("POST", "auth/login", { email, password })); return pub(); },
    async logout() { await call("POST", "auth/logout").catch(() => {}); absorb({ intakes: cache.intakes }); },
    me() { return pub(); },
    async requestReset(email) { return call("POST", "auth/reset", { email }); },
    async changePassword(oldPw, newPw) { await call("POST", "auth/password", { old: oldPw, new: newPw }); return true; },
    async updateProfile(patch) { const u = await call("PATCH", "me", patch); cache.user = u; return pub(); },
    async deleteAccount() { await call("DELETE", "me"); del("calyra_cart"); absorb({}); return true; },
    /* intake + cart (cart holds no health data, so it stays in the browser) */
    async saveIntake(intake) { const r = await call("POST", "intakes", intake); cache.intakes[r.category] = r; return r; },
    intake(cat) { return cache.intakes[cat] || null; },
    intakes() { return { ...cache.intakes }; },
    lastIntake() { return Object.values(cache.intakes).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0] || null; },
    setCart({ product, months }) {
      const p = window.CONFIG.product(product); if (!p || !p.prices[months]) fail("That plan isn't available.");
      set("calyra_cart", { product, cat: p.cat, months: +months, rate: p.prices[months], at: new Date().toISOString() });
    },
    cart() { return get("calyra_cart", null); },
    /* orders */
    async placeOrder({ address, consents }) {
      const cart = this.cart(); if (!cart) fail("Please choose a plan first.");
      const o = await call("POST", "orders", { cart: { product: cart.product, months: cart.months }, address, consents });
      del("calyra_cart"); await refresh(); return o;
    },
    orders() { return cache.orders; },
    order(id) { return cache.orders.find((o) => o.id === id) || null; },
    previewAdvance() { return null; }, // staff move orders from the admin dashboard
    /* subscriptions */
    subscriptions() { return cache.subscriptions; },
    async updateSubscription(cat, action, value) {
      const body = action === "cancel" ? { reason: value } : action === "change" ? value : {};
      const s = await call("POST", `subscriptions/${encodeURIComponent(cat)}/${action}`, body); await refresh(); return s;
    },
    /* messages + check-ins */
    messages() { return cache.messages; },
    async sendMessage(text) { const m = await call("POST", "messages", { text }); await refresh(); return m; },
    checkins() { return cache.checkins; },
    async addCheckin(d) { const c = await call("POST", "checkins", d); await refresh(); return c; },
    async deleteCheckin(id) { await call("DELETE", "checkins/" + id); await refresh(); },
    /* forms */
    async contact(d) { return call("POST", "contact", d); },
    async joinWaitlist(d) { return call("POST", "waitlist", d); },
  };
})();

/* ---- choose the implementation ---- */
window.API = (function () {
  const api = { mode: "preview" };
  const adopt = (impl) => { for (const k of Object.keys(impl)) api[k] = typeof impl[k] === "function" ? impl[k].bind(impl) : impl[k]; };
  LocalAPI.mode = "preview";
  adopt(LocalAPI);
  async function probe() {
    if (!/^https?:$/.test(location.protocol)) return false;
    const root = (document.querySelector('link[href$="assets/css/styles.css"]')?.getAttribute("href").match(/^(\.\.\/)*/) || [""])[0];
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 2500);
    try { const r = await fetch(root + "api/health", { signal: ctl.signal, cache: "no-store" }); clearTimeout(t); if (!r.ok) return false; const j = await r.json(); return j && j.backend === "calyra"; }
    catch (e) { return false; }
  }
  api.ready = probe().then(async (ok) => {
    if (!ok) return api;
    try { await RemoteAPI.init(); adopt(RemoteAPI); api.mode = "server"; } catch (e) { console.warn("Backend unreachable, using preview mode:", e && e.message); }
    return api;
  });
  return api;
})();
