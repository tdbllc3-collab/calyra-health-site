/* Calyra admin dashboard. Talks only to /api/admin/* on the Calyra server (server/server.js).
   Everything shown is escaped; patient views are audit-logged by the server. */
(function () {
  const C = window.CONFIG;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => "$" + Number(n || 0).toLocaleString("en-US");
  const dt = (iso, time) => iso ? new Date(iso).toLocaleString("en-US", time ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric", year: "numeric" }) : "–";
  const catLabel = (k) => (C.catalog[k] || {}).label || k;
  const STATUS_LABEL = { review: "Clinician review", approved: "Prescribed", shipped: "Shipped", delivered: "Delivered", refunded: "Refunded", cancelled: "Cancelled" };
  const pill = (s, label) => `<span class="pill ${esc(s)}">${esc(label || STATUS_LABEL[s] || s)}</span>`;
  const view = $("#view");
  let me = null;

  async function api(method, path, body) {
    const r = await fetch("../api/" + path, { method, credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Calyra": "1" }, body: body ? JSON.stringify(body) : undefined });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401) { showLogin(); throw new Error(data.error || "Please sign in."); }
    if (!r.ok) throw new Error(data.error || "Something went wrong.");
    return data;
  }
  function toast(msg, err) { const t = $("#toast"); t.textContent = msg; t.className = "ad-toast show" + (err ? " err" : ""); clearTimeout(t._h); t._h = setTimeout(() => (t.className = "ad-toast"), 2800); }
  const fail = (e) => toast(e.message || "Something went wrong.", true);

  /* ---------------- boot ---------------- */
  async function boot() {
    try { const h = await fetch("../api/health", { cache: "no-store" }); const j = await h.json(); if (j.backend !== "calyra") throw 0; }
    catch (e) { $("#nobackend").hidden = false; return; }
    try { me = await api("GET", "admin/me"); showApp(); }
    catch (e) { if (!$("#login").hidden) return; showLogin(e.message.includes("Staff") ? "This account doesn't have staff access." : ""); }
  }
  function showLogin(msg) { $("#app").hidden = true; $("#login").hidden = false; const er = $("#login-err"); er.hidden = !msg; er.textContent = msg || ""; }
  $("#f-login").addEventListener("submit", async (e) => {
    e.preventDefault(); const f = e.target, btn = $("button", f); btn.disabled = true;
    try { await api("POST", "auth/login", { email: f.email.value, password: f.password.value }); me = await api("GET", "admin/me"); f.reset(); showApp(); }
    catch (err) { showLogin(err.message.includes("Staff") ? "This account doesn't have staff access." : err.message); }
    btn.disabled = false;
  });
  $("#logout").addEventListener("click", async () => { await api("POST", "auth/logout").catch(() => {}); me = null; showLogin(); });
  function showApp() {
    $("#login").hidden = true; $("#app").hidden = false;
    $("#who").textContent = `${me.first} ${me.last} · ${me.role}`;
    $$("[data-admin]").forEach((a) => (a.hidden = me.role !== "admin"));
    route(); badges();
  }
  async function badges() {
    try { const s = await api("GET", "admin/stats");
      const set = (k, v) => { const b = $(`[data-badge="${k}"]`); if (b) b.textContent = v || ""; };
      set("review", s.ordersByStatus.review); set("unread", s.unread); set("leads", s.openLeads); set("contacts", s.contactsOpen);
    } catch (e) {}
  }
  setInterval(() => { if (me && !document.hidden) badges(); }, 30000);

  /* ---------------- router ---------------- */
  const VIEWS = { overview, orders, patients, messages, leads, subscriptions, contacts, waitlist, staff, audit };
  function route() {
    if (!me) return;
    const [name, arg] = location.hash.slice(1).split("/"); const v = VIEWS[name] ? name : "overview";
    $$("#nav a").forEach((a) => a.setAttribute("aria-current", a.dataset.v === v ? "page" : "false"));
    view.innerHTML = '<p class="muted">Loading…</p>';
    VIEWS[v](arg).catch(fail);
  }
  addEventListener("hashchange", route);
  const head = (title, sub, right = "") => `<div class="ad-head"><div><h1>${title}</h1>${sub ? `<p class="muted">${sub}</p>` : ""}</div>${right}</div>`;
  const table = (cols, rows, cls = "") => `<div class="tbl-wrap"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody class="${cls}">${rows.length ? rows.join("") : `<tr><td colspan="${cols.length}" class="empty">Nothing here yet.</td></tr>`}</tbody></table></div>`;

  /* ---------------- overview ---------------- */
  async function overview() {
    const s = await api("GET", "admin/stats");
    const total = Object.values(s.ordersByStatus).reduce((a, b) => a + b, 0) || 1;
    const COL = { review: "#ffcb56", approved: "#ff933e", shipped: "#73a5ca", delivered: "#2c5f86", refunded: "#b4382a", cancelled: "#9aa3b2" };
    const stat = (label, val, sub, hot) => `<div class="ad-card ad-stat${hot ? " hot" : ""}"><small>${label}</small><b>${val}</b><span>${sub}</span></div>`;
    view.innerHTML = head(`Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}, ${esc(me.first)}`, "Here's what needs attention today.") + `
      <div class="ad-grid">
        ${stat("Awaiting review", s.ordersByStatus.review || 0, "orders to send to clinicians", (s.ordersByStatus.review || 0) > 0)}
        ${stat("Unread messages", s.unread, "from patients", s.unread > 0)}
        ${stat("Open assessments", s.openLeads, "finished, no order yet")}
        ${stat("Contact inbox", s.contactsOpen, "unhandled", s.contactsOpen > 0)}
        ${stat("Patients", s.patients, `+${s.newPatients7d} in the last 7 days`)}
        ${stat("Order value", money(s.orderValue), `${money(s.orderValue7d)} in the last 7 days`)}
        ${stat("Active plans", s.activeSubs, `${money(s.mrr)} / month at current rates`)}
        ${stat("Peptide waitlist", s.waitlist, "people")}
      </div>
      <div class="ad-two">
        <div class="ad-card"><h3>Recent orders</h3>${table(["Order", "Patient", "Treatment", "Total", "Status"], s.recentOrders.map((o) => `<tr class="click" data-order="${esc(o.id)}"><td>${esc(o.id)}<br><small class="muted">${dt(o.created, 1)}</small></td><td>${esc(o.patient)}</td><td>${esc(o.name)}</td><td>${money(o.total)}</td><td>${pill(o.status)}</td></tr>`), "orders-body")}</div>
        <div class="ad-card"><h3>Order pipeline</h3>
          <div class="pipe">${Object.entries(s.ordersByStatus).map(([k, n]) => `<i style="width:${(n / total) * 100}%;background:${COL[k] || "#aaa"}" title="${esc(STATUS_LABEL[k] || k)}: ${n}"></i>`).join("")}</div>
          <div class="legend">${Object.entries(s.ordersByStatus).map(([k, n]) => `<span style="--c:${COL[k] || "#aaa"}">${esc(STATUS_LABEL[k] || k)} · ${n}</span>`).join("") || '<span class="muted">No orders yet</span>'}</div>
          <h3 style="margin-top:22px">By category</h3>
          ${s.byCategory.length ? s.byCategory.map((c) => `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)"><span>${esc(catLabel(c.cat))}</span><b>${c.n} · ${money(c.value)}</b></div>`).join("") : '<p class="muted">No orders yet.</p>'}
        </div>
      </div>`;
    $$("[data-order]").forEach((r) => r.addEventListener("click", () => openOrder(r.dataset.order)));
  }

  /* ---------------- orders ---------------- */
  let orderFilter = "review", orderQ = "";
  async function orders() {
    const list = await api("GET", `admin/orders?status=${encodeURIComponent(orderFilter)}&q=${encodeURIComponent(orderQ)}`);
    const F = [["review", "Awaiting review"], ["approved", "Prescribed"], ["shipped", "Shipped"], ["delivered", "Delivered"], ["refunded", "Refunded"], ["", "All"]];
    view.innerHTML = head("Orders", "Move each order through clinician review, prescription, shipping and delivery.") + `
      <div class="ad-tools"><input type="search" id="oq" placeholder="Search order, patient or email" value="${esc(orderQ)}"><div class="chips">${F.map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${k === orderFilter}">${l}</button>`).join("")}</div></div>
      ${table(["Order", "Patient", "Treatment", "Plan", "Total", "Status", "Placed"], list.map((o) => `<tr class="click" data-order="${esc(o.id)}"><td>${esc(o.id)}</td><td>${esc(o.patient)}<br><small class="muted">${esc(o.email)}</small></td><td>${esc(o.name)}<br><small class="muted">${esc(catLabel(o.cat))}</small></td><td>${o.months === 1 ? "Monthly" : o.months + " months"}</td><td>${money(o.total)}</td><td>${pill(o.status)}</td><td>${dt(o.created, 1)}</td></tr>`))}`;
    $$(".chip").forEach((c) => c.addEventListener("click", () => { orderFilter = c.dataset.f; orders().catch(fail); }));
    let t; $("#oq").addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(() => { orderQ = e.target.value; orders().then(() => { const i = $("#oq"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }).catch(fail); }, 300); });
    $$("[data-order]").forEach((r) => r.addEventListener("click", () => openOrder(r.dataset.order)));
  }
  async function openOrder(id) {
    const list = await api("GET", `admin/orders?q=${encodeURIComponent(id)}`); const o = list.find((x) => x.id === id); if (!o) return toast("Order not found", true);
    const NEXT = { review: [["approved", "Approve · sent to pharmacy", "em"]], approved: [["shipped", "Mark shipped", "em"]], shipped: [["delivered", "Mark delivered", "em"]], delivered: [] };
    const a = o.address || {};
    drawer(`<div class="dr-head"><div><small class="muted">${esc(catLabel(o.cat))}</small><h2>${esc(o.id)}</h2></div><div>${pill(o.status)} <button class="ad-btn sm" data-close>Close</button></div></div>
      <dl class="kv"><dt>Patient</dt><dd><a href="#patients/${o.userId}" data-close>${esc(o.patient)}</a> · ${esc(o.email)}</dd><dt>Treatment</dt><dd>${esc(o.name)}</dd><dt>Plan</dt><dd>${o.months === 1 ? "Monthly" : o.months + " months"} · ${money(o.rate)}/mo</dd><dt>Total</dt><dd>${money(o.total)} ${o.paid ? pill("approved", "Paid") : pill("review", "Not charged (Stripe not connected)")}</dd>
        <dt>Ship to</dt><dd>${esc([a.line1, a.line2, a.city, `${a.state || ""} ${a.zip || ""}`].filter(Boolean).join(", "))}</dd>${o.tracking ? `<dt>Tracking</dt><dd>${esc(o.tracking)}</dd>` : ""}</dl>
      ${(NEXT[o.status] || []).length || !["refunded", "cancelled"].includes(o.status) ? `<div class="dr-sec"><h3>Update order</h3>
        ${o.status === "approved" ? '<label>Tracking number<input id="trk" placeholder="e.g. 9400 1000 0000 0000 0000 00"></label>' : ""}
        <label style="margin-top:10px">Note to patient <span class="muted" style="font-weight:400">(optional)</span><textarea id="onote" rows="2"></textarea></label>
        <label style="display:flex;gap:8px;align-items:center;margin-top:8px;font-weight:500"><input type="checkbox" id="notify" checked style="width:auto"> Message the patient about this update</label>
        <div class="actions">${(NEXT[o.status] || []).map(([s, l, c]) => `<button class="ad-btn ${c}" data-to="${s}">${l}</button>`).join("")}
          ${!["refunded", "cancelled", "delivered"].includes(o.status) ? '<button class="ad-btn danger" data-to="cancelled">Cancel order</button>' : ""}
          ${!["refunded", "cancelled"].includes(o.status) ? '<button class="ad-btn danger" data-to="refunded">Refund</button>' : ""}</div></div>` : ""}
      <div class="dr-sec"><h3>History</h3><ul class="events">${o.events.slice().reverse().map((e) => `<li><b>${esc(STATUS_LABEL[e.status] || e.status)}</b> · ${esc(e.note || "")}<small>${dt(e.at, 1)}</small></li>`).join("")}</ul></div>`);
    $$("[data-to]").forEach((b) => b.addEventListener("click", async () => {
      const to = b.dataset.to;
      if ((to === "refunded" || to === "cancelled") && !confirm(`${to === "refunded" ? "Refund" : "Cancel"} order ${o.id}? This also cancels the patient's plan.`)) return;
      if (to === "shipped" && !$("#trk").value.trim()) return toast("Add a tracking number first", true);
      b.disabled = true;
      try { await api("POST", `admin/orders/${encodeURIComponent(o.id)}/status`, { status: to, tracking: $("#trk")?.value.trim() || undefined, note: $("#onote").value.trim() || undefined, notify: $("#notify").checked });
        toast(`Order ${STATUS_LABEL[to].toLowerCase()}`); closeDrawer(); route(); badges(); }
      catch (e) { fail(e); b.disabled = false; }
    }));
  }

  /* ---------------- patients ---------------- */
  let patQ = "";
  async function patients(id) {
    if (id) return patientDetail(id);
    const list = await api("GET", "admin/patients?q=" + encodeURIComponent(patQ));
    view.innerHTML = head("Patients", "Opening a patient record is recorded in the audit log.") + `<div class="ad-tools"><input type="search" id="pq" placeholder="Search name, email or phone" value="${esc(patQ)}"></div>
      ${table(["Patient", "Email", "Phone", "Orders", "Active plans", "Unread", "Joined"], list.map((p) => `<tr class="click" data-p="${p.id}"><td><b>${esc(p.first)} ${esc(p.last)}</b></td><td>${esc(p.email)}</td><td>${esc(p.phone || "–")}</td><td>${p.orders}</td><td>${p.subs}</td><td>${p.unread ? `<span class="pill review">${p.unread}</span>` : "–"}</td><td>${dt(p.created)}</td></tr>`))}`;
    $$("[data-p]").forEach((r) => r.addEventListener("click", () => (location.hash = "patients/" + r.dataset.p)));
    let t; $("#pq").addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(() => { patQ = e.target.value; patients().then(() => { const i = $("#pq"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }).catch(fail); }, 300); });
  }
  const human = (k) => k.replace(/_/g, " ").replace(/\b(bmi|bp|hr|glp|ed|dob|rx)\b/gi, (m) => m.toUpperCase()).replace(/^\w/, (c) => c.toUpperCase());
  const answersHTML = (a) => `<div class="answers">${Object.entries(a || {}).filter(([k]) => !["consent"].includes(k)).map(([k, v]) => `<div><span>${esc(human(k))}</span><span>${esc(Array.isArray(v) ? v.join(", ") : v === true ? "Yes" : v)}</span></div>`).join("")}</div>`;
  async function patientDetail(id) {
    const d = await api("GET", "admin/patients/" + encodeURIComponent(id)); const u = d.user, a = u.address || {};
    const ws = d.checkins.filter((c) => c.weight != null);
    view.innerHTML = head(`${esc(u.first)} ${esc(u.last)}`, `${esc(u.email)} · ${esc(u.phone || "no phone")} · joined ${dt(u.created)}`, `<div class="actions"><a class="ad-btn" href="#patients">← All patients</a><a class="ad-btn primary" href="#messages/${u.id}">Message</a></div>`) + `
      <div class="ad-two"><div>
        <div class="ad-card"><h3>Assessments</h3>${d.intakesAll.length ? d.intakesAll.map((i) => `<details style="margin-top:10px" ${i === d.intakesAll[0] ? "open" : ""}><summary><b>${esc(catLabel(i.category))}</b> · ${dt(i.submittedAt, 1)}${i.bmi ? ` · BMI ${i.bmi}` : ""}${i.age ? ` · age ${i.age}` : ""} ${i.flags.map((f) => `<span class="flag">${esc(f.replace(/_/g, " "))}</span>`).join("")}</summary>${answersHTML(i.answers)}</details>`).join("") : '<p class="muted">None.</p>'}</div>
        <div class="ad-card" style="margin-top:14px"><h3>Orders</h3>${table(["Order", "Treatment", "Total", "Status", "Placed"], d.orders.map((o) => `<tr class="click" data-order="${esc(o.id)}"><td>${esc(o.id)}</td><td>${esc(o.name)}</td><td>${money(o.total)}</td><td>${pill(o.status)}</td><td>${dt(o.created)}</td></tr>`))}</div>
      </div><div>
        <div class="ad-card"><h3>Shipping address</h3><p>${esc([a.line1, a.line2, a.city, `${a.state || ""} ${a.zip || ""}`].filter(Boolean).join(", ")) || '<span class="muted">Not provided yet</span>'}</p></div>
        <div class="ad-card" style="margin-top:14px"><h3>Plans</h3>${d.subscriptions.length ? d.subscriptions.map((s) => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><b>${esc(s.name)}</b> ${pill(s.status, s.status)}<br><small class="muted">${money(s.rate)}/mo · ${s.months === 1 ? "monthly" : s.months + " months"} · renews ${dt(s.renews)}${s.cancelReason ? " · reason: " + esc(s.cancelReason) : ""}${s.next ? ` · next: ${esc(s.next.name)}` : ""}</small></div>`).join("") : '<p class="muted">None.</p>'}</div>
        <div class="ad-card" style="margin-top:14px"><h3>Check-ins</h3>${d.checkins.length ? d.checkins.slice().reverse().map((c) => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><b>${dt(c.date + "T12:00:00")}</b>${c.weight != null ? ` · ${c.weight} lbs` : ""} ${c.severity === "severe" ? '<span class="flag">severe</span>' : `<small class="muted">${esc(c.severity)}</small>`}<br><small class="muted">${esc(c.sideEffects.join(", "))}${c.note ? " · " + esc(c.note) : ""}</small></div>`).join("") + (ws.length >= 2 ? `<p class="muted" style="margin-top:8px">Weight change: ${(ws[ws.length - 1].weight - ws[0].weight).toFixed(1)} lbs</p>` : "") : '<p class="muted">None.</p>'}</div>
      </div></div>`;
    $$("[data-order]").forEach((r) => r.addEventListener("click", () => openOrder(r.dataset.order)));
  }

  /* ---------------- messages ---------------- */
  async function messages(id) {
    const threads = await api("GET", "admin/threads");
    view.innerHTML = head("Messages", "Replies appear in the patient's portal inbox.") + `<div class="msg-app"><div class="threads">${threads.length ? threads.map((t) => `<button class="thread ${String(t.userId) === String(id) ? "on" : ""}" data-t="${t.userId}"><b>${esc(t.first)} ${esc(t.last)} ${t.unread ? `<i>${t.unread}</i>` : ""}</b><span>${t.lastSender === "team" ? "Care team: " : ""}${esc(t.lastText)}</span><span>${dt(t.at, 1)}</span></button>`).join("") : '<p class="empty">No conversations yet.</p>'}</div><div class="convo" id="convo"><p class="empty">Choose a conversation.</p></div></div>`;
    $$("[data-t]").forEach((b) => b.addEventListener("click", () => (location.hash = "messages/" + b.dataset.t)));
    if (id) openThread(id);
  }
  async function openThread(id) {
    const d = await api("GET", "admin/threads/" + encodeURIComponent(id));
    const box = $("#convo");
    box.innerHTML = `<div style="padding:14px 18px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between"><b>${esc(d.patient.first)} ${esc(d.patient.last)}</b><a href="#patients/${d.patient.id}" class="muted">View patient →</a></div>
      <div class="convo-log" id="log">${d.messages.map((m) => `<div class="bub ${m.from === "team" ? "team" : ""}"><small>${m.from === "team" ? esc(m.staff ? m.staff + " · care team" : "Care team (automatic)") : esc(d.patient.first)} · ${dt(m.at, 1)}</small>${esc(m.text)}</div>`).join("")}</div>
      <form class="convo-form" id="reply"><textarea name="text" placeholder="Write a reply… (never share another patient's information)" maxlength="2000"></textarea><div style="display:flex;justify-content:space-between;align-items:center"><small class="muted">Clinical questions must be answered by a licensed clinician.</small><button class="ad-btn primary" type="submit">Send reply</button></div></form>`;
    $("#log").scrollTop = 1e9;
    $("#reply").addEventListener("submit", async (e) => {
      e.preventDefault(); const t = e.target.text.value.trim(); if (!t) return;
      try { await api("POST", "admin/threads/" + encodeURIComponent(id), { text: t }); toast("Reply sent"); messages(id); badges(); } catch (err) { fail(err); }
    });
    badges();
  }

  /* ---------------- assessments (leads) ---------------- */
  async function leads() {
    const list = await api("GET", "admin/leads");
    view.innerHTML = head("Assessments", "Finished assessments that haven't become an order yet. Anonymous ones belong to visitors who didn't create an account.") +
      table(["Submitted", "Category", "Who", "BMI / age", "Flags", ""], list.map((i, n) => `<tr><td>${dt(i.submittedAt, 1)}</td><td>${esc(catLabel(i.category))}</td><td>${i.patient ? `<a href="#patients/${i.userId}">${esc(i.patient)}</a>` : `<span class="muted">${esc(i.answers.first_name || "Anonymous")} ${esc(i.answers.email || "")}</span>`}</td><td>${i.bmi ?? "–"} / ${i.age ?? "–"}</td><td>${i.flags.map((f) => `<span class="flag">${esc(f.replace(/_/g, " "))}</span>`).join("") || "–"}</td><td><button class="ad-btn sm" data-lead="${n}">Answers</button></td></tr>`));
    $$("[data-lead]").forEach((b) => b.addEventListener("click", () => { const i = list[+b.dataset.lead]; drawer(`<div class="dr-head"><div><small class="muted">${esc(catLabel(i.category))} · ${dt(i.submittedAt, 1)}</small><h2>Assessment answers</h2></div><button class="ad-btn sm" data-close>Close</button></div>${answersHTML(i.answers)}`); }));
  }

  /* ---------------- subscriptions, contacts, waitlist ---------------- */
  async function subscriptions() {
    const list = await api("GET", "admin/subscriptions");
    view.innerHTML = head("Subscriptions", "Plans renew automatically until the patient cancels. Billing runs through Stripe once connected.") +
      table(["Patient", "Treatment", "Plan", "Status", "Renews / ends", "Notes"], list.map((s) => `<tr><td><a href="#patients/${s.userId}">${esc(s.patient)}</a><br><small class="muted">${esc(s.email)}</small></td><td>${esc(s.name)}<br><small class="muted">${esc(catLabel(s.cat))}</small></td><td>${money(s.rate)}/mo · ${s.months === 1 ? "monthly" : s.months + " mo"}</td><td>${pill(s.status, s.status)}</td><td>${dt(s.renews)}</td><td><small>${s.next ? "Next: " + esc(s.next.name) + " · " : ""}${s.cancelReason ? "Reason: " + esc(s.cancelReason) : ""}</small></td></tr>`));
  }
  async function contacts() {
    const list = await api("GET", "admin/contacts");
    view.innerHTML = head("Contact inbox", "Messages from the public contact form. Reply by email.") +
      table(["Received", "From", "Topic", "Message", ""], list.map((c) => `<tr style="${c.handled ? "opacity:.55" : ""}"><td>${dt(c.at, 1)}<br><small class="muted">${esc(c.ref)}</small></td><td>${esc(c.name)}<br><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></td><td>${esc(c.topic)}</td><td style="max-width:420px;white-space:pre-wrap">${esc(c.message)}</td><td>${c.handled ? pill("approved", "Handled") : `<button class="ad-btn sm em" data-h="${c.id}">Mark handled</button>`}</td></tr>`));
    $$("[data-h]").forEach((b) => b.addEventListener("click", async () => { try { await api("POST", `admin/contacts/${b.dataset.h}/handled`); toast("Marked handled"); contacts(); badges(); } catch (e) { fail(e); } }));
  }
  async function waitlist() {
    const list = await api("GET", "admin/waitlist");
    view.innerHTML = head("Peptide waitlist", `${list.length} ${list.length === 1 ? "person" : "people"} asked to hear when peptides launch.`, `<button class="ad-btn primary" id="csv">Export CSV</button>`) +
      table(["Joined", "Name", "Email", "Interest"], list.map((w) => `<tr><td>${dt(w.at)}</td><td>${esc(w.name)}</td><td>${esc(w.email)}</td><td>${esc(w.interest || "–")}</td></tr>`));
    $("#csv").addEventListener("click", () => {
      const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const csv = ["joined,name,email,interest", ...list.map((w) => [w.at, w.name, w.email, w.interest].map(q).join(","))].join("\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "calyra-peptide-waitlist.csv"; a.click();
    });
  }

  /* ---------------- staff + audit (admin only) ---------------- */
  async function staff() {
    if (me.role !== "admin") { view.innerHTML = head("Staff", "Admins only."); return; }
    const list = await api("GET", "admin/staff");
    view.innerHTML = head("Staff", "Support can see patients, orders and messages. Admins can also manage staff and read the audit log.") + `<div class="ad-two"><div>
      ${table(["Name", "Email", "Role", "Since", ""], list.map((s) => `<tr style="${s.disabled ? "opacity:.5" : ""}"><td>${esc(s.first)} ${esc(s.last)}</td><td>${esc(s.email)}</td><td>${pill(s.role === "admin" ? "shipped" : "approved", s.role)}</td><td>${dt(s.created)}</td><td>${s.disabled ? "Disabled" : s.id === me.id ? '<span class="muted">You</span>' : `<button class="ad-btn sm danger" data-dis="${s.id}">Disable</button>`}</td></tr>`))}</div>
      <form class="ad-card" id="f-staff" style="display:grid;gap:12px;align-content:start"><h3>Add staff member</h3>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><label>First name<input name="first" required></label><label>Last name<input name="last" required></label></div>
        <label>Email<input name="email" type="email" required></label>
        <label>Role<select name="role"><option value="support">Support</option><option value="admin">Admin</option></select></label>
        <label>Temporary password<input name="password" type="text" minlength="8" placeholder="At least 8 characters, a letter and a number" required></label>
        <button class="ad-btn primary" type="submit">Add staff member</button></form></div>`;
    $("#f-staff").addEventListener("submit", async (e) => { e.preventDefault(); const f = e.target; try { await api("POST", "admin/staff", Object.fromEntries(new FormData(f))); toast("Staff member added"); staff(); } catch (err) { fail(err); } });
    $$("[data-dis]").forEach((b) => b.addEventListener("click", async () => { if (!confirm("Disable this staff account? They'll be signed out immediately.")) return; try { await api("POST", `admin/staff/${b.dataset.dis}/disable`); toast("Disabled"); staff(); } catch (e) { fail(e); } }));
  }
  async function audit() {
    if (me.role !== "admin") { view.innerHTML = head("Audit log", "Admins only."); return; }
    const list = await api("GET", "admin/audit");
    view.innerHTML = head("Audit log", "Every patient record view and staff action, newest first.") + table(["When", "Staff", "Action", "Target"], list.map((a) => `<tr><td>${dt(a.at, 1)}</td><td>${esc(a.staff || "–")}</td><td><code>${esc(a.action)}</code></td><td>${esc(a.target || "")}</td></tr>`));
  }

  /* ---------------- drawer ---------------- */
  function drawer(html) { $("#drawer-card").innerHTML = html; $("#drawer").hidden = false; $$("[data-close]", $("#drawer")).forEach((b) => b.addEventListener("click", closeDrawer)); }
  function closeDrawer() { $("#drawer").hidden = true; }
  $("#drawer").addEventListener("click", (e) => { if (e.target.id === "drawer") closeDrawer(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

  boot();
})();
