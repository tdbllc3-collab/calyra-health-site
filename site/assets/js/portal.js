/* Patient portal (account/index.html). Hash-routed tabs; every read/write goes through API. */
API.ready.then(function () {
  const C = window.CONFIG, { $, $$, esc, money, fmtDate, toast, setBusy, showError, formData, isPreview } = window.UI;
  if (!API.me()) { location.replace("../login.html?next=account/index.html"); return; }
  const view = $("#portal");
  const TABS = ["overview", "orders", "messages", "checkins", "plans", "profile"];
  const SEEN = "calyra_msgs_seen";
  const today = () => new Date().toISOString().slice(0, 10);
  const catLabel = (k) => (C.catalog[k] || {}).label || k;
  const statusPill = (s) => `<span class="pill pill-${s}">${esc(API.STATUS_LABEL[s] || s)}</span>`;

  $("#pu-name").textContent = API.me().first + " " + API.me().last;
  $("#logout").addEventListener("click", () => { API.logout().then(() => (location.href = "../index.html")); });

  function unread() {
    let seen = 0; try { seen = +localStorage.getItem(SEEN) || 0; } catch (e) {}
    return API.messages().filter((m) => m.from !== "me" && Date.parse(m.at) > seen).length;
  }
  function badge() { const n = unread(), b = $("#msg-badge"); b.hidden = !n; b.textContent = n; }

  function tracker(o) {
    const i = API.STATUS.indexOf(o.status);
    return `<ol class="track">${API.STATUS.map((s, j) => `<li class="${j < i ? "done" : j === i ? "now" : ""}"><span></span>${esc(API.STATUS_LABEL[s])}</li>`).join("")}</ol>`;
  }

  /* ---------------- views ---------------- */
  const V = {
    overview() {
      const me = API.me(), orders = API.orders(), subs = API.subscriptions(), cks = API.checkins();
      const latest = orders[0];
      const owned = new Set(subs.filter((s) => s.status !== "cancelled").map((s) => s.cat));
      const intakes = API.intakes();
      const pending = Object.values(intakes).filter((i) => !owned.has(i.category) && !orders.some((o) => o.cat === i.category));
      const others = Object.entries(C.catalog).filter(([k, c]) => !owned.has(k) && !c.comingSoon);
      const lastCk = cks[cks.length - 1];
      const nextCk = lastCk ? new Date(Date.parse(lastCk.date) + 28 * 864e5) : null;
      const weights = cks.filter((c) => c.weight != null);
      const start = intakes["weight-loss"] ? +intakes["weight-loss"].answers.weight : weights[0]?.weight;
      const change = start && weights.length ? (weights[weights.length - 1].weight - start) : null;
      return `<h1 class="p-h1">Hi, ${esc(me.first)}</h1>
        ${pending.map((i) => `<div class="notice green" style="margin-bottom:16px"><b>Your ${esc(catLabel(i.category))} assessment is complete.</b> Choose a plan to send it to a clinician. <a href="../results.html?c=${i.category}" style="color:inherit;font-weight:800">Choose a plan →</a></div>`).join("")}
        <div class="p-grid">
          <div class="p-card span2">
            <small>Latest order</small>
            ${latest ? `<div class="p-row"><b>${esc(latest.name)}</b>${statusPill(latest.status)}</div>${tracker(latest)}<a class="p-link" href="#orders">View all orders →</a>`
              : `<p>No orders yet.</p><a class="btn btn-primary btn-sm" href="../quiz.html">Start a treatment</a>`}
          </div>
          <div class="p-card"><small>Messages</small><b class="p-big">${unread() || "No"} new</b><a class="p-link" href="#messages">Open inbox →</a></div>
          <div class="p-card"><small>Next check-in</small><b class="p-big">${nextCk ? (nextCk < new Date() ? "Due now" : fmtDate(nextCk.toISOString(), { month: "short", day: "numeric" })) : "Log your first"}</b><a class="p-link" href="#checkins">Check in →</a></div>
          ${change != null ? `<div class="p-card"><small>Weight change</small><b class="p-big">${change > 0 ? "+" : ""}${change.toFixed(1)} lbs</b><span class="muted" style="font-size:13px">since your assessment</span></div>` : ""}
          <div class="p-card"><small>Active plans</small><b class="p-big">${subs.filter((s) => s.status === "active").length}</b><a class="p-link" href="#plans">Manage →</a></div>
        </div>
        ${others.length ? `<h2 class="p-h2">Add a treatment</h2><div class="p-grid">${others.map(([k, c]) => `<a class="p-card p-add" href="../quiz.html?c=${k}"><b>${esc(c.label)}</b><span>Start assessment →</span></a>`).join("")}<a class="p-card p-add" href="../peptides/index.html"><b>Peptides <span class="soon">Soon</span></b><span>Join the waitlist →</span></a></div>` : ""}`;
    },

    orders() {
      const orders = API.orders();
      if (!orders.length) return `<h1 class="p-h1">Orders</h1><div class="p-card"><p>You haven't placed an order yet.</p><a class="btn btn-primary btn-sm" href="../quiz.html">Start a treatment</a></div>`;
      return `<h1 class="p-h1">Orders</h1>` + orders.map((o) => `<div class="p-card order" data-id="${o.id}">
        <div class="p-row"><div><small>${esc(catLabel(o.cat))} · ${esc(o.id)}</small><b style="display:block;font-size:19px">${esc(o.name)}</b></div>${statusPill(o.status)}</div>
        ${tracker(o)}
        <dl class="kv"><dt>Placed</dt><dd>${fmtDate(o.created)}</dd><dt>Plan</dt><dd>${o.months === 1 ? "Monthly" : o.months + " months"} · ${money(o.rate)}/mo</dd><dt>Total</dt><dd>${money(o.total)}${o.paid ? "" : ' <span class="muted">(preview: not charged)</span>'}</dd><dt>Ship to</dt><dd>${esc([o.address.line1, o.address.line2, o.address.city, o.address.state + " " + o.address.zip].filter(Boolean).join(", "))}</dd></dl>
        <details class="p-events"><summary>Order history (${o.events.length})</summary><ul>${o.events.slice().reverse().map((e) => `<li><b>${fmtDate(e.at, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</b> ${esc(e.note)}</li>`).join("")}</ul></details>
        ${isPreview && API.mode === "preview" && o.status !== "delivered" ? `<button class="btn btn-ghost btn-sm" data-advance="${o.id}">Simulate next step (preview)</button>` : ""}
      </div>`).join("");
    },

    messages() {
      try { localStorage.setItem(SEEN, Date.now()); } catch (e) {}
      const msgs = API.messages();
      return `<h1 class="p-h1">Messages</h1>
        <div class="p-card chat">
          <div class="chat-log" id="chat-log">${msgs.map((m) => `<div class="msg ${m.from === "me" ? "me" : ""}"><small>${m.from === "me" ? "You" : "Calyra care team"} · ${fmtDate(m.at, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</small><p>${esc(m.text).replace(/\n/g, "<br>")}</p></div>`).join("")}</div>
          <form id="f-msg" class="chat-form" novalidate>
            <label class="sr" for="msg-text">Message</label>
            <textarea class="textarea" id="msg-text" name="text" placeholder="Ask about side effects, dosing, shipping or billing…" maxlength="2000"></textarea>
            <div class="p-row"><span class="muted" style="font-size:13px">${API.mode === "preview" ? "Preview: messages are saved in this browser until the backend is connected." : "Your care team usually replies within one business day."}</span><button class="btn btn-primary btn-sm" type="submit">Send</button></div>
          </form>
        </div>
        <p class="notice red" style="margin-top:16px"><b>Not for emergencies.</b> If you have severe symptoms, call 911.</p>`;
    },

    checkins() {
      const cks = API.checkins(), weights = cks.filter((c) => c.weight != null);
      const hasWL = !!API.intake("weight-loss");
      const SE = ["Nausea", "Vomiting", "Diarrhoea or constipation", "Headache", "Tiredness", "Skin dryness or peeling", "Redness or irritation", "Flushing", "Indigestion", "Muscle or back aches"];
      return `<h1 class="p-h1">Check-ins</h1>
        <div class="p-grid two">
          <form class="p-card form" id="f-ck" novalidate>
            <b style="font-size:18px">New check-in</b>
            <div class="row-2">
              <div class="field"><label for="ck-date">Date</label><input class="input" id="ck-date" name="date" type="date" max="${today()}" value="${today()}"></div>
              <div class="field"><label for="ck-w">Weight (lbs)${hasWL ? "" : ' <span class="muted" style="font-weight:500">optional</span>'}</label><input class="input" id="ck-w" name="weight" type="number" inputmode="decimal" min="70" max="700" step="0.1"></div>
            </div>
            <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="label" style="margin-bottom:8px">Any side effects since your last check-in?</legend>
              <div class="chk-grid">${SE.map((s) => `<label class="check-row"><input type="checkbox" name="se" value="${s}"> ${s}</label>`).join("")}</div></fieldset>
            <div class="field"><label for="ck-sev">Overall, how are side effects?</label><select class="select" id="ck-sev" name="severity"><option value="none">None</option><option value="mild">Mild</option><option value="moderate">Moderate, affecting my day</option><option value="severe">Severe</option></select></div>
            <div class="field"><label for="ck-note">Anything else for your clinician?</label><textarea class="textarea" id="ck-note" name="note" style="min-height:90px"></textarea></div>
            <div><button class="btn btn-primary" type="submit">Save check-in</button></div>
          </form>
          <div class="p-card">
            <b style="font-size:18px">Progress</b>
            ${weights.length >= 2 ? chart(weights) : `<p class="muted" style="margin-top:10px">${weights.length ? "Add one more weigh-in to see your trend." : "Your weight trend appears here after two check-ins."}</p>`}
            <ul class="ck-list">${cks.slice().reverse().map((c) => `<li><div><b>${fmtDate(c.date + "T12:00:00")}</b>${c.weight != null ? ` · ${c.weight} lbs` : ""}<br><span class="muted">${c.sideEffects.length ? esc(c.sideEffects.join(", ")) + " · " : ""}${esc(c.severity === "none" ? "no side effects" : c.severity + " side effects")}</span>${c.note ? `<br><span>${esc(c.note)}</span>` : ""}</div><button class="icon-btn" data-del-ck="${c.id}" aria-label="Delete check-in from ${c.date}">✕</button></li>`).join("") || ""}</ul>
          </div>
        </div>`;
    },

    plans() {
      const subs = API.subscriptions();
      if (!subs.length) return `<h1 class="p-h1">Plans &amp; billing</h1><div class="p-card"><p>You don't have any plans yet.</p><a class="btn btn-primary btn-sm" href="../quiz.html">Start a treatment</a></div>`;
      return `<h1 class="p-h1">Plans &amp; billing</h1>` + subs.map((s) => {
        const prods = C.catalog[s.cat].products;
        return `<div class="p-card sub" data-cat="${s.cat}">
          <div class="p-row"><div><small>${esc(catLabel(s.cat))}</small><b style="display:block;font-size:19px">${esc(s.name)}</b></div><span class="pill pill-${s.status}">${esc(s.status[0].toUpperCase() + s.status.slice(1))}</span></div>
          <dl class="kv"><dt>Plan</dt><dd>${s.months === 1 ? "Monthly" : s.months + " months"} · ${money(s.rate)}/mo</dd>
            <dt>${s.status === "cancelled" ? "Ends" : s.status === "paused" ? "Resumes" : "Renews"}</dt><dd>${fmtDate(s.renews)}</dd>
            ${s.next ? `<dt>From next renewal</dt><dd>${esc(s.next.name)} · ${s.next.months === 1 ? "monthly" : s.next.months + " months"} · ${money(s.next.rate)}/mo</dd>` : ""}</dl>
          <div class="p-actions">
            ${s.status === "active" ? `<button class="btn btn-ghost btn-sm" data-act="pause">Pause 1 month</button>` : ""}
            ${s.status === "paused" ? `<button class="btn btn-ghost btn-sm" data-act="resume">Resume now</button>` : ""}
            ${s.status !== "cancelled" ? `<button class="btn btn-ghost btn-sm" data-act="show-change">Change plan</button><button class="btn btn-ghost btn-sm danger" data-act="show-cancel">Cancel</button>` : `<button class="btn btn-primary btn-sm" data-act="reactivate">Reactivate</button>`}
          </div>
          <form class="form sub-form" data-form="change" hidden>
            <div class="row-2">
              <div class="field"><label>Treatment</label><select class="select" name="product">${Object.entries(prods).map(([k, p]) => `<option value="${k}" ${k === s.product ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></div>
              <div class="field"><label>Plan length</label><select class="select" name="months">${[1, 3, 6].map((m) => `<option value="${m}" ${m === s.months ? "selected" : ""}>${m === 1 ? "Monthly" : m + " months"}</option>`).join("")}</select></div>
            </div>
            <p class="hint">Changes start at your next renewal. A change of medicine is reviewed by your clinician first.</p>
            <div><button class="btn btn-primary btn-sm" type="submit">Save change</button></div>
          </form>
          <form class="form sub-form" data-form="cancel" hidden>
            <div class="field"><label>Why are you cancelling? <span class="muted" style="font-weight:500">(optional)</span></label><select class="select" name="reason"><option value="">Choose a reason</option><option>Reached my goal</option><option>Too expensive</option><option>Side effects</option><option>Not seeing results</option><option>Switching provider</option><option>Other</option></select></div>
            <p class="hint">Your plan stays active until ${fmtDate(s.renews)} and won't renew. Prepaid months are handled under the <a href="../legal/refund-policy.html" style="color:var(--green)">refund policy</a>.</p>
            <div><button class="btn btn-sm danger-fill" type="submit">Confirm cancellation</button></div>
          </form>
        </div>`;
      }).join("") + `<p class="fine">Payment methods and receipts are managed in Stripe's secure billing portal once payments are connected.</p>`;
    },

    profile() {
      const me = API.me(), a = me.address || {};
      return `<h1 class="p-h1">Profile</h1>
        <form class="p-card form" id="f-profile" novalidate>
          <b style="font-size:18px">Personal details</b>
          <div class="row-2"><div class="field"><label for="pf-first">First name</label><input class="input" id="pf-first" name="first" value="${esc(me.first)}"></div><div class="field"><label for="pf-last">Last name</label><input class="input" id="pf-last" name="last" value="${esc(me.last)}"></div></div>
          <div class="row-2"><div class="field"><label for="pf-email">Email</label><input class="input" id="pf-email" value="${esc(me.email)}" disabled><span class="hint">Contact support to change your email.</span></div><div class="field"><label for="pf-phone">Phone</label><input class="input" id="pf-phone" name="phone" type="tel" value="${esc(me.phone || "")}"></div></div>
          <b style="font-size:16px;margin-top:6px">Shipping address</b>
          <div class="field"><label for="pf-l1">Street address</label><input class="input" id="pf-l1" name="line1" value="${esc(a.line1 || "")}"></div>
          <div class="field"><label for="pf-l2">Apartment, suite <span class="muted" style="font-weight:500">(optional)</span></label><input class="input" id="pf-l2" name="line2" value="${esc(a.line2 || "")}"></div>
          <div class="row-3"><div class="field full"><label for="pf-city">City</label><input class="input" id="pf-city" name="city" value="${esc(a.city || "")}"></div><div class="field"><label for="pf-state">State</label><select class="select" id="pf-state" name="state"><option value="">–</option>${C.states.map((s) => `<option ${s === a.state ? "selected" : ""}>${s}</option>`).join("")}</select></div><div class="field"><label for="pf-zip">ZIP</label><input class="input" id="pf-zip" name="zip" value="${esc(a.zip || "")}"></div></div>
          <p class="hint">Moving to another state? Your clinician must be licensed there, so message your care team before your next order.</p>
          <div><button class="btn btn-primary" type="submit">Save details</button></div>
        </form>
        <form class="p-card form" id="f-pw" novalidate>
          <b style="font-size:18px">Change password</b>
          <div class="row-2"><div class="field"><label for="pw-old">Current password</label><input class="input" id="pw-old" name="old" type="password" autocomplete="current-password"></div><div class="field"><label for="pw-new">New password</label><input class="input" id="pw-new" name="new" type="password" autocomplete="new-password"><span class="hint">At least 8 characters, with a letter and a number.</span></div></div>
          <div><button class="btn btn-ghost" type="submit">Update password</button></div>
        </form>
        <form class="p-card form" id="f-del" novalidate>
          <b style="font-size:18px">Delete account</b>
          <p class="muted">${isPreview ? "Removes your account, assessments, orders, messages and check-ins from this browser." : "We'll delete your account. Medical records must be kept for the period required by law, as explained in our privacy notice."}</p>
          <div class="field"><label for="del-confirm">Type DELETE to confirm</label><input class="input" id="del-confirm" name="confirm" autocomplete="off"></div>
          <div><button class="btn btn-sm danger-fill" type="submit">Delete my account</button></div>
        </form>`;
    },
  };

  function chart(ws) {
    const W = 520, H = 200, P = 30;
    const xs = ws.map((w) => Date.parse(w.date)), ys = ws.map((w) => w.weight);
    const x0 = Math.min(...xs), x1 = Math.max(...xs) || x0 + 1, y0 = Math.min(...ys) - 2, y1 = Math.max(...ys) + 2;
    const X = (x) => P + ((x - x0) / (x1 - x0 || 1)) * (W - 2 * P), Y = (y) => H - P - ((y - y0) / (y1 - y0 || 1)) * (H - 2 * P);
    const pts = ws.map((w) => `${X(Date.parse(w.date)).toFixed(1)},${Y(w.weight).toFixed(1)}`).join(" ");
    const first = ys[0], last = ys[ys.length - 1];
    return `<p style="margin:8px 0 0"><b style="font:600 30px var(--serif)">${last} lbs</b> <span class="muted">${(last - first > 0 ? "+" : "") + (last - first).toFixed(1)} lbs since ${fmtDate(ws[0].date + "T12:00:00", { month: "short", day: "numeric" })}</span></p>
      <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight trend from ${first} to ${last} pounds">
        <line x1="${P}" y1="${H - P}" x2="${W - P}" y2="${H - P}" stroke="#e9e3d9"/>
        <text x="${P}" y="${H - 8}" font-size="11" fill="#6b7280">${fmtDate(ws[0].date + "T12:00:00", { month: "short", day: "numeric" })}</text>
        <text x="${W - P}" y="${H - 8}" font-size="11" fill="#6b7280" text-anchor="end">${fmtDate(ws[ws.length - 1].date + "T12:00:00", { month: "short", day: "numeric" })}</text>
        <polyline points="${pts}" fill="none" stroke="#13245c" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
        ${ws.map((w) => `<circle cx="${X(Date.parse(w.date)).toFixed(1)}" cy="${Y(w.weight).toFixed(1)}" r="4.5" fill="#fff" stroke="#13245c" stroke-width="2.5"><title>${w.date}: ${w.weight} lbs</title></circle>`).join("")}
      </svg>`;
  }

  /* ---------------- router ---------------- */
  function render() {
    let tab = location.hash.slice(1); if (!TABS.includes(tab)) tab = "overview";
    $$(".portal-nav a").forEach((a) => a.setAttribute("aria-current", a.dataset.tab === tab ? "page" : "false"));
    view.innerHTML = V[tab]();
    document.title = `${$(`.portal-nav a[data-tab="${tab}"]`).textContent.trim()} | My Account | ${C.brand}`;
    badge();
    if (tab === "messages") { const log = $("#chat-log"); log.scrollTop = log.scrollHeight; }
  }
  addEventListener("hashchange", () => { render(); scrollTo({ top: 0 }); });
  render();

  /* ---------------- actions (delegated) ---------------- */
  async function run(form, btn, fn, okMsg) {
    showError(form, ""); setBusy(btn, true);
    try { await fn(); if (okMsg) toast(okMsg); render(); }
    catch (err) { showError(form, err.userMessage || "Something went wrong. Please try again."); setBusy(btn, false); }
  }
  view.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target, btn = $("button[type=submit]", f), d = formData(f);
    if (f.id === "f-msg") return run(f, btn, () => API.sendMessage(d.text), "Message sent");
    if (f.id === "f-ck") return run(f, btn, () => API.addCheckin({ date: d.date, weight: d.weight, severity: d.severity, note: d.note, sideEffects: $$("input[name=se]:checked", f).map((i) => i.value) }), "Check-in saved");
    if (f.id === "f-profile") return run(f, btn, () => {
      const addr = d.line1 ? { line1: d.line1, line2: d.line2, city: d.city, state: d.state, zip: d.zip } : null;
      if (addr && (!addr.city || !addr.state || !/^\d{5}(-\d{4})?$/.test(addr.zip))) { const er = new Error(); er.userMessage = "Please complete the address with a valid ZIP code."; throw er; }
      return API.updateProfile({ first: d.first, last: d.last, phone: d.phone, address: addr }).then((me) => ($("#pu-name").textContent = me.first + " " + me.last));
    }, "Details saved");
    if (f.id === "f-pw") return run(f, btn, () => API.changePassword(d.old, d.new), "Password updated");
    if (f.id === "f-del") {
      if (d.confirm !== "DELETE") return showError(f, "Type DELETE in capitals to confirm.");
      return run(f, btn, async () => { await API.deleteAccount(); location.href = "../index.html"; });
    }
    const card = f.closest(".sub");
    if (card && f.dataset.form === "change") return run(f, btn, () => API.updateSubscription(card.dataset.cat, "change", { product: d.product, months: +d.months }), "Plan change saved");
    if (card && f.dataset.form === "cancel") return run(f, btn, () => API.updateSubscription(card.dataset.cat, "cancel", d.reason), "Plan cancelled");
  });
  view.addEventListener("click", async (e) => {
    const adv = e.target.closest("[data-advance]");
    if (adv) { API.previewAdvance(adv.dataset.advance); toast("Order moved to the next step (preview)"); render(); return; }
    const del = e.target.closest("[data-del-ck]");
    if (del) { if (confirm("Delete this check-in?")) { await API.deleteCheckin(del.dataset.delCk); toast("Check-in deleted"); render(); } return; }
    const act = e.target.closest("[data-act]");
    if (!act) return;
    const card = act.closest(".sub"), a = act.dataset.act;
    if (a === "show-change" || a === "show-cancel") {
      const which = a === "show-change" ? "change" : "cancel";
      $$(".sub-form", card).forEach((f) => (f.hidden = f.dataset.form !== which ? true : !f.hidden));
      return;
    }
    setBusy(act, true);
    try { await API.updateSubscription(card.dataset.cat, a); toast({ pause: "Plan paused for one month", resume: "Plan resumed", reactivate: "Plan reactivated" }[a]); render(); }
    catch (err) { toast(err.userMessage || "Something went wrong", "err"); setBusy(act, false); }
  });
});
