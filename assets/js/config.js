/* ============================================================
   SITE CONFIG: the one place to change business details.
   Everything marked EXAMPLE must be replaced before launch.
   ============================================================ */
window.CONFIG = {
  launched: false,            // false = shows the "preview build" banner. Flip only at launch.
  brand: "Calyra Health",     // EXAMPLE working name
  supportEmail: null,         // e.g. "care@yourdomain.com"
  supportPhone: null,         // e.g. "(555) 010-0000"
  address: null,              // registered business address
  shippingDays: null,         // e.g. "2–4" once your pharmacy confirms
  reviewTime: null,           // e.g. "1–2 business days" once your clinical partner commits to it
  clinicalPartner: null,      // e.g. the telehealth PC network you contract with
  pharmacies: [],             // [{name, address, phone, url}]

  /* Product catalog. Prices are monthly USD for 1-, 3- and 6-month plans. ALL PRICES ARE EXAMPLES:
     set real ones with your pharmacy partner. `rx` is shown on the plan page under the name. */
  catalog: {
    "skin-care": {
      label: "Skin Care", path: "skin-care/index.html",
      products: {
        "anti-aging": { name: "Anti-Aging Formula", rx: "Nightly cream · tretinoin + niacinamide", note: "For fine lines, rough texture and dullness.", prices: { 1: 49, 3: 39, 6: 34 } },
        acne:         { name: "Acne Formula", rx: "Nightly cream · tretinoin + clindamycin", note: "For breakouts, clogged pores and acne marks.", prices: { 1: 49, 3: 39, 6: 34 } },
        "dark-spots": { name: "Dark Spot Formula", rx: "Nightly cream · hydroquinone + tretinoin", note: "For sun spots, melasma and post-acne marks.", prices: { 1: 59, 3: 49, 6: 44 } },
        // Single-ingredient prescriptions (added 2026-11-30). Strength is chosen by the clinician. EXAMPLE prices.
        "tretinoin-cream":  { name: "Tretinoin Cream", rx: "0.025%, 0.05% or 0.1% · nightly", note: "The classic prescription retinoid for acne, fine lines and rough texture.", prices: { 1: 29, 3: 25, 6: 22 } },
        "tretinoin-gel":    { name: "Tretinoin Gel", rx: "0.01% or 0.025% gel · nightly", note: "A lighter, oil-free tretinoin for oily and acne-prone skin.", prices: { 1: 29, 3: 25, 6: 22 } },
        "azelaic-acid":     { name: "Azelaic Acid Cream", rx: "10% or 20% · once or twice daily", note: "Gentle on sensitive skin: breakouts, redness and post-acne marks.", prices: { 1: 35, 3: 30, 6: 27 } },
        tazarotene:         { name: "Tazarotene Cream", rx: "0.1% · nightly", note: "A potent retinoid for stubborn acne and sun-damaged skin.", prices: { 1: 45, 3: 39, 6: 35 } },
        hydroquinone:       { name: "Hydroquinone Cream", rx: "4% · used in clinician-set cycles", note: "Prescription-strength fading for dark spots and melasma.", prices: { 1: 35, 3: 30, 6: 27 } },
        "melasma-triple":   { name: "Melasma Triple Cream", rx: "Hydroquinone + tretinoin + fluocinolone · 8-week course", note: "A short, supervised course for moderate to severe melasma.", prices: { 1: 49, 3: 43, 6: 39 } },
      },
    },
    "weight-loss": {
      label: "Weight Loss", path: "weight-loss/index.html",
      products: {
        semaglutide: { name: "Semaglutide", rx: "Weekly injection · compounded", note: "The most prescribed GLP-1. 14.9% average loss in the STEP 1 trial.", prices: { 1: 199, 3: 179, 6: 159 } },
        tirzepatide: { name: "Tirzepatide", rx: "Weekly injection · compounded", note: "GIP + GLP-1 dual action. 20.9% average loss in the SURMOUNT-1 trial.", prices: { 1: 299, 3: 269, 6: 239 } },
        branded:     { careOnly: true, name: "Wegovy® / Zepbound®", rx: "Clinician care only · medication billed by pharmacy or insurance", note: "FDA-approved brands sent to the pharmacy you choose.", prices: { 1: 79, 3: 79, 6: 79 } },
      },
    },
    "mens-health": {
      label: "Men's Sexual Health", path: "mens-health/index.html",
      products: {
        sildenafil:        { name: "Sildenafil", rx: "Generic Viagra® · as needed · 8 doses a month", note: "Take 30–60 minutes before sex. Works for about 4 hours.", prices: { 1: 30, 3: 25, 6: 20 } },
        tadalafil:         { name: "Tadalafil", rx: "Generic Cialis® · as needed · 8 doses a month", note: "Take at least 30 minutes before sex. Works for up to 36 hours.", prices: { 1: 35, 3: 29, 6: 24 } },
        "tadalafil-daily": { name: "Daily Tadalafil", rx: "Generic Cialis® · low dose daily · 30 tablets", note: "One small tablet a day, so you're ready any time.", prices: { 1: 45, 3: 38, 6: 32 } },
      },
    },
    peptides: { label: "Peptides", path: "peptides/index.html", comingSoon: true, products: {} },
  },

  // US states where you can legally serve patients (set by your clinical partner, per category if they differ).
  states: ["Alabama","Alaska","Arizona","Arkansas","California","Colorado","Connecticut","Delaware","District of Columbia","Florida","Georgia","Hawaii","Idaho","Illinois","Indiana","Iowa","Kansas","Kentucky","Louisiana","Maine","Maryland","Massachusetts","Michigan","Minnesota","Mississippi","Missouri","Montana","Nebraska","Nevada","New Hampshire","New Jersey","New Mexico","New York","North Carolina","North Dakota","Ohio","Oklahoma","Oregon","Pennsylvania","Rhode Island","South Carolina","South Dakota","Tennessee","Texas","Utah","Vermont","Virginia","Washington","West Virginia","Wisconsin","Wyoming"],
};

/* Lookup helpers (no business data below this line) */
window.CONFIG.product = function (key) {
  for (const [cat, c] of Object.entries(this.catalog)) if (c.products[key]) return { key, cat, catLabel: c.label, ...c.products[key] };
  return null;
};
