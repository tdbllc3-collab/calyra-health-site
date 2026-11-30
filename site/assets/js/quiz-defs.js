/* ============================================================
   ASSESSMENT DEFINITIONS, one per category. quiz.js is the engine.
   Each definition receives ctx = { A (answers), calc, has, anyReal, NONE, C } and returns
   { name, dqTitle, steps, dq, flags() }. DQ rules run after the step named in `after`.
   Screening follows the FDA labels for each medicine. A licensed clinician makes the
   final decision; these rules only screen people out early so they aren't charged.
   ============================================================ */
(function () {
  /* ---------- shared steps ---------- */
  const aboutStep = (opts = {}) => ({ id: "about", kicker: "About you", title: opts.title || "A little more about you", sub: opts.sub,
    fields: [
      { key: "sex", type: "radio", label: "Sex assigned at birth", options: ["Female", "Male"], two: true, hint: opts.sexHint || "Some medicines work differently by sex, and some screening questions depend on it." },
      { type: "dob", label: "Date of birth" },
    ] });
  const rxStep = (A) => ({ id: "rx", kicker: "Medication history", title: "Other medicines and allergies",
    fields: [
      { key: "rx", type: "radio", label: "Do you take any prescription medicines?", options: ["No", "Yes"], two: true },
      { key: "rx_details", type: "textarea", label: "Please list them with doses", showIf: () => A.rx === "Yes" },
      { key: "allergy", type: "radio", label: "Do you have any medication allergies?", options: ["No", "Yes"], two: true },
      { key: "allergy_details", type: "textarea", label: "Which medicines, and what happened?", showIf: () => A.allergy === "Yes" },
    ] });
  const bpField = { key: "bp", type: "radio", label: "Blood pressure", options: ["Under 120/80", "120–139 / 80–89", "140–159 / 90–99", "160/100 or higher", "I don't know"] };
  const stateStep = (C, what) => ({ id: "state", kicker: "Almost done", title: `Which state will your ${what} ship to?`, sub: "Clinicians can only treat patients in states where they're licensed.",
    fields: [{ key: "state", type: "select", label: "State", options: C.states || [] }] });
  const contactStep = () => ({ id: "contact", kicker: "Last step", title: "Where can your clinician reach you?", sub: "Your clinician uses these to send your results and any follow-up questions.",
    fields: [
      { type: "row", fields: [
        { key: "first_name", type: "text", label: "First name", autocomplete: "given-name" },
        { key: "last_name", type: "text", label: "Last name", autocomplete: "family-name" } ] },
      { key: "email", type: "email", label: "Email", autocomplete: "email", validate: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || "Please enter a valid email." },
      { key: "phone", type: "tel", label: "Mobile phone", autocomplete: "tel", validate: (v) => v.replace(/\D/g, "").length >= 10 || "Please enter a 10-digit US number." },
      { key: "consent", type: "consent", label: 'I agree to the <a href="legal/terms.html" target="_blank">Terms</a>, <a href="legal/privacy.html" target="_blank">Privacy Policy</a> and <a href="legal/telehealth-consent.html" target="_blank">Telehealth Consent</a>, and confirm my answers are accurate.' },
    ] });
  const adultRule = (calc) => ({ after: "about", when: () => calc.age() > 0 && calc.age() < 18, reason: "Treatment through this service is only available to adults aged 18 and over." });
  const stateRule = (A, C) => ({ after: "state", when: () => A.state && !(C.states || []).includes(A.state), reason: "We can't yet provide care in your state." });

  window.QUIZ_DEFS = {
    /* ================= WEIGHT LOSS ================= */
    "weight-loss": ({ A, calc, has, anyReal, NONE, C }) => ({
      name: "Weight Loss", dqTitle: "GLP-1 treatment through us isn't the right fit right now.",
      flags: () => [A.bp === "160/100 or higher" && "high_bp", A.hr === "Over 110 bpm" && "high_hr", A.glp_history === "Yes, I'm taking one now" && "current_glp"].filter(Boolean),
      steps: [
        { id: "goal", kicker: "Weight Loss", title: "How much weight would you like to lose?", sub: "This helps your clinician understand your goals.", auto: true,
          fields: [{ key: "goal", type: "radio", options: ["1–20 lbs", "21–50 lbs", "51+ lbs", "I'm not sure yet"] }] },
        { id: "body", kicker: "About you", title: "What's your height and weight?", sub: "We use these to calculate your BMI, one of the main eligibility criteria.",
          fields: [
            { type: "height", label: "Height" },
            { key: "weight", type: "number", label: "Current weight (lbs)", min: 70, max: 700, placeholder: "e.g. 210" },
            { key: "goal_weight", type: "number", label: "Goal weight (lbs)", min: 70, max: 700, placeholder: "e.g. 170",
              validate: (v) => +v < +A.weight || "Your goal weight should be lower than your current weight." },
          ] },
        { id: "reference", type: "info", render: () => {
            const bmi = calc.bmi(), lose = calc.toLose(), w = +A.weight;
            const sema = Math.round(w * 0.149), tirz = Math.round(w * 0.209);
            const pct = (n) => Math.min(100, Math.round((n / Math.max(lose, tirz, 1)) * 100));
            return `<span class="q-kicker">Your numbers</span>
              <h1 class="q-title">Your goal: lose ${lose} lbs.</h1>
              <p class="q-sub">Here's how that compares with average results in the main clinical trials, scaled to your current weight of ${w} lbs.</p>
              <div class="q-info">
                <div class="q-stat"><b>${bmi.toFixed(1)}</b><span>your BMI</span></div>
                <div class="q-compare">
                  <div><small><span>Your goal</span><span>${lose} lbs</span></small><div class="bar alt"><i style="width:${pct(lose)}%"></i></div></div>
                  <div><small><span>Semaglutide trial average (14.9%)</span><span>≈ ${sema} lbs</span></small><div class="bar"><i style="width:${pct(sema)}%"></i></div></div>
                  <div><small><span>Tirzepatide trial average (20.9%)</span><span>≈ ${tirz} lbs</span></small><div class="bar"><i style="width:${pct(tirz)}%"></i></div></div>
                </div>
                <p class="q-cite">Averages over 68–72 weeks in STEP 1 (NEJM 2021) and SURMOUNT-1 (NEJM 2022) with FDA-approved medication plus diet and activity changes. Your results may differ, and these are not a prediction.</p>
              </div>`;
          } },
        aboutStep(),
        { id: "pregnancy", kicker: "Health check", title: "Do any of these apply to you?", sub: "GLP-1 medicines should not be used during pregnancy or while breastfeeding.",
          showIf: () => A.sex === "Female",
          fields: [{ key: "pregnancy", type: "checkbox", options: ["Pregnant or could be pregnant", "Trying to become pregnant in the next 3 months", "Breastfeeding", NONE] }] },
        { id: "exclusions", kicker: "Health check", title: "Have you ever had any of these?", sub: "Select all that apply. These help us make sure treatment is safe for you.",
          fields: [{ key: "exclusions", type: "checkbox", options: [
            "Medullary thyroid cancer (personal or family history)", "Multiple endocrine neoplasia type 2 (MEN2)", "Pancreatitis", "Type 1 diabetes",
            "Diabetic retinopathy", "Gastroparesis or severe stomach/bowel disease", "End-stage kidney or liver disease", "Active cancer treatment",
            "A current eating disorder (anorexia or bulimia)", "Thoughts of suicide in the past year", NONE] }] },
        { id: "conditions", kicker: "Health check", title: "Do you have any of these conditions?", sub: "Weight-related conditions can affect eligibility and your treatment plan.",
          fields: [{ key: "conditions", type: "checkbox", options: [
            "High blood pressure", "Prediabetes or insulin resistance", "Type 2 diabetes", "High cholesterol or triglycerides",
            "Sleep apnea", "Fatty liver disease", "Heart disease", "Polycystic ovary syndrome (PCOS)", "Osteoarthritis", "Gallbladder disease", NONE] }] },
        { id: "glp", kicker: "Medication history", title: "Have you taken a GLP-1 medication before?",
          fields: [
            { key: "glp_history", type: "radio", options: ["Yes, I'm taking one now", "Yes, in the past", "No, never"] },
            { key: "glp_details", type: "textarea", label: "Which medication, what dose, and when was your last dose?", placeholder: "e.g. Semaglutide 0.5 mg weekly, last dose 9 days ago",
              showIf: () => A.glp_history && A.glp_history !== "No, never" },
          ] },
        rxStep(A),
        { id: "vitals", kicker: "Health check", title: "Your recent blood pressure and heart rate", sub: "Your best estimate is fine. Choose \"I don't know\" if you haven't checked recently.",
          fields: [bpField, { key: "hr", type: "radio", label: "Resting heart rate", options: ["Under 60 bpm", "60–100 bpm", "101–110 bpm", "Over 110 bpm", "I don't know"] }] },
        stateStep(C, "medication"),
        contactStep(),
      ],
      dq: [
        adultRule(calc),
        { after: "pregnancy", when: () => anyReal("pregnancy"), reason: "GLP-1 medicines aren't recommended during pregnancy, when trying to conceive, or while breastfeeding." },
        { after: "exclusions", when: () => anyReal("exclusions"), reason: "One or more of the conditions you selected means GLP-1 treatment may not be safe for you without in-person specialist care." },
        { after: "conditions", when: () => calc.bmi() < 27 || (calc.bmi() < 30 && !anyReal("conditions")),
          reason: () => `GLP-1 medicines for weight management are approved for a BMI of 30 or more, or 27 or more with a weight-related condition. Your BMI is ${calc.bmi().toFixed(1)}.` },
        stateRule(A, C),
      ],
    }),

    /* ================= SKIN CARE ================= */
    "skin-care": ({ A, calc, has, anyReal, NONE, C }) => ({
      name: "Skin Care", dqTitle: "Online skin treatment isn't the right fit right now.",
      flags: () => [anyReal("skin_pregnancy") && "pregnancy_safe_only", has("skin_history", "Rosacea") && "rosacea", has("skin_history", "Isotretinoin (Accutane) in the past 6 months") && "recent_isotretinoin"].filter(Boolean),
      steps: [
        { id: "concern", kicker: "Skin Care", title: "What would you most like to improve?", sub: "Pick your main goal. You can tell your clinician about others later.", auto: true,
          fields: [{ key: "concern", type: "radio", options: ["Fine lines and wrinkles", "Acne and breakouts", "Dark spots or melasma", "Rough texture or dullness"] }] },
        { id: "skin", kicker: "Your skin", title: "Tell us about your skin",
          fields: [
            { key: "skin_type", type: "radio", label: "How would you describe your skin?", options: ["Oily", "Dry", "Combination", "Normal", "Sensitive"] },
            { key: "retinoid", type: "radio", label: "Have you used a prescription retinoid (such as tretinoin) before?", options: ["Yes, I use one now", "Yes, in the past", "No"] },
            { key: "routine", type: "textarea", label: "What's in your current routine?", placeholder: "e.g. gentle cleanser, vitamin C serum, SPF 50", optional: true },
          ] },
        aboutStep(),
        { id: "skin_preg", kicker: "Health check", title: "Do any of these apply to you?", sub: "Tretinoin and hydroquinone are generally avoided during pregnancy and breastfeeding.",
          showIf: () => A.sex === "Female",
          fields: [{ key: "skin_pregnancy", type: "checkbox", options: ["Pregnant or could be pregnant", "Trying to become pregnant", "Breastfeeding", NONE] }] },
        { id: "skin_history", kicker: "Health check", title: "Do you have, or have you had, any of these?", sub: "Select all that apply.",
          fields: [{ key: "skin_history", type: "checkbox", options: [
            "Skin cancer on the face (current or past)", "A mole or spot that's changing, bleeding or growing", "An active skin infection on the face",
            "Eczema or psoriasis on the face", "Rosacea", "Isotretinoin (Accutane) in the past 6 months", "Lupus or another autoimmune skin condition", NONE] }] },
        { id: "photos", kicker: "Photos", title: "Add photos of your skin", sub: "Take them in natural light, without makeup, facing the camera and from each side. Only your care team can see them.",
          fields: [
            { key: "photo_front", type: "photo", label: "Front of face" },
            { key: "photo_left", type: "photo", label: "Left side", optional: true },
            { key: "photo_right", type: "photo", label: "Right side", optional: true },
          ] },
        rxStep(A),
        stateStep(C, "formula"),
        contactStep(),
      ],
      dq: [
        adultRule(calc),
        { after: "skin_history", when: () => has("skin_history", "Skin cancer on the face (current or past)") || has("skin_history", "A mole or spot that's changing, bleeding or growing") || has("skin_history", "An active skin infection on the face"),
          reason: "Skin cancer, a changing mole, or an active infection needs to be seen in person by a dermatologist before starting prescription skin treatment." },
        stateRule(A, C),
      ],
    }),

    /* ================= MEN'S SEXUAL HEALTH ================= */
    "mens-health": ({ A, calc, has, anyReal, NONE, C }) => ({
      name: "Men's Sexual Health", dqTitle: "ED medication through us isn't safe for you right now.",
      flags: () => [has("ed_meds", "Alpha-blockers (e.g. tamsulosin, doxazosin)") && "alpha_blocker", has("ed_meds", "HIV medicines or strong antifungals/antibiotics (e.g. ritonavir, ketoconazole, clarithromycin)") && "cyp3a4", has("ed_heart", "Sickle cell anaemia, leukaemia or multiple myeloma") && "priapism_risk", A.ed_onset === "Suddenly" && "sudden_onset"].filter(Boolean),
      steps: [
        { id: "ed_goal", kicker: "Men's Health", title: "What are you looking for help with?", sub: "Everything you share is confidential.", auto: true,
          fields: [{ key: "ed_goal", type: "radio", options: ["Getting an erection", "Keeping an erection", "Both", "Being ready any time (daily option)"] }] },
        aboutStep({ sexHint: "These medicines are prescribed for men with erectile dysfunction." }),
        { id: "ed_history", kicker: "Your symptoms", title: "About your erections",
          fields: [
            { key: "ed_freq", type: "radio", label: "How often do you have trouble getting or keeping an erection?", options: ["Rarely", "Sometimes", "Most of the time", "Every time"] },
            { key: "ed_onset", type: "radio", label: "How did it start?", options: ["Gradually", "Suddenly", "I'm not sure"], two: false },
            { key: "ed_morning", type: "radio", label: "Do you still get erections in the morning or on your own?", options: ["Yes", "Sometimes", "No"] },
          ] },
        { id: "ed_heart", kicker: "Heart health", title: "Do any of these apply to you?", sub: "Select all that apply. Sex puts some strain on the heart, so these matter.",
          fields: [{ key: "ed_heart", type: "checkbox", options: [
            "Chest pain or angina", "Heart attack, stroke or heart failure in the past 6 months", "Very low blood pressure (below 90/50)",
            "Uncontrolled high blood pressure (above 170/100)", "An irregular heartbeat that isn't controlled", "Sudden vision loss in one eye (NAION) or retinitis pigmentosa",
            "Severe liver or kidney disease", "Sickle cell anaemia, leukaemia or multiple myeloma", NONE] }] },
        { id: "ed_meds", kicker: "Medicines", title: "Do you take any of these?", sub: "Some combinations can cause a dangerous drop in blood pressure.",
          fields: [{ key: "ed_meds", type: "checkbox", options: [
            "Nitrates (nitroglycerin, isosorbide) or \"poppers\"", "Riociguat (Adempas)", "Alpha-blockers (e.g. tamsulosin, doxazosin)",
            "HIV medicines or strong antifungals/antibiotics (e.g. ritonavir, ketoconazole, clarithromycin)", "Another ED medicine", NONE] }] },
        { id: "ed_fitness", kicker: "Heart health", title: "One more heart question",
          fields: [
            { key: "ed_exertion", type: "radio", label: "Can you climb two flights of stairs, or walk briskly for 20 minutes, without chest pain or severe shortness of breath?", options: ["Yes", "No"], two: true },
            bpField,
          ] },
        rxStep(A),
        stateStep(C, "medication"),
        contactStep(),
      ],
      dq: [
        adultRule(calc),
        { after: "about", when: () => A.sex === "Female", reason: "Sildenafil and tadalafil are prescribed for erectile dysfunction in men. We don't currently offer treatment for women's sexual health." },
        { after: "ed_heart", when: () => ["Chest pain or angina", "Heart attack, stroke or heart failure in the past 6 months", "Very low blood pressure (below 90/50)", "Uncontrolled high blood pressure (above 170/100)", "An irregular heartbeat that isn't controlled", "Sudden vision loss in one eye (NAION) or retinitis pigmentosa", "Severe liver or kidney disease"].some((v) => has("ed_heart", v)),
          reason: "Based on your heart, blood pressure, eye or organ health, ED medication may not be safe without an in-person check-up. Please speak to your doctor, who can examine you." },
        { after: "ed_meds", when: () => has("ed_meds", "Nitrates (nitroglycerin, isosorbide) or \"poppers\"") || has("ed_meds", "Riociguat (Adempas)"),
          reason: "Sildenafil and tadalafil must never be taken with nitrates, poppers or riociguat. The combination can cause a sudden, dangerous drop in blood pressure." },
        { after: "ed_fitness", when: () => A.ed_exertion === "No" || A.bp === "160/100 or higher",
          reason: "Your answers suggest your heart may not be ready for the exertion of sex, or your blood pressure is high. Please see a doctor in person before starting ED medication." },
        stateRule(A, C),
      ],
    }),
  };
})();
