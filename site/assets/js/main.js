(function () {
  const C = window.CONFIG || {};
  const isPreview = location.protocol === "file:" || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Shared helpers for page scripts
  const fmtDate = (iso, opts) => new Date(iso).toLocaleDateString("en-US", opts || { month: "short", day: "numeric", year: "numeric" });
  window.UI = {
    esc, $, $$, isPreview, fmtDate,
    money: (n) => "$" + Number(n || 0).toLocaleString("en-US"),
    medName: (k) => ({ semaglutide: "Semaglutide", tirzepatide: "Tirzepatide" }[k] || k),
    toast(msg, kind) {
      let t = $(".toast"); if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
      t.textContent = msg; t.dataset.kind = kind || "ok"; t.classList.add("show");
      clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 3200);
    },
    formData: (form) => Object.fromEntries(new FormData(form).entries()),
    setBusy(btn, busy, label) { if (!btn) return; if (busy) { btn._l = btn.innerHTML; btn.disabled = true; btn.innerHTML = label || "Please wait…"; } else { btn.disabled = false; if (btn._l) btn.innerHTML = btn._l; } },
    showError(form, msg) { let e = $(".form-error", form); if (!e) { e = document.createElement("p"); e.className = "form-error"; e.setAttribute("role", "alert"); form.prepend(e); } e.textContent = msg || ""; e.hidden = !msg; },
  };

  // Logged-in state in the header
  if (window.API) API.ready.then(() => { if (API.me()) $$("[data-auth-link]").forEach((a) => { a.textContent = "My account"; a.href = a.getAttribute("href").replace(/login\.html$/, "account/index.html"); }); });

  // Preview banner
  if (!C.launched) {
    const bar = document.createElement("div");
    bar.className = "preview-bar";
    bar.innerHTML = "<b>Preview build.</b> Brand name, prices, contact details and legal pages are placeholders. Nothing here is live.";
    document.body.prepend(bar);
  }

  // Prices from config
  $$("[data-price]").forEach((el) => {
    const [drug, months] = el.dataset.price.split(".");
    const p = C.product && C.product(drug);
    const v = p && (months === "min" ? Math.min(...Object.values(p.prices)) : p.prices[months]);
    el.textContent = v ? "$" + v : "TBD";
  });

  // Contact placeholders
  $$("[data-contact]").forEach((el) => {
    const v = C[el.dataset.contact];
    if (v) { el.textContent = v; el.classList.remove("placeholder"); }
  });

  // Header border and mobile menu
  const header = $(".site-header");
  if (header) addEventListener("scroll", () => header.classList.toggle("scrolled", scrollY > 8), { passive: true });
  const menuBtn = $(".menu-btn"), links = $(".nav-links");
  if (menuBtn && links) menuBtn.addEventListener("click", () => {
    const open = links.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", open);
  });
  links && $$("a", links).forEach((a) => a.addEventListener("click", () => links.classList.remove("open")));

  // Marquee: duplicate items so the loop is seamless
  const mq = $(".marquee-track");
  if (mq) mq.innerHTML += mq.innerHTML.replace(/<span class="marquee-item"/g, '<span class="marquee-item" aria-hidden="true"');

  // Weight slider
  const sl = $("#sl");
  if (sl) {
    const upd = () => {
      const w = +sl.value;
      $("#sl-w").textContent = w;
      $("#sl-s").textContent = Math.round(w * 0.149);
      $("#sl-t").textContent = Math.round(w * 0.209);
      sl.style.setProperty("--p", ((w - sl.min) / (sl.max - sl.min)) * 100 + "%");
    };
    sl.addEventListener("input", upd); upd();
  }

  // Testimonials: real reviews, or labelled samples in local preview only
  const tSec = $("#testimonials");
  if (tSec) {
    const real = (window.REVIEWS || []).filter((r) => r && r.text && r.name);
    const useSample = !real.length && isPreview;
    const list = real.length ? real : useSample ? window.SAMPLE_REVIEWS || [] : [];
    if (!list.length) {
      if (tSec.hasAttribute("data-keep")) { const e = $(".t-empty", tSec); if (e) e.hidden = false; $$(".t-hide-empty", tSec).forEach((x) => (x.hidden = true)); }
      else tSec.hidden = true;
    }
    else {
      const chk = '<span class="vchk"><svg viewBox="0 0 12 12"><path d="M2.5 6.2l2.3 2.3 4.7-4.9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></span>';
      const item = (r) => {
        const n = Math.max(0, Math.min(5, Math.round(r.rating || 0)));
        return `<div class="t-item reveal">
          ${useSample ? '<span class="sample-flag">SAMPLE</span>' : ""}
          <p class="t-quote">“${esc(r.text)}”</p>
          <span class="t-meta">${useSample ? "" : chk}<span>${esc(r.name)}${r.location ? " · " + esc(r.location) : ""}${useSample ? "" : " · Verified patient"}</span>${n ? `<span class="t-mini-stars" aria-label="${n} out of 5">${"★".repeat(n)}</span>` : ""}</span>
        </div>`;
      };
      const grid = $(".t-grid", tSec);
      if (grid) {
        grid.innerHTML = list.map((r) => { const n = Math.max(0, Math.min(5, Math.round(r.rating || 0)));
          return `<figure class="r-card reveal">${useSample ? '<span class="sample-flag">SAMPLE</span>' : ""}<div class="r-stars" aria-label="${n} out of 5">${"★".repeat(n)}<span>${"★".repeat(5 - n)}</span></div><blockquote>“${esc(r.text)}”</blockquote><figcaption><b>${esc(r.name)}</b>${r.location ? " · " + esc(r.location) : ""}${!useSample && r.source ? `<small>via ${esc(r.source)}${r.date ? ", " + fmtDate(r.date) : ""}</small>` : ""}</figcaption></figure>`; }).join("");
      }
      const half = Math.ceil(list.length / 2);
      if ($(".t-col.left", tSec)) {
        $(".t-col.left", tSec).innerHTML = list.slice(0, half).map(item).join("");
        $(".t-col.right", tSec).innerHTML = list.slice(half).map(item).join("");
      }
      const note = $(useSample ? ".sample-note" : ".t-source", tSec);
      if (note) note.hidden = false;
    }
  }

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Stagger siblings that reveal together (cards in a grid, list items)
  $$(".reveal").forEach((el) => {
    const sibs = [...el.parentElement.children].filter((c) => c.classList.contains("reveal"));
    const i = sibs.indexOf(el);
    if (i > 0 && !calm) el.style.transitionDelay = Math.min(i, 5) * 110 + "ms";
  });

  // Count-up numbers (e.g. the hero price)
  $$("[data-countup]").forEach((el) => {
    const m = el.textContent.match(/^(\D*)(\d+)(.*)$/); if (!m || calm) return;
    const [, pre, num, post] = m, end = +num, dur = 1400;
    el.textContent = pre + "0" + post;
    setTimeout(() => { const t0 = performance.now();
      const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        el.textContent = pre + Math.round(end * e) + post; if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step); }, 650);
  });

  // Gentle parallax on the full-width hero image
  const heroBg = $(".hero-bg");
  if (heroBg && !calm && matchMedia("(min-width: 761px)").matches) {
    let ticking = false;
    addEventListener("scroll", () => { if (ticking) return; ticking = true; requestAnimationFrame(() => {
      heroBg.style.transform = `translateY(${Math.min(scrollY, 900) * 0.18}px)`; ticking = false; }); }, { passive: true });
  }

  // Tab explorers (ingredients [data-ix]; week-by-week [data-ix][data-jr]): accessible tabs + gentle autoplay (stops on any interaction)
  $$("[data-ix]").forEach((ix) => {
    const tabs = $$('[role="tab"]', ix), panels = $$('[role="tabpanel"]', ix), list = tabs[0].parentElement;
    let cur = 0, timer = null, stopped = calm;
    const select = (i, focus) => {
      cur = (i + tabs.length) % tabs.length;
      tabs.forEach((t, j) => { t.setAttribute("aria-selected", j === cur); t.tabIndex = j === cur ? 0 : -1; t.classList.toggle("done", j < cur); });
      panels.forEach((p, j) => (p.hidden = j !== cur));
      ix.dataset.cur = cur;
      if (focus) tabs[cur].focus();
      // scroll only the tab strip sideways; scrollIntoView could also move the page vertically during autoplay
      if (list.scrollWidth > list.clientWidth + 2) list.scrollTo({ left: list.scrollLeft + tabs[cur].getBoundingClientRect().left - list.getBoundingClientRect().left - 16, behavior: calm ? "auto" : "smooth" });
      if (!stopped) restart();
    };
    const stop = () => { stopped = true; clearTimeout(timer); ix.classList.remove("playing"); };
    const restart = () => { clearTimeout(timer); ix.classList.remove("playing"); void ix.offsetWidth; ix.classList.add("playing"); timer = setTimeout(() => select(cur + 1), 6000); };
    tabs.forEach((t, i) => t.addEventListener("click", () => { stop(); select(i); }));
    ix.addEventListener("keydown", (e) => {
      if (e.target.getAttribute("role") !== "tab") return;
      const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (k) { e.preventDefault(); stop(); select(cur + k, true); }
      if (e.key === "Home") { e.preventDefault(); stop(); select(0, true); }
      if (e.key === "End") { e.preventDefault(); stop(); select(tabs.length - 1, true); }
    });
    ix.addEventListener("mouseenter", () => { if (!stopped) { clearTimeout(timer); ix.classList.remove("playing"); } });
    ix.addEventListener("mouseleave", () => { if (!stopped) restart(); });
    ix.addEventListener("focusin", stop);
    // start autoplay only once the explorer is on screen
    if (!stopped) new IntersectionObserver((en, o) => { if (en[0].isIntersecting) { if (!stopped) restart(); o.disconnect(); } }, { threshold: 0.35 }).observe(ix);
  });

  // Rotating headline word (static under reduced motion)
  $$("[data-rotate]").forEach((rot) => {
    const words = rot.dataset.rotate.split("|"); if (calm || words.length < 2) return;
    let i = words.length - 1; const word = $(".rot-word", rot);
    const measure = (w) => { const m = word.cloneNode(); m.textContent = w; m.className = "rot-word"; m.style.position = "absolute"; m.style.visibility = "hidden"; rot.appendChild(m); const px = m.getBoundingClientRect().width; m.remove(); return px; };
    rot.style.width = measure(word.textContent) + "px";
    setTimeout(function next() {
      i = (i + 1) % words.length;
      word.classList.remove("in"); word.classList.add("out");
      setTimeout(() => {
        word.textContent = words[i]; rot.style.width = measure(words[i]) + "px";
        word.classList.remove("out"); word.classList.add("in");
      }, 420);
      setTimeout(next, i === words.length - 1 ? 3600 : 2300);
    }, 2600);
  });

  // Reveal on scroll + evidence bars
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add("in");
    $$(".bar i", e.target).forEach((i) => (i.style.width = i.dataset.w + "%"));
    io.unobserve(e.target);
  }), { threshold: 0.12 });
  $$(".reveal").forEach((el) => io.observe(el));
  window.UI.reveal = (root) => $$(".reveal:not(.in)", root || document).forEach((el) => io.observe(el));

  // Year
  $$("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
})();
