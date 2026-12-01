#!/usr/bin/env node
/* Calyra Health backend: zero-dependency Node (node:http + node:sqlite + node:crypto).
   Serves the static site from ../site and a JSON API under /api.
     node server/server.js                         # http://127.0.0.1:8792
     node server/create-staff.js <email> <role>    # create an admin/support login (prompts nothing; prints a one-time password)
   Environment: PORT, HOST, CALYRA_DB, COOKIE_SECURE=1 (behind HTTPS), SESSION_DAYS.
   LAUNCH CHECKLIST: HIPAA host with BAA, HTTPS, COOKIE_SECURE=1, Stripe webhooks for `paid`,
   real email for password resets and notifications, encrypted backups, photo uploads to BAA storage. */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const vm = require("vm");
const { all, get, run, tx } = require("./db");

const PORT = +process.env.PORT || 8792;
const HOST = process.env.HOST || "127.0.0.1";
const SITE = path.resolve(__dirname, "..", "site");
const SESSION_DAYS = +process.env.SESSION_DAYS || 14;
const SECURE = process.env.COOKIE_SECURE === "1";

/* ---------- catalog: single source of truth is site/assets/js/config.js ---------- */
function loadCatalog() {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(SITE, "assets/js/config.js"), "utf8"), sandbox);
  return sandbox.window.CONFIG;
}
let CONFIG = loadCatalog();
fs.watchFile(path.join(SITE, "assets/js/config.js"), { interval: 2000 }, () => { try { CONFIG = loadCatalog(); } catch (e) {} });
const product = (key) => { for (const [cat, c] of Object.entries(CONFIG.catalog)) if (c.products[key]) return { key, cat, ...c.products[key] }; return null; };

/* ---------- helpers ---------- */
const now = () => new Date().toISOString();
const addMonths = (d, n) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x.toISOString(); };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const norm = (e) => String(e || "").trim().toLowerCase();
const PW_RULE = (p) => typeof p === "string" && p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg, status = 400) => { throw new HttpError(status, msg); };
const J = (s) => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
const uid = (p) => p + "-" + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString("hex").toUpperCase();

