/* Skin landing page: concern picker (replaces a "results" slider with an honest match). */
(function () {
  const C = window.CONFIG, { $, $$, esc } = window.UI;
  const root = (document.querySelector('link[href$="assets/css/styles.css"]').getAttribute("href").match(/^(\.\.\/)*/) || [""])[0];
  const box = $("#lp-match"); if (!box) return;
  const MATCH = {
    lines:   { p: "anti-aging", title: "Fine lines", why: "Tretinoin is FDA-approved (as Renova® 0.05%) to reduce fine wrinkles from sun damage. Niacinamide helps your skin tolerate it.", when: "3–6 months of nightly use", alt: ["tretinoin-cream", "tazarotene"] },
    acne:    { p: "acne", title: "Acne", why: "A retinoid keeps pores clear while clindamycin reduces acne-causing bacteria, attacking breakouts from two sides.", when: "8–12 weeks", alt: ["tretinoin-gel", "azelaic-acid"] },
    spots:   { p: "dark-spots", title: "Dark spots", why: "Hydroquinone slows pigment production and tretinoin helps pigmented cells shed faster. Used in clinician-set cycles.", when: "4–8 weeks to start fading", alt: ["hydroquinone", "melasma-triple"] },
    texture: { p: "tretinoin-cream", title: "Rough texture", why: "Tretinoin speeds up skin-cell turnover, smoothing rough, uneven texture. Your clinician chooses 0.025%, 0.05% or 0.1%.", when: "4–12 weeks", alt: ["anti-aging", "tazarotene"] },
    redness: { p: "azelaic-acid", title: "Redness & sensitivity", why: "Azelaic acid calms redness and breakouts and is usually gentler than retinoids, a common choice for sensitive skin.", when: "4–8 weeks", alt: ["anti-aging"] },
  };
  function show(k) {
    const m = MATCH[k], p = C.product(m.p);
    $$(".lp-chips .chip").forEach((c) => c.setAttribute("aria-pressed", c.dataset.c === k));
    box.innerHTML = `<div class="lp-match-card">
      <small>Often considered for ${esc(m.title.toLowerCase())}</small>
      <h3>${esc(p.name)}</h3><p class="f-ingr">${esc(p.rx)}</p>
      <p>${esc(m.why)}</p>
      <dl class="kv"><dt>From</dt><dd><b>$${Math.min(...Object.values(p.prices))}/mo</b> on a 6-month plan</dd><dt>Typical timeline</dt><dd>${esc(m.when)}</dd>
      <dt>Alternatives</dt><dd>${m.alt.map((a) => `<a href="${root}skin-care/${a}.html">${esc(C.product(a).name)}</a>`).join(" · ")}</dd></dl>
      <a class="btn btn-green" href="${root}quiz.html?c=skin-care&p=${m.p}">Start with ${esc(p.name)} <span class="arrow">→</span></a>
      <p class="fine">Your clinician makes the final choice of ingredients and strength. Not a diagnosis.</p></div>`;
  }
  $$(".lp-chips .chip").forEach((c) => c.addEventListener("click", () => show(c.dataset.c)));
  show("lines");
})();