function hashPw(pw) { const salt = crypto.randomBytes(16); const h = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }); return "scrypt$" + salt.toString("hex") + "$" + h.toString("hex"); }
function checkPw(pw, stored) {
  const [alg, s, h] = String(stored).split("$"); if (alg !== "scrypt") return false;
  const calc = crypto.scryptSync(String(pw), Buffer.from(s, "hex"), 64, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(calc, Buffer.from(h, "hex"));
}
const sha = (t) => crypto.createHash("sha256").update(t).digest("hex");

function cookies(req) { return Object.fromEntries(String(req.headers.cookie || "").split(";").map((c) => c.trim().split("=")).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join("="))])); }
function setCookie(res, name, value, maxAgeSec) {
  const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${maxAgeSec}`]; if (SECURE) parts.push("Secure");
  const prev = res.getHeader("Set-Cookie"); res.setHeader("Set-Cookie", [].concat(prev || [], parts.join("; ")));
}

/* ---------- login rate limiting (per IP+email) ---------- */
const attempts = new Map();
function limited(key) { const a = attempts.get(key) || { n: 0, t: Date.now() }; if (Date.now() - a.t > 15 * 60e3) { a.n = 0; a.t = Date.now(); } a.n++; attempts.set(key, a); return a.n > 8; }

/* ---------- sessions ---------- */
function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  run("INSERT INTO sessions(token,user_id,expires,created) VALUES(?,?,?,?)", sha(token), userId, new Date(Date.now() + SESSION_DAYS * 864e5).toISOString(), now());
  setCookie(res, "calyra_sid", token, SESSION_DAYS * 86400);
}
function currentUser(req) {
  const t = cookies(req).calyra_sid; if (!t) return null;
  const s = get("SELECT * FROM sessions WHERE token=?", sha(t)); if (!s || s.expires < now()) return null;
  const u = get("SELECT * FROM users WHERE id=? AND disabled=0", s.user_id); return u || null;
}
function anonId(req, res) {
  let a = cookies(req).calyra_anon;
  if (!a || !/^[a-f0-9]{32}$/.test(a)) { a = crypto.randomBytes(16).toString("hex"); setCookie(res, "calyra_anon", a, 30 * 86400); }
  return a;
}
const pubUser = (u) => u && { id: u.id, email: u.email, first: u.first, last: u.last, phone: u.phone, address: J(u.address), created: u.created, role: u.role };
const isStaff = (u) => u && (u.role === "admin" || u.role === "support");
const audit = (staff, action, target) => run("INSERT INTO audit(staff_id,action,target,at) VALUES(?,?,?,?)", staff ? staff.id : null, action, target || null, now());

/* ---------- shapes returned to the browser (match site/assets/js/api.js) ---------- */
const shapeIntake = (r) => ({ id: r.id, category: r.category, answers: J(r.answers) || {}, bmi: r.bmi, age: r.age, flags: J(r.flags) || [], submittedAt: r.created });
const shapeOrder = (o) => ({ id: o.id, created: o.created, cat: o.cat, product: o.product, name: o.name, months: o.months, rate: o.rate, total: o.total, status: o.status, address: J(o.address), paid: !!o.paid, tracking: o.tracking,
  events: all("SELECT at,status,note FROM order_events WHERE order_id=? ORDER BY id", o.id) });
const shapeSub = (s) => ({ cat: s.cat, product: s.product, name: s.name, months: s.months, rate: s.rate, status: s.status, started: s.started, renews: s.renews, next: J(s.next), cancelled: s.cancelled, cancelReason: s.cancel_reason });
const shapeMsg = (m) => ({ id: m.id, from: m.sender === "patient" ? "me" : "team", at: m.at, text: m.text });
const shapeCk = (c) => ({ id: c.id, date: c.date, weight: c.weight, sideEffects: J(c.side_effects) || [], severity: c.severity, note: c.note || "", at: c.at });
function latestIntakes(where, arg) {
  const rows = all(`SELECT * FROM intakes WHERE ${where} ORDER BY id DESC`, arg); const out = {};
  for (const r of rows) if (!out[r.category]) out[r.category] = shapeIntake(r);
  return out;
}
function bundle(u, anon) {
  const intakes = { ...(anon ? latestIntakes("anon=? AND user_id IS NULL", anon) : {}), ...(u ? latestIntakes("user_id=?", u.id) : {}) };
  if (!u) return { user: null, intakes };
  return { user: pubUser(u), intakes,
    orders: all("SELECT * FROM orders WHERE user_id=? ORDER BY created DESC", u.id).map(shapeOrder),
    subscriptions: all("SELECT * FROM subscriptions WHERE user_id=? ORDER BY id", u.id).map(shapeSub),
    messages: all("SELECT * FROM messages WHERE user_id=? ORDER BY id", u.id).map(shapeMsg),
    checkins: all("SELECT * FROM checkins WHERE user_id=? ORDER BY date", u.id).map(shapeCk) };
}
function claimAnon(userId, anon) { if (anon) run("UPDATE intakes SET user_id=? WHERE anon=? AND user_id IS NULL", userId, anon); }
const teamMsg = (userId, text) => run("INSERT INTO messages(user_id,sender,text,at,read_staff) VALUES(?,?,?,?,1)", userId, "team", text, now());

/* ---------- routes ---------- */
const routes = [];
const route = (method, pattern, handler, opts = {}) => routes.push({ method, re: new RegExp("^" + pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"), handler, opts });

route("GET", "/api/health", () => ({ ok: true, backend: "calyra", version: 1 }));
route("GET", "/api/bootstrap", ({ req, res, user }) => bundle(user, anonId(req, res)));

/* auth */
route("POST", "/api/auth/signup", ({ req, res, body }) => {
  const email = norm(body.email);
  if (!String(body.first || "").trim() || !String(body.last || "").trim()) bad("Please enter your first and last name.");
  if (!EMAIL.test(email)) bad("Please enter a valid email address.");
  if (!PW_RULE(body.password)) bad("Use at least 8 characters, including a letter and a number.");
  if (get("SELECT id FROM users WHERE email=?", email)) bad("An account with this email already exists. Log in instead.");
  const id = run("INSERT INTO users(email,first,last,phone,pw,created) VALUES(?,?,?,?,?,?)", email, body.first.trim(), body.last.trim(), String(body.phone || ""), hashPw(body.password), now()).lastInsertRowid;
  claimAnon(id, cookies(req).calyra_anon);
  teamMsg(id, `Welcome to Calyra, ${body.first.trim()}. This is your secure inbox for questions about your care, side effects, dosing or billing.`);
  startSession(res, id);
  return bundle(get("SELECT * FROM users WHERE id=?", id));
});
route("POST", "/api/auth/login", ({ req, res, body }) => {
  const email = norm(body.email);
  if (limited((req.socket.remoteAddress || "") + "|" + email)) bad("Too many attempts. Please wait 15 minutes and try again.", 429);
  const u = get("SELECT * FROM users WHERE email=? AND disabled=0", email);
  if (!u || !checkPw(body.password || "", u.pw)) bad("That email and password don't match an account.", 401);
  claimAnon(u.id, cookies(req).calyra_anon);
  startSession(res, u.id);
  return bundle(u);
});
route("POST", "/api/auth/logout", ({ req, res }) => { const t = cookies(req).calyra_sid; if (t) run("DELETE FROM sessions WHERE token=?", sha(t)); setCookie(res, "calyra_sid", "", 0); return { ok: true }; });
route("POST", "/api/auth/reset", ({ body }) => { if (!EMAIL.test(norm(body.email))) bad("Please enter a valid email address."); /* LAUNCH: email a single-use, expiring link */ return { ok: true, email: norm(body.email) }; });
route("POST", "/api/auth/password", ({ user, body }) => {
  if (!checkPw(body.old || "", user.pw)) bad("Your current password isn't right.");
  if (!PW_RULE(body.new)) bad("Use at least 8 characters, including a letter and a number.");
  run("UPDATE users SET pw=? WHERE id=?", hashPw(body.new), user.id); return { ok: true };
}, { auth: true });
route("PATCH", "/api/me", ({ user, body }) => {
  if (body.first != null && !String(body.first).trim()) bad("First name can't be empty.");
  const u = { first: body.first ?? user.first, last: body.last ?? user.last, phone: body.phone ?? user.phone, address: body.address ? JSON.stringify(body.address) : user.address };
  run("UPDATE users SET first=?,last=?,phone=?,address=? WHERE id=?", String(u.first).trim(), String(u.last).trim(), String(u.phone).trim(), u.address, user.id);
  return pubUser(get("SELECT * FROM users WHERE id=?", user.id));
}, { auth: true });
route("DELETE", "/api/me", ({ res, user }) => { run("DELETE FROM users WHERE id=?", user.id); setCookie(res, "calyra_sid", "", 0); return { ok: true }; }, { auth: true });

/* intakes */
route("POST", "/api/intakes", ({ req, res, user, body }) => {
  if (!CONFIG.catalog[body.category] || CONFIG.catalog[body.category].comingSoon) bad("Unknown category.");
  const id = run("INSERT INTO intakes(user_id,anon,category,answers,bmi,age,flags,created) VALUES(?,?,?,?,?,?,?,?)",
    user ? user.id : null, anonId(req, res), body.category, JSON.stringify(body.answers || {}), body.bmi ?? null, body.age ?? null, JSON.stringify(body.flags || []), now()).lastInsertRowid;
  return shapeIntake(get("SELECT * FROM intakes WHERE id=?", id));
});

/* orders */
route("POST", "/api/orders", ({ user, body }) => {
  const c = body.cart || {}; const p = product(c.product);
  if (!p || !p.prices[c.months]) bad("That plan isn't available.");
  const intake = get("SELECT * FROM intakes WHERE user_id=? AND category=? ORDER BY id DESC LIMIT 1", user.id, p.cat);
  if (!intake) bad("We couldn't find your assessment. Please complete it again.");
  const k = body.consents || {}; if (!k.terms || !k.telehealth || !k.renewal) bad("Please accept the consents to continue.");
  const a = body.address || {}; for (const f of ["line1", "city", "state", "zip"]) if (!String(a[f] || "").trim()) bad("Please complete your shipping address.");
  if (!/^\d{5}(-\d{4})?$/.test(String(a.zip).trim())) bad("Please enter a valid ZIP code.");
  const rate = p.prices[c.months], id = uid("CAL"); // price always from the server catalog, never from the browser
  tx(() => {
    run("INSERT INTO orders(id,user_id,cat,product,name,months,rate,total,status,address,intake_id,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", id, user.id, p.cat, p.key, p.name, +c.months, rate, rate * c.months, "review", JSON.stringify(a), intake.id, now());
    run("INSERT INTO order_events(order_id,at,status,note) VALUES(?,?,?,?)", id, now(), "review", "Order placed. Your assessment is waiting for clinician review.");
    run("UPDATE users SET address=? WHERE id=?", JSON.stringify(a), user.id);
    run(`INSERT INTO subscriptions(user_id,cat,product,name,months,rate,status,started,renews) VALUES(?,?,?,?,?,?,?,?,?)
         ON CONFLICT(user_id,cat) DO UPDATE SET product=excluded.product,name=excluded.name,months=excluded.months,rate=excluded.rate,status='active',started=excluded.started,renews=excluded.renews,next=NULL,cancelled=NULL,cancel_reason=NULL`,
      user.id, p.cat, p.key, p.name, +c.months, rate, "active", now(), addMonths(new Date(), +c.months));
    teamMsg(user.id, `We've received order ${id} for ${p.name}. A licensed clinician in ${J(intake.answers)?.state || "your state"} will review your assessment, and you'll see the outcome here and by email.`);
  });
  // LAUNCH: create a Stripe Checkout Session here and return its URL; mark `paid` from the webhook.
  return shapeOrder(get("SELECT * FROM orders WHERE id=?", id));
}, { auth: true });

/* subscriptions */
route("POST", "/api/subscriptions/:cat/:action", ({ user, body, params }) => {
  const s = get("SELECT * FROM subscriptions WHERE user_id=? AND cat=?", user.id, params.cat) || bad("You don't have an active plan for that treatment.");
  const a = params.action;
  if (a === "pause") { if (s.status !== "active") bad("Only active plans can be paused."); run("UPDATE subscriptions SET status='paused',renews=? WHERE id=?", addMonths(s.renews, 1), s.id); }
  else if (a === "resume") run("UPDATE subscriptions SET status='active' WHERE id=?", s.id);
  else if (a === "cancel") run("UPDATE subscriptions SET status='cancelled',cancelled=?,cancel_reason=? WHERE id=?", now(), String(body.reason || ""), s.id);
  else if (a === "reactivate") run("UPDATE subscriptions SET status='active',cancelled=NULL WHERE id=?", s.id);
  else if (a === "change") { const p = product(body.product); if (!p || p.cat !== s.cat || !p.prices[body.months]) bad("That plan isn't available."); run("UPDATE subscriptions SET next=? WHERE id=?", JSON.stringify({ product: p.key, name: p.name, months: +body.months, rate: p.prices[body.months] }), s.id); }
  else bad("Unknown action.");
  return shapeSub(get("SELECT * FROM subscriptions WHERE id=?", s.id));
}, { auth: true });

/* messages + check-ins */
route("POST", "/api/messages", ({ user, body }) => {
  const t = String(body.text || "").trim(); if (!t) bad("Write a message first."); if (t.length > 2000) bad("Please keep messages under 2,000 characters.");
  const id = run("INSERT INTO messages(user_id,sender,text,at) VALUES(?,?,?,?)", user.id, "patient", t, now()).lastInsertRowid;
  return shapeMsg(get("SELECT * FROM messages WHERE id=?", id));
}, { auth: true });
route("POST", "/api/checkins", ({ user, body }) => {
  if (!body.date || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) bad("Choose a date.");
  if (body.date > now().slice(0, 10)) bad("Check-ins can't be in the future.");
  const w = body.weight === "" || body.weight == null ? null : +body.weight;
  if (w != null && !(w >= 70 && w <= 700)) bad("Enter a weight between 70 and 700 lbs, or leave it blank.");
  run(`INSERT INTO checkins(user_id,date,weight,side_effects,severity,note,at) VALUES(?,?,?,?,?,?,?)
       ON CONFLICT(user_id,date) DO UPDATE SET weight=excluded.weight,side_effects=excluded.side_effects,severity=excluded.severity,note=excluded.note,at=excluded.at`,
    user.id, body.date, w, JSON.stringify(body.sideEffects || []), body.severity || "none", String(body.note || "").trim(), now());
  if (body.severity === "severe") teamMsg(user.id, "You reported severe side effects in your check-in. If you have severe stomach pain that won't go away, chest pain, trouble breathing, swelling of the face or throat, or an erection lasting more than 4 hours, call 911 or go to the nearest emergency room now. Your clinician will also review your check-in.");
  return shapeCk(get("SELECT * FROM checkins WHERE user_id=? AND date=?", user.id, body.date));
}, { auth: true });
route("DELETE", "/api/checkins/:id", ({ user, params }) => { run("DELETE FROM checkins WHERE id=? AND user_id=?", +params.id, user.id); return { ok: true }; }, { auth: true });

/* public forms */
route("POST", "/api/contact", ({ body }) => {
  if (!String(body.name || "").trim()) bad("Please enter your name."); if (!EMAIL.test(norm(body.email))) bad("Please enter a valid email address.");
  if (String(body.message || "").trim().length < 10) bad("Please write a little more so we can help.");
  const ref = uid("REQ"); run("INSERT INTO contacts(ref,name,email,topic,message,at) VALUES(?,?,?,?,?,?)", ref, body.name.trim(), norm(body.email), body.topic || "", body.message.trim(), now()); return { ref };
});
route("POST", "/api/waitlist", ({ body }) => {
  if (!String(body.name || "").trim()) bad("Please enter your first name."); if (!EMAIL.test(norm(body.email))) bad("Please enter a valid email address."); if (!body.consent) bad("Please tick the box so we can email you.");
  run("INSERT INTO waitlist(name,email,interest,at) VALUES(?,?,?,?) ON CONFLICT(email) DO NOTHING", body.name.trim(), norm(body.email), body.interest || "", now()); return { ok: true };
});

/* ---------- admin API ---------- */
const STATUS = ["review", "approved", "shipped", "delivered"];
route("GET", "/api/admin/me", ({ user }) => pubUser(user), { staff: true });
route("GET", "/api/admin/stats", () => {
  const c = (sql, ...a) => get(sql, ...a).n;
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  return {
    patients: c("SELECT COUNT(*) n FROM users WHERE role='patient'"),
    newPatients7d: c("SELECT COUNT(*) n FROM users WHERE role='patient' AND created>=?", since),
    ordersByStatus: Object.fromEntries(all("SELECT status, COUNT(*) n FROM orders GROUP BY status").map((r) => [r.status, r.n])),
    orderValue: c("SELECT COALESCE(SUM(total),0) n FROM orders WHERE status NOT IN ('refunded','cancelled')"),
    orderValue7d: c("SELECT COALESCE(SUM(total),0) n FROM orders WHERE status NOT IN ('refunded','cancelled') AND created>=?", since),
    activeSubs: c("SELECT COUNT(*) n FROM subscriptions WHERE status='active'"),
    mrr: c("SELECT COALESCE(SUM(rate),0) n FROM subscriptions WHERE status='active'"),
    unread: c("SELECT COUNT(*) n FROM messages WHERE sender='patient' AND read_staff=0"),
    openLeads: c("SELECT COUNT(*) n FROM intakes i WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.intake_id=i.id)"),
    contactsOpen: c("SELECT COUNT(*) n FROM contacts WHERE handled=0"),
    waitlist: c("SELECT COUNT(*) n FROM waitlist"),
    byCategory: all("SELECT cat, COUNT(*) n, SUM(total) value FROM orders WHERE status NOT IN ('refunded','cancelled') GROUP BY cat"),
    recentOrders: all("SELECT o.*, u.first, u.last FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.created DESC LIMIT 6").map((o) => ({ ...shapeOrder(o), patient: `${o.first} ${o.last}`, userId: o.user_id })),
  };
}, { staff: true });
route("GET", "/api/admin/orders", ({ url }) => {
  const st = url.searchParams.get("status"), qy = `%${(url.searchParams.get("q") || "").toLowerCase()}%`;
  const rows = all(`SELECT o.*, u.first, u.last, u.email FROM orders o JOIN users u ON u.id=o.user_id
    WHERE (? = '' OR o.status = ?) AND (lower(o.id) LIKE ? OR lower(u.first||' '||u.last) LIKE ? OR lower(u.email) LIKE ?) ORDER BY o.created DESC LIMIT 500`, st || "", st || "", qy, qy, qy);
  return rows.map((o) => ({ ...shapeOrder(o), patient: `${o.first} ${o.last}`, email: o.email, userId: o.user_id }));
}, { staff: true });
route("POST", "/api/admin/orders/:id/status", ({ user, body, params }) => {
  const o = get("SELECT * FROM orders WHERE id=?", params.id) || bad("Order not found.", 404);
  const to = body.status; if (![...STATUS, "refunded", "cancelled"].includes(to)) bad("Unknown status.");
  const NOTES = { approved: "A clinician approved your treatment plan and sent the prescription to the pharmacy.", shipped: "Your order has shipped in discreet packaging.", delivered: "Your package was delivered.", refunded: "Your order was refunded in full.", cancelled: "Your order was cancelled." };
  tx(() => {
    run("UPDATE orders SET status=?, tracking=COALESCE(?,tracking) WHERE id=?", to, body.tracking || null, o.id);
    const note = [NOTES[to], body.tracking ? `Tracking: ${body.tracking}` : "", body.note ? String(body.note) : ""].filter(Boolean).join(" ");
    run("INSERT INTO order_events(order_id,at,status,note,staff_id) VALUES(?,?,?,?,?)", o.id, now(), to, note, user.id);
    if (to === "refunded" || to === "cancelled") run("UPDATE subscriptions SET status='cancelled',cancelled=?,cancel_reason=? WHERE user_id=? AND cat=?", now(), `Order ${to} by staff`, o.user_id, o.cat);
    if (body.notify !== false) teamMsg(o.user_id, `Update on order ${o.id}: ${note}`);
  });
  audit(user, "order." + to, o.id);
  return shapeOrder(get("SELECT * FROM orders WHERE id=?", o.id));
}, { staff: true });
route("GET", "/api/admin/patients", ({ url }) => {
  const qy = `%${(url.searchParams.get("q") || "").toLowerCase()}%`;
  return all(`SELECT u.id,u.email,u.first,u.last,u.phone,u.created,
      (SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id) orders,
      (SELECT COUNT(*) FROM subscriptions s WHERE s.user_id=u.id AND s.status='active') subs,
      (SELECT COUNT(*) FROM messages m WHERE m.user_id=u.id AND m.sender='patient' AND m.read_staff=0) unread
    FROM users u WHERE u.role='patient' AND (lower(u.first||' '||u.last) LIKE ? OR lower(u.email) LIKE ? OR u.phone LIKE ?) ORDER BY u.created DESC LIMIT 500`, qy, qy, qy);
}, { staff: true });
route("GET", "/api/admin/patients/:id", ({ user, params }) => {
  const u = get("SELECT * FROM users WHERE id=? AND role='patient'", +params.id) || bad("Patient not found.", 404);
  audit(user, "patient.view", String(u.id)); // every PHI view is logged
  return { ...bundle(u), intakesAll: all("SELECT * FROM intakes WHERE user_id=? ORDER BY id DESC", u.id).map(shapeIntake) };
}, { staff: true });
route("GET", "/api/admin/threads", () => all(`SELECT u.id userId, u.first, u.last, u.email,
    (SELECT text FROM messages m WHERE m.user_id=u.id ORDER BY id DESC LIMIT 1) lastText,
    (SELECT at FROM messages m WHERE m.user_id=u.id ORDER BY id DESC LIMIT 1) at,
    (SELECT sender FROM messages m WHERE m.user_id=u.id ORDER BY id DESC LIMIT 1) lastSender,
    (SELECT COUNT(*) FROM messages m WHERE m.user_id=u.id AND m.sender='patient' AND m.read_staff=0) unread
  FROM users u WHERE u.role='patient' AND EXISTS (SELECT 1 FROM messages m WHERE m.user_id=u.id) ORDER BY at DESC`), { staff: true });
route("GET", "/api/admin/threads/:id", ({ user, params }) => {
  const u = get("SELECT id,first,last,email FROM users WHERE id=?", +params.id) || bad("Patient not found.", 404);
  run("UPDATE messages SET read_staff=1 WHERE user_id=? AND sender='patient'", u.id); audit(user, "thread.view", String(u.id));
  return { patient: u, messages: all("SELECT m.*, s.first staff_first FROM messages m LEFT JOIN users s ON s.id=m.staff_id WHERE m.user_id=? ORDER BY m.id", u.id).map((m) => ({ ...shapeMsg(m), staff: m.staff_first })) };
}, { staff: true });
route("POST", "/api/admin/threads/:id", ({ user, body, params }) => {
  const t = String(body.text || "").trim(); if (!t) bad("Write a reply first.");
  get("SELECT id FROM users WHERE id=?", +params.id) || bad("Patient not found.", 404);
  run("INSERT INTO messages(user_id,sender,staff_id,text,at,read_staff) VALUES(?,?,?,?,?,1)", +params.id, "team", user.id, t, now());
  audit(user, "message.reply", params.id); return { ok: true };
}, { staff: true });
route("GET", "/api/admin/leads", () => all(`SELECT i.*, u.first, u.last, u.email FROM intakes i LEFT JOIN users u ON u.id=i.user_id
  WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.intake_id=i.id) ORDER BY i.id DESC LIMIT 300`).map((r) => ({ ...shapeIntake(r), patient: r.first ? `${r.first} ${r.last}` : null, email: r.email, userId: r.user_id })), { staff: true });
route("GET", "/api/admin/subscriptions", () => all("SELECT s.*, u.first, u.last, u.email FROM subscriptions s JOIN users u ON u.id=s.user_id ORDER BY s.renews").map((s) => ({ ...shapeSub(s), patient: `${s.first} ${s.last}`, email: s.email, userId: s.user_id })), { staff: true });
route("GET", "/api/admin/contacts", () => all("SELECT * FROM contacts ORDER BY handled, id DESC LIMIT 500"), { staff: true });
route("POST", "/api/admin/contacts/:id/handled", ({ user, params }) => { run("UPDATE contacts SET handled=1 WHERE id=?", +params.id); audit(user, "contact.handled", params.id); return { ok: true }; }, { staff: true });
route("GET", "/api/admin/waitlist", () => all("SELECT * FROM waitlist ORDER BY id DESC"), { staff: true });
route("GET", "/api/admin/audit", () => all("SELECT a.*, u.email staff FROM audit a LEFT JOIN users u ON u.id=a.staff_id ORDER BY a.id DESC LIMIT 300"), { admin: true });
route("GET", "/api/admin/staff", () => all("SELECT id,email,first,last,role,created,disabled FROM users WHERE role IN ('admin','support') ORDER BY id"), { admin: true });
route("POST", "/api/admin/staff", ({ user, body }) => {
  const email = norm(body.email); if (!EMAIL.test(email)) bad("Enter a valid email."); if (!["admin", "support"].includes(body.role)) bad("Choose a role.");
  if (!PW_RULE(body.password)) bad("Use at least 8 characters, including a letter and a number.");
  if (get("SELECT id FROM users WHERE email=?", email)) bad("That email already has an account.");
  run("INSERT INTO users(email,first,last,pw,role,created) VALUES(?,?,?,?,?,?)", email, String(body.first || "Staff").trim(), String(body.last || "").trim() || "-", hashPw(body.password), body.role, now());
  audit(user, "staff.create", email); return { ok: true };
}, { admin: true });
route("POST", "/api/admin/staff/:id/disable", ({ user, params }) => {
  if (+params.id === user.id) bad("You can't disable your own account.");
  run("UPDATE users SET disabled=1 WHERE id=? AND role IN ('admin','support')", +params.id); run("DELETE FROM sessions WHERE user_id=?", +params.id);
  audit(user, "staff.disable", params.id); return { ok: true };
}, { admin: true });

/* ---------- static files ---------- */
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".xml": "application/xml", ".txt": "text/plain", ".ico": "image/x-icon" };
function serveStatic(req, res, pathname) {
  let p = path.normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, "");
  if (p === "" || p.endsWith(path.sep) || p.endsWith("/")) p = path.join(p, "index.html");
  let file = path.join(SITE, p);
  if (!file.startsWith(SITE)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!fs.existsSync(file)) { res.writeHead(404, { "Content-Type": TYPES[".html"] }); return fs.createReadStream(path.join(SITE, "404.html")).pipe(res); }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": /\.(html)$/.test(file) ? "no-cache" : "public, max-age=300" });
  fs.createReadStream(file).pipe(res);
}

/* ---------- server ---------- */
const server = http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  const url = new URL(req.url, "http://localhost");
  if (!url.pathname.startsWith("/api/")) return serveStatic(req, res, url.pathname);
  res.setHeader("Cache-Control", "no-store");
  const send = (status, data) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(data)); };
  try {
    const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
    if (!r) return send(404, { error: "Not found" });
    // CSRF: state-changing requests must come from our own pages (custom header + same-site cookies)
    if (req.method !== "GET" && req.headers["x-calyra"] !== "1") return send(403, { error: "Forbidden" });
    let body = {};
    if (req.method !== "GET") {
      let raw = ""; for await (const chunk of req) { raw += chunk; if (raw.length > 1e6) return send(413, { error: "Too large" }); }
      body = raw ? JSON.parse(raw) : {};
    }
    const user = currentUser(req);
    if (r.opts.auth && !user) return send(401, { error: "Please log in again." });
    if (r.opts.staff && !isStaff(user)) return send(user ? 403 : 401, { error: "Staff access only." });
    if (r.opts.admin && !(user && user.role === "admin")) return send(user ? 403 : 401, { error: "Admin access only." });
    const out = await r.handler({ req, res, url, body, user, params: url.pathname.match(r.re).groups || {} });
    send(200, out);
  } catch (e) {
    if (e instanceof HttpError) return send(e.status, { error: e.message });
    if (e instanceof SyntaxError) return send(400, { error: "Invalid request." });
    console.error(e); send(500, { error: "Something went wrong. Please try again." });
  }
});
if (require.main === module) server.listen(PORT, HOST, () => console.log(`Calyra backend on http://${HOST}:${PORT}  (admin: /admin/)`));
module.exports = { server, hashPw };
