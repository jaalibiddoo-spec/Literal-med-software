import type { CurriculumCourse } from './medicalCurriculumTypes';

export const MEDICINE_PHARMACY_LAB_COURSES: CurriculumCourse[] = [
  // ══════════════════════════════════════════════════════════════════════════
  // 1. MEDICINE (MD / MBBS) — 5 REQUIRED CORE COURSES
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: 'med-anat-phys',
    code: 'MED-101',
    discipline: 'Medicine',
    title: 'Human Anatomy, Histology & Physiology',
    stage: 'Pre-Clinical',
    credits: 6,
    overview:
      'Integrated structural and functional foundations of the human body—from cellular membranes and autonomic control to cardiovascular, respiratory, renal, and neural homeostasis linked directly to clinical disease.',
    chapters: [
      {
        id: 'med-101-c1',
        number: 1,
        title: 'Anatomical Organization, Autonomic Nervous System & Homeostasis',
        readMinutes: 9,
        objectives: [
          'Relate gross anatomical planes and body cavities to clinical examination landmarks.',
          'Contrast sympathetic and parasympathetic receptors, neurotransmitters, and end-organ responses.',
          'Explain negative-feedback homeostatic loops in blood pressure, glucose, and temperature control.',
        ],
        sections: [
          {
            heading: 'Spatial Anatomy & Bedside Surface Landmarks',
            body: 'Clinical medicine translates three-dimensional anatomy into rapid bedside surface landmarks. The sternal angle (angle of Louis, T4–T5) marks the articulation of the second rib, the tracheal bifurcation (carina), and the division between superior and inferior mediastinum. In the abdomen, McBurney’s point (one-third of the distance from the anterior superior iliac spine to the umbilicus) localizes the appendiceal base, while Murphy’s point guides gallbladder tenderness assessment.',
            bullets: [
              'Thorax: Right 2nd ICS = aortic area; Left 2nd ICS = pulmonic; Left 4th–5th ICS = tricuspid; Left 5th ICS midclavicular = mitral apex.',
              'Pleural reflection extends down to ribs 8 (midclavicular), 10 (midaxillary), and 12 (posterior) — perform thoracentesis superior to the rib margin to spare the neurovascular bundle.',
              'Lumbar puncture enters L3–L4 or L4–L5 (intercristal/Tuffier line) well below the adult conus medullaris (L1–L2).',
            ],
            pearl: 'Always insert chest tubes and thoracentesis needles along the UPPER border of the lower rib ("VAN" — Vein, Artery, Nerve run in the costal groove underneath).',
          },
          {
            heading: 'Autonomic Receptor Physiology',
            body: 'The autonomic nervous system maintains visceral stability via dual opposing outputs. Sympathetic fibers originate from thoracolumbar segments (T1–L2), releasing norepinephrine at adrenergic alpha/beta receptors (with cholinergic exception at sweat glands). Parasympathetic fibers emerge via craniosacral outflow (CN III, VII, IX, X and S2–S4), releasing acetylcholine at muscarinic receptors.',
            bullets: [
              'Alpha-1 (Gq): Vascular smooth muscle vasoconstriction, pupil dilation (radial muscle), internal urethral sphincter contraction.',
              'Beta-1 (Gs): Increased heart rate (chronotropy), contractility (inotropy), AV conduction, and renal renin release.',
              'Beta-2 (Gs): Bronchodilation, uterine relaxation (tocolysis), glycogenolysis, and skeletal muscle vasodilation.',
              'M2 (Gi): Decreased SA/AV nodal rate; M3 (Gq): Bronchoconstriction, secretions, gut peristalsis, bladder detrusor contraction.',
            ],
          },
        ],
        caseStudy: {
          title: 'Acute Bronchospasm & Tachycardia',
          presentation: 'A 24-year-old student with asthma presents with wheezing and SpO2 90%.',
          reasoning: 'Inhaled beta-2 agonists (e.g., salbutamol/albuterol) relax bronchial smooth muscle via Gs-coupled cAMP elevation. Mild tachycardia occurs via beta-2 cardiac stimulation and partial beta-1 spillover.',
          takeaway: 'Matching receptor physiology explains both therapeutic relief and predictable side effects like tremor and mild hypokalemia.',
        },
        reviewQuestions: [
          {
            question: 'Which vertebral level corresponds to the adult sternal angle (angle of Louis) and carina?',
            answer: 'T4–T5 intervertebral disc level.',
          },
          {
            question: 'Why does hypokalemia accompany high-dose beta-2 agonist therapy?',
            answer: 'Beta-2 activation stimulates Na+/K+-ATPase pumps, shifting extracellular potassium into cells.',
          },
        ],
      },
      {
        id: 'med-101-c2',
        number: 2,
        title: 'Cardiovascular & Pulmonary Physiology',
        readMinutes: 10,
        objectives: [
          'Calculate Mean Arterial Pressure (MAP) and explain the determinants of cardiac output.',
          'Analyze Frank-Starling mechanics and the oxyhemoglobin dissociation curve.',
        ],
        sections: [
          {
            heading: 'Hemodynamics & Cardiac Output',
            body: 'Tissue perfusion depends on Mean Arterial Pressure (MAP = DBP + 1/3 [SBP − DBP], normally 70–105 mmHg) and Cardiac Output (CO = Heart Rate × Stroke Volume). Stroke volume is governed by preload (ventricular end-diastolic volume), afterload (arterial resistance), and contractility. The Frank-Starling law states that greater diastolic stretch increases contractile force up to physiological limits—explaining why severe fluid overload eventually precipitates pulmonary edema in a failing ventricle.',
            pearl: 'Target MAP >= 65 mmHg is the foundational initial perfusion threshold in shock resuscitation, paired with clinical perfusion signs (urine output, lactate, mentation).',
          },
          {
            heading: 'Gas Exchange, V/Q Matching & Oxygen Delivery',
            body: 'Alveolar ventilation (V) must match pulmonary capillary perfusion (Q) for efficient gas transfer. A low V/Q ratio (shunt physiology, e.g., pneumonia, pulmonary edema) causes hypoxemia poorly responsive to low-flow oxygen when shunt fraction is large. Dead space (high V/Q, e.g., massive pulmonary embolism) impairs CO2 clearance.',
            bullets: [
              'Right-shift of Hb-O2 curve (CADET, face Right!): increased CO2, Acidosis, 2,3-BPG, Exercise, Temperature — unloads O2 into tissues.',
              'Left-shift: alkalosis, hypothermia, fetal hemoglobin (HbF), CO poisoning — binds O2 tightly.',
            ],
          },
        ],
        reviewQuestions: [
          {
            question: 'What is the approximate MAP for a patient with BP 102/60 mmHg?',
            answer: 'MAP = 60 + (102 − 60)/3 = 60 + 14 = 74 mmHg.',
          },
        ],
      },
      {
        id: 'med-101-c3',
        number: 3,
        title: 'Renal Filtration, Fluid Compartments & Acid-Base Balance',
        readMinutes: 9,
        objectives: [
          'Distinguish intracellular, interstitial, and plasma fluid compartments.',
          'Trace nephron segment transport and interpret aldosterone/ADH regulation.',
        ],
        sections: [
          {
            heading: 'Nephron Segment Physiology',
            body: 'Roughly 60% of adult body weight is water (two-thirds intracellular, one-third extracellular). The kidneys filter ~180 L/day across the glomerulus and reclaim >99% via specialized segments: the proximal convoluted tubule reabsorbs most glucose, amino acids, bicarbonate, and NaCl; the thick ascending loop of Henle houses the NKCC2 cotransporter (loop diuretic target); and the collecting duct responds to ADH (water via aquaporin-2) and aldosterone (Na+ retention, K+ and H+ excretion).',
            bullets: [
              'Afferent arteriole dilation (prostaglandins) preserves GFR; NSAIDs block this in dehydration/CKD.',
              'Efferent arteriole constriction (angiotensin II) maintains GFR; ACEi/ARBs relieve intraglomerular hypertension but require creatinine/K+ monitoring.',
            ],
          },
        ],
        reviewQuestions: [
          {
            question: 'Which nephron transporter is inhibited by furosemide?',
            answer: 'The Na+/K+/2Cl− (NKCC2) cotransporter in the thick ascending limb of the loop of Henle.',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'med-101-default',
        title: 'Qubee & Fidel Integrated Anatomy & Physiology',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Complete Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Concise, clinically linked chapters engineered for continuous studio reading and instant PDF download.',
        whyChoose: 'Best starting point — works offline and compiles directly into your curriculum PDF.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Clear, structured university textbook linking anatomy and physiology directly to bedside clinical medicine.',
      },
      {
        id: 'med-101-openstax',
        title: 'OpenStax Anatomy & Physiology (2nd Ed.)',
        authorOrOrg: 'Rice University / OpenStax',
        editionNote: 'Free Open-Access Textbook',
        style: 'Open-Access Free Book',
        summary: 'Peer-reviewed, openly licensed full textbook covering every organ system with rich diagrams and quizzes.',
        whyChoose: 'Ideal when you want a full, free, legally downloadable university textbook.',
        externalUrl: 'https://openstax.org/details/books/anatomy-and-physiology-2e',
        isOpenAccess: true,
        editionPromptStyle: 'Expansive OpenStax-style pedagogical explanations with step-by-step physiological mechanisms and visual mental models.',
      },
      {
        id: 'med-101-statpearls',
        title: 'NCBI StatPearls Anatomy & Physiology Library',
        authorOrOrg: 'National Library of Medicine (NCBI)',
        editionNote: 'Free Living Reference',
        style: 'Gold-Standard Reference',
        summary: 'Continuously peer-reviewed anatomical and physiological monographs linked to clinical relevance.',
        whyChoose: 'Best for fast, updated clinical verification of specific organs, nerves, or pathways.',
        externalUrl: 'https://www.ncbi.nlm.nih.gov/books/NBK430685/',
        isOpenAccess: true,
        editionPromptStyle: 'Authoritative StatPearls monograph style emphasizing clinical significance, anatomical variants, and pathophysiology.',
      },
      {
        id: 'med-101-costanzo-style',
        title: 'Rapid-Review Physiology Companion (Board Style)',
        authorOrOrg: 'High-Yield Exam Lens',
        editionNote: 'Alternative Studio Edition',
        style: 'Concise Rapid Review',
        summary: 'High-yield equation tables, receptor mnemonics, and exam-focused physiological arrows.',
        whyChoose: 'Perfect right before exams for active recall and formula mastery.',
        externalUrl: 'https://www.ncbi.nlm.nih.gov/books/',
        editionPromptStyle: 'Ultra-high-yield board-review style with crisp summary arrows, mnemonics, comparison tables, and classic exam traps.',
      },
    ],
  },
  {
    id: 'med-path-biochem',
    code: 'MED-201',
    discipline: 'Medicine',
    title: 'General Pathology & Medical Biochemistry',
    stage: 'Pre-Clinical',
    credits: 5,
    overview:
      'Mechanisms of cellular injury, necrosis vs. apoptosis, inflammation, hemostasis, neoplasia, metabolic pathways, and inborn errors linked to laboratory biomarkers.',
    chapters: [
      {
        id: 'med-201-c1',
        number: 1,
        title: 'Cell Injury, Adaptation, Necrosis & Apoptosis',
        readMinutes: 8,
        objectives: [
          'Differentiate reversible cellular swelling from irreversible membrane/mitochondrial injury.',
          'Contrast morphological patterns of necrosis and caspase-mediated apoptosis.',
        ],
        sections: [
          {
            heading: 'Adaptive Responses & Injury Pathways',
            body: 'Cells adapt to stress through hypertrophy (increased cell size, e.g., left ventricular myocardium in hypertension), hyperplasia (increased cell number), atrophy, or metaplasia (reversible replacement of one mature epithelium by another, such as Barrett esophagus). When stress exceeds adaptive capacity—via hypoxia, oxidative free radicals, toxins, or ATP depletion—Na+/K+-ATPase fails, causing cellular swelling and ER detachment. Irreversible injury is marked by severe mitochondrial permeability transition and plasma membrane rupture.',
            bullets: [
              'Coagulative necrosis: preserved ghost architecture (ischemia in heart, kidney, spleen).',
              'Liquefactive necrosis: enzymatic digestion (brain infarct, bacterial abscess).',
              'Caseous necrosis: friable cheese-like granulomas (Mycobacterium tuberculosis).',
              'Apoptosis: energy-dependent, caspase-driven programmed shrinkage with NO inflammatory leak.',
            ],
          },
        ],
        reviewQuestions: [
          {
            question: 'Which necrosis pattern characterizes tuberculous granulomas?',
            answer: 'Caseous necrosis (central amorphous debris surrounded by epithelioid macrophages and lymphocytes).',
          },
        ],
      },
      {
        id: 'med-201-c2',
        number: 2,
        title: 'Acute vs. Chronic Inflammation & Tissue Repair',
        readMinutes: 8,
        objectives: [
          'Trace leukocyte margination, rolling, adhesion, and diapedesis.',
          'Distinguish exudative vs. transudative effusions and granulomatous inflammation.',
        ],
        sections: [
          {
            heading: 'Vascular & Cellular Events',
            body: 'Acute inflammation begins within minutes via histamine, prostaglandins, and leukotrienes causing vasodilation and increased vascular permeability (rubor, calor, tumor, dolor, functio laesa). Neutrophils exit postcapillary venules via selectin-mediated rolling, integrin-mediated firm adhesion, and PECAM-1 transmigration toward C5a and IL-8 gradients. Persistent stimuli drive chronic inflammation dominated by macrophages, lymphocytes, angiogenesis, and fibrosis.',
            pearl: 'In pleural fluid analysis, Light’s criteria help separate exudates (high protein/LDH ratio — infection, malignancy) from transudates (heart failure, cirrhosis).',
          },
        ],
        reviewQuestions: [
          {
            question: 'Which immune cell dominates early acute bacterial inflammation (first 6–24 hours)?',
            answer: 'Neutrophils (polymorphonuclear leukocytes).',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'med-201-default',
        title: 'Qubee & Fidel Pathology & Biochemistry Text',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Concise mechanistic pathology integrated with clinical biomarkers.',
        whyChoose: 'Fast offline reading and instant PDF export.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Clear mechanistic pathology linking histology, biochemistry, and bedside lab findings.',
      },
      {
        id: 'med-201-statpearls',
        title: 'NCBI Bookshelf: Pathology & Biochemistry Monographs',
        authorOrOrg: 'National Library of Medicine',
        editionNote: 'Free Open-Access',
        style: 'Open-Access Free Book',
        summary: 'Deep peer-reviewed articles on cell biology, necrosis, neoplasia, and metabolic disorders.',
        whyChoose: 'Always current and free to read online.',
        externalUrl: 'https://www.ncbi.nlm.nih.gov/books/',
        isOpenAccess: true,
        editionPromptStyle: 'Comprehensive NCBI StatPearls textbook depth with molecular signaling pathways and clinical correlation.',
      },
      {
        id: 'med-201-case-lens',
        title: 'Case-Based Pathophysiology Edition',
        authorOrOrg: 'Clinical Correlation Lens',
        editionNote: 'Alternative Studio Edition',
        style: 'Case-Based Clinical',
        summary: 'Teaches pathology backward from patient signs, biopsies, and lab derangements.',
        whyChoose: 'Great for bridging pre-clinical science into clinical clerkships.',
        externalUrl: 'https://pubmed.ncbi.nlm.nih.gov/',
        editionPromptStyle: 'Case-first diagnostic reasoning connecting symptoms, lab abnormalities, and underlying cellular pathology.',
      },
    ],
  },
  {
    id: 'med-internal',
    code: 'MED-301',
    discipline: 'Medicine',
    title: 'Internal Medicine & Clinical Reasoning',
    stage: 'Core Clinical',
    credits: 8,
    overview:
      'Systematic history, diagnostic reasoning, and evidence-based management across cardiology, pulmonology, nephrology, gastroenterology, endocrinology, and neurology.',
    chapters: [
      {
        id: 'med-301-c1',
        number: 1,
        title: 'Cardiology: Acute Coronary Syndrome & Heart Failure',
        readMinutes: 10,
        objectives: [
          'Differentiate STEMI, NSTEMI, and unstable angina using ECG and high-sensitivity troponin.',
          'Outline guideline-directed medical therapy (GDMT) pillars for HFrEF.',
        ],
        sections: [
          {
            heading: 'Acute Coronary Syndrome (ACS) Triage',
            body: 'Suspect ACS in acute chest pressure, diaphoresis, jaw/arm radiation, or atypical dyspnea/fatigue (especially older adults, women, and patients with diabetes). Obtain a 12-lead ECG within 10 minutes of arrival. ST-elevation in contiguous leads (or new presumed-ischemic LBBB with Sgarbossa criteria) signals STEMI requiring emergent reperfusion (primary PCI preferred if timely, or fibrinolysis per protocol). Serial high-sensitivity troponin distinguishes NSTEMI (myocardial necrosis) from unstable angina.',
            bullets: [
              'Initial stabilization: titrate oxygen only if SpO2 < 90% (or respiratory distress), chewed aspirin (if no contraindication), P2Y12 inhibitor per strategy, anticoagulation, nitrates if no hypotension/RV infarct/PDE5 inhibitor.',
              'Watch for acute complications: ventricular arrhythmia, cardiogenic shock, acute mitral regurgitation, or pericarditis.',
            ],
            pearl: 'Avoid nitrates in inferior STEMI with suspected right ventricular infarction (hypotension, elevated JVP, clear lungs) — RV output is preload-dependent.',
          },
          {
            heading: 'Heart Failure with Reduced Ejection Fraction (HFrEF)',
            body: 'Modern guideline-directed medical therapy (ESC/AHA) centers on four mortality-reducing foundational pillars initiated safely and titrated as tolerated: (1) ARNI (or ACEi/ARB), (2) evidence-based beta-blocker (carvedilol, metoprolol succinate, or bisoprolol), (3) mineralocorticoid receptor antagonist (spironolactone/eplerenone), and (4) SGLT2 inhibitor (dapagliflozin/empagliflozin), alongside loop diuretics purely for congestion relief.',
          },
        ],
        caseStudy: {
          title: 'Anterior Chest Pain with ST Elevation',
          presentation: 'A 58-year-old man presents with 45 minutes of crushing substernal chest pain and ST elevation in V2–V4.',
          reasoning: 'Contiguous anterior ST elevations indicate acute LAD territory occlusion (anterior STEMI). Activate reperfusion immediately alongside antiplatelet loading and continuous rhythm monitoring.',
          takeaway: 'Every minute of delayed reperfusion translates to irreversible myocardial loss ("time is muscle").',
        },
        reviewQuestions: [
          {
            question: 'Within how many minutes should an ECG be acquired for suspected ACS?',
            answer: 'Within 10 minutes of first medical contact / arrival.',
          },
        ],
      },
      {
        id: 'med-301-c2',
        number: 2,
        title: 'Pulmonology, Sepsis & Acid-Base Disorders',
        readMinutes: 9,
        objectives: [
          'Classify pneumonia severity and first-hour sepsis bundle priorities.',
          'Solve complex metabolic and respiratory acid-base cases using Anion Gap.',
        ],
        sections: [
          {
            heading: 'Community-Acquired Pneumonia & Sepsis Triage',
            body: 'CURB-65 (Confusion, Urea > 7 mmol/L, RR >= 30, BP < 90/60, age >= 65) supports site-of-care decisions alongside clinical judgment and oxygenation. In any patient with suspected infection and acute organ dysfunction, execute the Surviving Sepsis first-hour priorities in parallel: measure lactate, draw 2 sets of blood cultures (without delaying therapy), administer appropriate empiric IV antimicrobials, and resuscitate hypotension or lactate >= 4 mmol/L with balanced crystalloids while continuously reassessing hemodynamic response.',
            bullets: [
              'High Anion Gap Metabolic Acidosis (Na+ − [Cl− + HCO3−] > 12 mEq/L): DKA, lactic acidosis, uremia, toxic alcohols, salicylates.',
              'Always correct Anion Gap for hypoalbuminemia: add ~2.5 mEq/L for every 1 g/dL albumin drop below 4.0 g/dL.',
            ],
          },
        ],
        reviewQuestions: [
          {
            question: 'Which adjustment is essential when evaluating Anion Gap in a patient with serum albumin of 2.0 g/dL?',
            answer: 'Add approximately 5 mEq/L to the calculated Anion Gap (2.5 × [4.0 − 2.0]).',
          },
        ],
      },
      {
        id: 'med-301-c3',
        number: 3,
        title: 'Endocrinology & Acute Metabolic Emergencies (DKA vs. HHS)',
        readMinutes: 8,
        objectives: [
          'Differentiate Diabetic Ketoacidosis (DKA) and Hyperosmolar Hyperglycemic State (HHS).',
          'Apply potassium-safe insulin and fluid resuscitation sequencing.',
        ],
        sections: [
          {
            heading: 'Safe Management Principles',
            body: 'DKA presents with hyperglycemia (commonly > 250 mg/dL, or euglycemic with SGLT2i), ketonemia/ketonuria, and high-anion-gap metabolic acidosis (pH < 7.30, HCO3− < 18 mEq/L). HHS presents with extreme hyperglycemia (commonly > 600 mg/dL), marked hyperosmolality (> 320 mOsm/kg), and minimal ketosis. Both demand urgent isotonic crystalloid restoration FIRST, careful potassium verification before starting insulin (delay insulin if K+ < 3.3 mEq/L until repleted!), and monitoring for cerebral edema in young patients.',
            pearl: 'Check serum potassium before every DKA insulin infusion — insulin drives K+ intracellularly and can trigger fatal arrhythmias if K+ < 3.3 mEq/L.',
          },
        ],
        reviewQuestions: [
          {
            question: 'If a DKA patient arrives with serum K+ of 2.9 mEq/L, what is the immediate priority before starting insulin?',
            answer: 'Hold insulin temporarily, give IV fluids, and aggressively replete potassium until K+ >= 3.3 mEq/L.',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'med-301-default',
        title: 'Qubee & Fidel Internal Medicine Textbook',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Guideline-aligned clinical medicine designed for continuous study and PDF download.',
        whyChoose: 'Structured bedside protocols and worked cases ready offline.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Clear, authoritative internal medicine textbook grounded in ESC/AHA, Surviving Sepsis, ADA, and WHO guidelines.',
      },
      {
        id: 'med-301-nice',
        title: 'NICE Clinical Knowledge Summaries & Guidance',
        authorOrOrg: 'NICE UK',
        editionNote: 'Free Evidence-Based Pathways',
        style: 'Gold-Standard Reference',
        summary: 'Step-by-step diagnostic and therapeutic pathways for acute and chronic internal medicine.',
        whyChoose: 'Unmatched clarity for day-to-day evidence-based clinical management.',
        externalUrl: 'https://www.nice.org.uk/guidance',
        isOpenAccess: true,
        editionPromptStyle: 'Structured NICE pathway style: diagnostic criteria, first-line/second-line management steps, and referral red flags.',
      },
      {
        id: 'med-301-who',
        title: 'WHO Clinical Guidelines & Essential Care',
        authorOrOrg: 'World Health Organization',
        editionNote: 'Global Open-Access Standard',
        style: 'Open-Access Free Book',
        summary: 'Globally applicable clinical management guidelines suited to both tertiary and resource-constrained settings.',
        whyChoose: 'Essential for public health, tropical medicine, and global practice.',
        externalUrl: 'https://www.who.int/publications/guidelines',
        isOpenAccess: true,
        editionPromptStyle: 'Practical WHO guideline style suited for broad global and low-resource clinical environments.',
      },
      {
        id: 'med-301-rapid',
        title: 'Step-Up Clinical Rapid Review (Ward Companion)',
        authorOrOrg: 'Pocket Ward Lens',
        editionNote: 'Alternative Studio Edition',
        style: 'Concise Rapid Review',
        summary: 'Bullet-dense diagnostic differentials, first-line workups, and ward-round pearls.',
        whyChoose: 'Fastest way to revise before ward rounds or OSCE exams.',
        externalUrl: 'https://www.ncbi.nlm.nih.gov/books/',
        editionPromptStyle: 'Concise pocket ward-handbook style with sharp workup checklists, differential lists, and first-line actions.',
      },
    ],
  },
  {
    id: 'med-infectious',
    code: 'MED-305',
    discipline: 'Medicine',
    title: 'Medical Microbiology & Infectious Diseases',
    stage: 'Core Clinical',
    credits: 5,
    overview:
      'Pathogen biology, syndromic febrile illness workup, malaria, tuberculosis, HIV, antimicrobial stewardship, and outbreak infection prevention.',
    chapters: [
      {
        id: 'med-305-c1',
        number: 1,
        title: 'Malaria, Tuberculosis & HIV Core Management Principles',
        readMinutes: 9,
        objectives: [
          'Distinguish uncomplicated vs. severe malaria warning signs and confirmation standards.',
          'Apply WHO principles for TB screening/diagnosis and HIV antiretroviral initiation.',
        ],
        sections: [
          {
            heading: 'Parasitologic Confirmation & Severe Malaria Red Flags',
            body: 'Confirm suspected malaria with microscopy (thick/thin blood film — gold standard for species & parasitemia) or quality-assured rapid diagnostic test (RDT). Uncomplicated P. falciparum malaria is treated with artemisinin-based combination therapy (ACT). Severe malaria—impaired consciousness, prostration, convulsions, severe anemia, hypoglycemia, jaundice, renal impairment, pulmonary edema, or shock—is a medical emergency requiring immediate parenteral artesunate and supportive organ care.',
            bullets: [
              'Tuberculosis: prioritize rapid molecular diagnostics (e.g., Xpert MTB/RIF) to detect both M. tuberculosis and rifampicin resistance.',
              'HIV: early antiretroviral therapy (ART) with viral suppression protects immune function and eliminates sexual transmission (U=U).',
            ],
          },
        ],
        reviewQuestions: [
          {
            question: 'What is the preferred emergency parenteral treatment for severe falciparum malaria?',
            answer: 'Intravenous (or IM if IV delayed) artesunate per WHO guidelines.',
          },
        ],
      },
      {
        id: 'med-305-c2',
        number: 2,
        title: 'Antimicrobial Stewardship & Infection Prevention',
        readMinutes: 7,
        objectives: [
          'Apply culture-guided de-escalation and shortest effective therapy duration.',
          'Select transmission-based precautions (contact, droplet, airborne).',
        ],
        sections: [
          {
            heading: 'Core Stewardship Rules',
            body: 'Before prescribing antibiotics, confirm a bacterial indication, draw targeted cultures when appropriate, choose the narrowest effective agent matching local antibiogram data, review allergy severity, verify renal/hepatic dosing, and reassess at 48–72 hours ("timeout") for IV-to-oral switch or de-escalation.',
            bullets: [
              'Contact: MRSA, VRE, C. difficile (soap & water handwashing for spores!).',
              'Droplet: influenza, meningococcal meningitis, pertussis (surgical mask).',
              'Airborne: pulmonary TB, measles, varicella (fit-tested N95 + negative pressure room).',
            ],
          },
        ],
        reviewQuestions: [
          {
            question: 'Which hand-hygiene method is required after caring for a patient with Clostridioides difficile?',
            answer: 'Washing hands with soap and water (alcohol rubs do not reliably kill C. difficile spores).',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'med-305-default',
        title: 'Qubee & Fidel Infectious Diseases Textbook',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Syndromic infectious disease and tropical medicine reference built for continuous reading.',
        whyChoose: 'Integrates WHO malaria/TB/HIV principles with stewardship pearls.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Clear infectious diseases textbook emphasizing syndromic approach, WHO guidance, and antimicrobial stewardship.',
      },
      {
        id: 'med-305-cdc',
        title: 'CDC MMWR & Outbreak Clinical Briefs',
        authorOrOrg: 'U.S. CDC',
        editionNote: 'Free Weekly Updates',
        style: 'Gold-Standard Reference',
        summary: 'Authoritative immunization, outbreak, and emerging pathogen recommendations.',
        whyChoose: 'Essential for staying current with real-time public health guidance.',
        externalUrl: 'https://www.cdc.gov/mmwr/index.html',
        isOpenAccess: true,
        editionPromptStyle: 'Concise public health alert and diagnostic/infection-control checklist format.',
      },
      {
        id: 'med-305-openstax-micro',
        title: 'OpenStax Microbiology (Free Full Book)',
        authorOrOrg: 'Rice University / OpenStax',
        editionNote: 'Open-Access Textbook',
        style: 'Open-Access Free Book',
        summary: 'Complete foundational textbook covering bacteria, viruses, fungi, parasites, and immunity.',
        whyChoose: 'Free comprehensive visual reference for microbiology mastery.',
        externalUrl: 'https://openstax.org/details/books/microbiology',
        isOpenAccess: true,
        editionPromptStyle: 'Thorough OpenStax microbiology style with clear organism taxonomy, virulence factors, and immune host defense.',
      },
    ],
  },
  {
    id: 'med-emergency',
    code: 'MED-401',
    discipline: 'Medicine',
    title: 'Emergency Medicine, Trauma & Critical Care',
    stage: 'Advanced',
    credits: 6,
    overview:
      'ABCDE primary survey, shock classification, airway escalation, acute stroke, anaphylaxis, trauma stabilization, and high-stakes resuscitation teamwork.',
    chapters: [
      {
        id: 'med-401-c1',
        number: 1,
        title: 'ABCDE Primary Survey & Shock Differentiation',
        readMinutes: 9,
        objectives: [
          'Execute the structured ABCDE primary survey while correcting life threats immediately.',
          'Differentiate hypovolemic, cardiogenic, obstructive, and distributive shock.',
        ],
        sections: [
          {
            heading: 'Four Classic Shock Categories',
            body: 'Shock is inadequate cellular oxygen delivery relative to metabolic demand—do not wait for hypotension alone; check tachycardia, mottled cool/warm skin, oliguria, altered mentation, and rising lactate. Hypovolemic shock (hemorrhage, severe dehydration) shows flat neck veins and cold extremities; cardiogenic shock shows elevated JVP and pulmonary crackles; obstructive shock (tension pneumothorax, tamponade, massive PE) demands immediate mechanical decompression/relief; distributive shock (sepsis, anaphylaxis, neurogenic) typically displays warm vasodilation initially.',
            pearl: 'Anaphylaxis first-line lifesaving drug is INTRAMUSCULAR epinephrine (0.3–0.5 mg of 1 mg/mL in adults) into the mid-outer thigh — never delay IM epinephrine for antihistamines or steroids.',
          },
        ],
        reviewQuestions: [
          {
            question: 'What is the immediate first-line medication and route for acute anaphylaxis?',
            answer: 'Intramuscular (IM) epinephrine into the anterolateral mid-thigh (vastus lateralis).',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'med-401-default',
        title: 'Qubee & Fidel Emergency & Critical Care Manual',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Actionable primary-survey protocols and acute resuscitation checklists.',
        whyChoose: 'Crisp emergency structure for rapid reading and PDF printing.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Urgent, structured emergency medicine manual prioritizing immediate stabilization, red flags, and time-critical steps.',
      },
      {
        id: 'med-401-who-et',
        title: 'WHO Emergency Care Toolkit & Trauma Guides',
        authorOrOrg: 'World Health Organization',
        editionNote: 'Open-Access Clinical Tools',
        style: 'Open-Access Free Book',
        summary: 'Standardized triage, trauma, and resuscitation tools designed for acute care departments worldwide.',
        whyChoose: 'Proven checklists adaptable to any hospital resource level.',
        externalUrl: 'https://www.who.int/health-topics/emergency-care',
        isOpenAccess: true,
        editionPromptStyle: 'WHO Basic Emergency Care structured ABCDE checklist style with crisp stabilization triggers.',
      },
      {
        id: 'med-401-cases',
        title: 'Acute Care Case Simulation Companion',
        authorOrOrg: 'Simulation Case Lens',
        editionNote: 'Alternative Studio Edition',
        style: 'Case-Based Clinical',
        summary: 'Walks through evolving emergency room cases minute-by-minute.',
        whyChoose: 'Builds sharp decision-making under time pressure.',
        externalUrl: 'https://pubmed.ncbi.nlm.nih.gov/',
        editionPromptStyle: 'Realistic minute-by-minute ED simulation cases with decision forks, vital sign shifts, and debrief pearls.',
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // 2. PHARMACY (BPharm / PharmD) — 5 REQUIRED CORE COURSES
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: 'pharm-pkpd',
    code: 'PHARM-101',
    discipline: 'Pharmacy',
    title: 'Pharmacokinetics (ADME) & Pharmacodynamics',
    stage: 'Pre-Clinical',
    credits: 5,
    overview:
      'Quantitative drug disposition—absorption, bioavailability, volume of distribution, hepatic metabolism, renal clearance, half-life, loading/maintenance dosing, and receptor theory.',
    chapters: [
      {
        id: 'pharm-101-c1',
        number: 1,
        title: 'ADME Principles, Half-Life & Dosing Equations',
        readMinutes: 10,
        objectives: [
          'Calculate loading dose, maintenance dose, and elimination half-life.',
          'Predict how renal/hepatic impairment alters steady-state drug exposure.',
        ],
        sections: [
          {
            heading: 'Core Pharmacokinetic Equations',
            body: 'Bioavailability (F) is the fraction of administered drug reaching systemic circulation unchanged (F = 1.0 for IV). Volume of distribution (Vd = Dose / C0) describes how widely a drug distributes beyond plasma. Clearance (CL) is the volume of plasma cleared of drug per unit time. Elimination half-life links both parameters: t½ = (0.693 × Vd) / CL. Steady state during constant dosing is achieved after roughly 4–5 half-lives regardless of dose magnitude.',
            bullets: [
              'Loading Dose (LD) = (Target Css × Vd) / F — depends on Vd, NOT clearance!',
              'Maintenance Dose (MD) = (Target Css × CL × τ) / F — depends on clearance (adjust in CKD/liver failure)!',
              'First-order elimination: constant fraction cleared per hour. Zero-order (e.g., ethanol, phenytoin, toxic aspirin): constant amount cleared per hour.',
            ],
            pearl: 'In severe renal failure, the LOADING dose of vancomycin or gentamicin usually remains normal (Vd unchanged or increased), while the MAINTENANCE interval is extended (CL reduced).',
          },
        ],
        reviewQuestions: [
          {
            question: 'How many half-lives are required to reach ~94–97% of steady-state plasma concentration?',
            answer: '4 to 5 half-lives.',
          },
        ],
      },
      {
        id: 'pharm-101-c2',
        number: 2,
        title: 'Pharmacodynamics, Receptor Signaling & Therapeutic Index',
        readMinutes: 8,
        objectives: [
          'Contrast full agonists, partial agonists, competitive antagonists, and non-competitive antagonists.',
          'Identify narrow therapeutic index (NTI) medications requiring TDM.',
        ],
        sections: [
          {
            heading: 'Efficacy, Potency & Safety Margins',
            body: 'Potency (EC50) reflects the concentration needed to achieve 50% of maximal effect (shifts curves left/right); efficacy (Emax) represents the maximum attainable response (vertical height). Competitive antagonists shift the agonist curve right without reducing Emax; non-competitive antagonists depress Emax. The Therapeutic Index (TD50 / ED50) quantifies safety—narrow-index drugs require therapeutic drug monitoring (TDM): warfarin, digoxin, lithium, vancomycin, aminoglycosides, phenytoin, theophylline.',
          },
        ],
        reviewQuestions: [
          {
            question: 'How does a reversible competitive antagonist alter an agonist’s log dose-response curve?',
            answer: 'It shifts the curve to the right (increases EC50 / lowers apparent potency) without changing Emax.',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'pharm-101-default',
        title: 'Qubee & Fidel PK/PD & Dosing Textbook',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Formula-first ADME, receptor mechanics, and clinical TDM essentials.',
        whyChoose: 'Fastest offline mastery with worked dosing equations.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Clear quantitative pharmacy textbook with worked PK/PD calculations and clinical dosing examples.',
      },
      {
        id: 'pharm-101-statpearls',
        title: 'NCBI StatPearls Pharmacology Monographs',
        authorOrOrg: 'National Library of Medicine',
        editionNote: 'Free Open-Access',
        style: 'Gold-Standard Reference',
        summary: 'Peer-reviewed monographs detailing mechanism, PK, dosing, adverse effects, and monitoring.',
        whyChoose: 'Free, up-to-date verification for every drug class.',
        externalUrl: 'https://www.ncbi.nlm.nih.gov/books/NBK507807/',
        isOpenAccess: true,
        editionPromptStyle: 'Clinical StatPearls drug monograph format covering MOA, ADME, adverse effects, monitoring, and contraindications.',
      },
      {
        id: 'pharm-101-medline',
        title: 'MedlinePlus Drug Information Reference',
        authorOrOrg: 'NLM / NIH',
        editionNote: 'Patient & Counseling Reference',
        style: 'Open-Access Free Book',
        summary: 'Clear medication counseling monographs explaining usage, warnings, and interactions.',
        whyChoose: 'Great companion for patient teach-back and safe counseling.',
        externalUrl: 'https://medlineplus.gov/druginformation.html',
        isOpenAccess: true,
        editionPromptStyle: 'Clear counseling-focused explanation translating complex pharmacology into safe patient guidance.',
      },
    ],
  },
  {
    id: 'pharm-therapeutics',
    code: 'PHARM-202',
    discipline: 'Pharmacy',
    title: 'Clinical Pharmacotherapy & Disease Management',
    stage: 'Core Clinical',
    credits: 7,
    overview:
      'Evidence-based drug selection, titration, and monitoring across cardiovascular, endocrine, respiratory, infectious, psychiatric, and anticoagulation disorders.',
    chapters: [
      {
        id: 'pharm-202-c1',
        number: 1,
        title: 'Anticoagulation: Warfarin, Heparins & DOACs',
        readMinutes: 9,
        objectives: [
          'Compare mechanism, monitoring, renal adjustments, and reversal strategies across anticoagulant classes.',
          'Spot high-risk CYP450 and food interactions with warfarin.',
        ],
        sections: [
          {
            heading: 'Class Comparison & Reversal Essentials',
            body: 'Unfractionated heparin (UFH) activates antithrombin III to inhibit Factors IIa and Xa (monitor aPTT or anti-Xa; safe in severe renal failure; reversed by protamine). Low-molecular-weight heparin (enoxaparin) primarily inhibits Factor Xa (renal adjustment below CrCl 30 mL/min). Warfarin inhibits Vitamin K epoxide reductase (monitor INR; strong CYP2C9/3A4 and Vitamin K diet interactions; reversed by Vitamin K + 4-factor PCC for major bleeding). DOACs (apixaban, rivaroxaban, edoxaban, dabigatran) avoid routine INR checks but still demand strict renal/weight/age dosing checks.',
            pearl: 'Always check for dual antiplatelet/anticoagulant duplication and NSAID co-prescribing before dispensing any anticoagulant.',
          },
        ],
        reviewQuestions: [
          {
            question: 'Which reversal agent is used for life-threatening bleeding due to unfractionated heparin?',
            answer: 'Protamine sulfate (1 mg per ~100 units heparin, adjusted for elapsed time).',
          },
        ],
      },
      {
        id: 'pharm-202-c2',
        number: 2,
        title: 'Diabetes, Hypertension & Inhaler Device Therapeutics',
        readMinutes: 8,
        objectives: [
          'Match diabetes pharmacotherapy to cardiac/renal comorbidities.',
          'Deliver safe teach-back counseling for MDI, DPI, and insulin pens.',
        ],
        sections: [
          {
            heading: 'Comorbidity-Driven Selection',
            body: 'Beyond HbA1c lowering, modern ADA/WHO standards prioritize cardiorenal protection: SGLT2 inhibitors (empagliflozin, dapagliflozin) reduce heart failure hospitalization and CKD progression; GLP-1 receptor agonists reduce major cardiovascular events and aid weight control. Metformin remains foundational when eGFR permits (check B12 periodically). For hypertension, combine thiazide-like diuretics, ACEi/ARBs (never combine ACEi + ARB!), or dihydropyridine CCBs based on comorbidities and pregnancy status.',
          },
        ],
        reviewQuestions: [
          {
            question: 'Why must ACE inhibitors and ARBs NOT be combined routinely?',
            answer: 'Dual blockade raises hyperkalemia, hypotension, and acute kidney injury risk without added cardiovascular benefit.',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'pharm-202-default',
        title: 'Qubee & Fidel Clinical Pharmacotherapy',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Practical drug selection, titration, monitoring, and safety checks.',
        whyChoose: 'Direct workflow alignment for clinical pharmacists and students.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Applied clinical pharmacotherapy textbook comparing drug classes, titration targets, and monitoring plans.',
      },
      {
        id: 'pharm-202-who-eml',
        title: 'WHO Model List of Essential Medicines & Formulary',
        authorOrOrg: 'World Health Organization',
        editionNote: 'Global Open-Access Standard',
        style: 'Open-Access Free Book',
        summary: 'International benchmark for essential, cost-effective, evidence-based medication selection.',
        whyChoose: 'Essential for hospital formularies and public health pharmacy.',
        externalUrl: 'https://www.who.int/groups/expert-committee-on-selection-and-use-of-essential-medicines/essential-medicines-lists',
        isOpenAccess: true,
        editionPromptStyle: 'WHO Essential Medicines rationale emphasizing first-line efficacy, safety, affordability, and global access.',
      },
      {
        id: 'pharm-202-fda',
        title: 'FDA Drug Safety Communications & Labels',
        authorOrOrg: 'U.S. FDA',
        editionNote: 'Official Safety Portal',
        style: 'Gold-Standard Reference',
        summary: 'Boxed warnings, novel drug approvals, recalls, and official prescribing label updates.',
        whyChoose: 'Authoritative source for post-marketing drug safety.',
        externalUrl: 'https://www.fda.gov/drugs/drug-safety-and-availability',
        isOpenAccess: true,
        editionPromptStyle: 'Regulatory safety-review lens highlighting boxed warnings, contraindications, and label updates.',
      },
    ],
  },
  {
    id: 'pharm-antimicrobials',
    code: 'PHARM-301',
    discipline: 'Pharmacy',
    title: 'Antimicrobial Pharmacology & Stewardship',
    stage: 'Core Clinical',
    credits: 5,
    overview:
      'Antibiotic, antiviral, antifungal, and antiparasitic classes, PK/PD optimization (fT>MIC, Cmax/MIC, AUC/MIC), resistance mechanisms, and stewardship auditing.',
    chapters: [
      {
        id: 'pharm-301-c1',
        number: 1,
        title: 'Antibiotic Classes & PK/PD Optimization',
        readMinutes: 8,
        objectives: [
          'Match bactericidal/bacteriostatic mechanisms to PK/PD targets.',
          'Recognize common resistance patterns (ESBL, MRSA, VRE, CRE).',
        ],
        sections: [
          {
            heading: 'Optimizing Exposure by PK/PD Index',
            body: 'Beta-lactams (penicillins, cephalosporins, carbapenems) are time-dependent killers: maximizing the fraction of time free drug exceeds the MIC (%fT > MIC) via extended infusions improves outcomes in critically ill patients. Aminoglycosides and daptomycin are concentration-dependent (optimize Cmax/MIC). Vancomycin and fluoroquinolones depend on total exposure relative to MIC (AUC/MIC — e.g., vancomycin target AUC24/MIC 400–600 for serious MRSA infections).',
            pearl: 'Remember MRSA gaps: standard cephalosporins (except ceftaroline) do NOT cover MRSA; use vancomycin, linezolid, or daptomycin (never daptomycin for pneumonia — inactivated by pulmonary surfactant!).',
          },
        ],
        reviewQuestions: [
          {
            question: 'Why must daptomycin never be used to treat bacterial pneumonia?',
            answer: 'It is inactivated by pulmonary surfactant in the alveoli.',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'pharm-301-default',
        title: 'Qubee & Fidel Antimicrobial Stewardship Guide',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Concise antimicrobial spectrum, PK/PD targets, and stewardship checklists.',
        whyChoose: 'High-yield hospital rounds reference.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Clear antimicrobial pharmacology manual focusing on spectrum gaps, PK/PD indices, and stewardship.',
      },
      {
        id: 'pharm-301-who-aware',
        title: 'WHO AWaRe Antibiotic Book',
        authorOrOrg: 'World Health Organization',
        editionNote: 'Free Global Reference',
        style: 'Open-Access Free Book',
        summary: 'Access, Watch, and Reserve classification guiding safe empiric antibiotic choice worldwide.',
        whyChoose: 'Direct global standard against antimicrobial resistance.',
        externalUrl: 'https://www.who.int/publications/i/item/9789240062382',
        isOpenAccess: true,
        editionPromptStyle: 'WHO AWaRe antibiotic guidance classifying first-choice Access agents, Watch precautions, and Reserve escalation.',
      },
    ],
  },
  {
    id: 'pharm-chem-comp',
    code: 'PHARM-105',
    discipline: 'Pharmacy',
    title: 'Pharmaceutical Chemistry & Sterile Compounding',
    stage: 'Pre-Clinical',
    credits: 4,
    overview:
      'Drug stability, pKa/ionization, formulation science (IR vs ER/EC), sterile aseptic compounding basics, and incompatibility prevention.',
    chapters: [
      {
        id: 'pharm-105-c1',
        number: 1,
        title: 'Ionization, Formulation Safety & IV Compatibilities',
        readMinutes: 7,
        objectives: [
          'Predict drug absorption using Henderson-Hasselbalch ionization.',
          'Identify formulations that must never be crushed or split.',
        ],
        sections: [
          {
            heading: 'Formulation Integrity ("Do Not Crush")',
            body: 'Extended-release (ER, XR, SR, XL), enteric-coated (EC), sublingual, and hazardous/cytotoxic tablets must never be crushed indiscriminately: destroying a modified-release matrix causes immediate "dose dumping" toxicity, while crushing enteric coatings exposes acid-labile drugs (e.g., omeprazole) to gastric degradation or irritates mucosa. Always consult IV Y-site compatibility charts before co-infusing drugs like ceftriaxone with calcium-containing solutions.',
          },
        ],
        reviewQuestions: [
          {
            question: 'What clinical danger occurs if an extended-release opioid or beta-blocker tablet is crushed?',
            answer: 'Immediate release of the full 12–24 hour dose ("dose dumping"), risking severe toxicity or overdose.',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'pharm-105-default',
        title: 'Qubee & Fidel Pharmaceutics & Compounding',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Essential compounding, formulation, and stability principles.',
        whyChoose: 'Practical dispensing safety rules ready offline.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Precise pharmaceutics and compounding textbook covering stability, formulations, and sterile technique.',
      },
      {
        id: 'pharm-105-ncbi',
        title: 'NCBI Pharmaceutics & Drug Delivery Texts',
        authorOrOrg: 'National Library of Medicine',
        editionNote: 'Free Open-Access',
        style: 'Open-Access Free Book',
        summary: 'Free reference texts covering dosage forms, compounding standards, and chemistry.',
        whyChoose: 'Peer-reviewed technical depth at zero cost.',
        externalUrl: 'https://www.ncbi.nlm.nih.gov/books/',
        isOpenAccess: true,
        editionPromptStyle: 'Technical formulation-science monograph style with clear physicochemical rationale.',
      },
    ],
  },
  {
    id: 'pharm-safety-tox',
    code: 'PHARM-401',
    discipline: 'Pharmacy',
    title: 'Clinical Toxicology, ADR & Medication Safety',
    stage: 'Advanced',
    credits: 4,
    overview:
      'High-alert medication safeguards, CYP450/QT/serotonin interactions, major toxidromes, antidote selection, and pharmacovigilance reporting.',
    chapters: [
      {
        id: 'pharm-401-c1',
        number: 1,
        title: 'Classic Toxidromes & Targeted Antidotes',
        readMinutes: 8,
        objectives: [
          'Differentiate opioid, anticholinergic, cholinergic, sympathomimetic, and serotonin toxidromes.',
          'Match key overdoses to first-line antidotes.',
        ],
        sections: [
          {
            heading: 'Rapid Toxidrome Recognition',
            body: 'Bedside clues separate emergencies fast: opioid (miosis, respiratory depression, coma → naloxone); cholinergic (SLUDGE/DUMBELS, bronchorrhea, miosis → atropine + pralidoxime for organophosphates); anticholinergic ("hot as a hare, blind as a bat, dry as a bone, red as a beet, mad as a hatter" → supportive care/benzodiazepines); acetaminophen/paracetamol overdose (Rumack-Matthew nomogram → N-acetylcysteine).',
            bullets: [
              'Benzodiazepines: flumazenil (avoid in chronic use/TCA co-ingestion due to seizure risk).',
              'Beta-blocker overdose: high-dose insulin euglycemia therapy / glucagon / vasopressors.',
              'Iron: deferoxamine. Cyanide: hydroxocobalamin. Digoxin: digoxin-specific Fab.',
            ],
          },
        ],
        reviewQuestions: [
          {
            question: 'Which antidote protects the liver in acute acetaminophen (paracetamol) overdose?',
            answer: 'N-acetylcysteine (NAC), most effective when started within 8 hours of ingestion.',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'pharm-401-default',
        title: 'Qubee & Fidel Toxicology & Medication Safety',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Concise toxidromes, antidotes, and high-alert error prevention.',
        whyChoose: 'Immediate emergency toxicology recall.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Clear toxicology and medication-safety handbook with toxidrome tables and antidote pearls.',
      },
      {
        id: 'pharm-401-statpearls',
        title: 'NCBI StatPearls Toxicology Collection',
        authorOrOrg: 'National Library of Medicine',
        editionNote: 'Free Open-Access',
        style: 'Gold-Standard Reference',
        summary: 'Comprehensive toxicology monographs covering exposures, labs, and antidote dosing.',
        whyChoose: 'Detailed, regularly updated reference for clinical review.',
        externalUrl: 'https://www.ncbi.nlm.nih.gov/books/',
        isOpenAccess: true,
        editionPromptStyle: 'Comprehensive clinical toxicology reference with pathophysiology, lab findings, and antidote monitoring.',
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // 3. MEDICAL LABORATORY SCIENCE (MLS / BSc) — 5 REQUIRED CORE COURSES
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: 'mls-hematology',
    code: 'MLS-201',
    discipline: 'Laboratory',
    title: 'Hematology, Blood Morphology & Coagulation',
    stage: 'Core Clinical',
    credits: 6,
    overview:
      'Complete blood count (CBC) analysis, red cell indices, peripheral smear morphology, anemias, leukemias, malaria microscopy, and hemostasis/coagulation testing.',
    chapters: [
      {
        id: 'mls-201-c1',
        number: 1,
        title: 'CBC Indices, Anemias & Peripheral Blood Film Interpretation',
        readMinutes: 9,
        objectives: [
          'Classify anemias by MCV (microcytic, normocytic, macrocytic) and reticulocyte count.',
          'Recognize classic RBC morphology findings and artifactual pseudothrombocytopenia.',
        ],
        sections: [
          {
            heading: 'Systematic Anemia Classification',
            body: 'Always inspect hemoglobin alongside MCV, RDW, reticulocyte index, and peripheral smear. Microcytic (MCV < 80 fL): iron deficiency (high RDW, pencil cells), thalassemia trait (normal/low RDW, target cells, high RBC count), anemia of chronic disease, sideroblastic. Normocytic (80–100 fL): acute blood loss, hemolysis (spherocytes, schistocytes, high LDH/indirect bilirubin, low haptoglobin), CKD, marrow failure. Macrocytic (> 100 fL): B12/folate deficiency (hypersegmented neutrophils!), liver disease, hypothyroidism, alcohol, MDS.',
            pearl: 'ALWAYS verify low automated platelet counts on a peripheral blood smear first to rule out EDTA-induced platelet clumping (pseudothrombocytopenia) before reporting critical values.',
          },
        ],
        reviewQuestions: [
          {
            question: 'Which peripheral smear finding strongly suggests megaloblastic anemia (B12 or folate deficiency)?',
            answer: 'Hypersegmented neutrophils (6 or more lobes) alongside macro-ovalocytes.',
          },
        ],
      },
      {
        id: 'mls-201-c2',
        number: 2,
        title: 'Hemostasis, PT/INR, aPTT & Mixing Studies',
        readMinutes: 8,
        objectives: [
          'Separate extrinsic (PT/INR), intrinsic (aPTT), and common pathways.',
          'Interpret 1:1 mixing studies (factor deficiency vs. inhibitor).',
        ],
        sections: [
          {
            heading: 'Coagulation Specimen Integrity & Interpretation',
            body: 'Light-blue sodium citrate tubes require an exact 9:1 blood-to-anticoagulant ratio; underfilling leaves excess citrate that chelates calcium and falsely prolongs PT/aPTT. Isolated prolonged PT indicates Factor VII deficiency, early warfarin, or mild liver disease; isolated prolonged aPTT indicates Factors VIII/IX/XI/XII deficiency, heparin, or lupus anticoagulant. A 1:1 mixing study that corrects indicates factor deficiency; failure to correct points toward an inhibitor (e.g., lupus anticoagulant, Factor VIII inhibitor).',
          },
        ],
        reviewQuestions: [
          {
            question: 'Why does an underfilled light-blue citrate tube produce falsely prolonged PT/aPTT?',
            answer: 'Excess unbound citrate binds added calcium during testing, artificially delaying fibrin clot formation.',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'mls-201-default',
        title: 'Qubee & Fidel Hematology & Coagulation Text',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Bench-ready CBC, blood smear, and hemostasis interpretation.',
        whyChoose: 'Written directly for laboratory scientists and diagnostic review.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Bench-oriented medical laboratory hematology textbook covering morphology, analyzer flags, and QC pitfalls.',
      },
      {
        id: 'mls-201-testing',
        title: 'Testing.com (Lab Tests Explained)',
        authorOrOrg: 'Lab Tests Online Archive',
        editionNote: 'Free Reference Portal',
        style: 'Open-Access Free Book',
        summary: 'Clear test-by-test explanations of CBC, smear, PT/INR, aPTT, and D-dimer.',
        whyChoose: 'Ideal for rapid test purpose and clinical meaning checks.',
        externalUrl: 'https://www.testing.com/',
        isOpenAccess: true,
        editionPromptStyle: 'Clear diagnostic-test monograph style detailing specimen requirements, interferences, and interpretation.',
      },
      {
        id: 'mls-201-clsi',
        title: 'CLSI Hematology & Phlebotomy Standards',
        authorOrOrg: 'CLSI',
        editionNote: 'Official Lab Standards',
        style: 'Gold-Standard Reference',
        summary: 'Global consensus standards for venipuncture order of draw and hematology QA.',
        whyChoose: 'Authoritative accreditation and SOP reference.',
        externalUrl: 'https://clsi.org/',
        editionPromptStyle: 'Formal CLSI SOP/guideline style highlighting pre-analytical controls, acceptance criteria, and error prevention.',
      },
    ],
  },
  {
    id: 'mls-chemistry',
    code: 'MLS-205',
    discipline: 'Laboratory',
    title: 'Clinical Chemistry, Electrolytes & Enzymology',
    stage: 'Core Clinical',
    credits: 6,
    overview:
      'Spectrophotometry, ion-selective electrodes, BMP/CMP panels, hepatic/cardiac enzymes, endocrine assays, lipids, and interference troubleshooting.',
    chapters: [
      {
        id: 'mls-205-c1',
        number: 1,
        title: 'Pre-Analytical Errors, Hemolysis & Critical Values',
        readMinutes: 8,
        objectives: [
          'Predict how hemolysis, lipemia, icterus, and delayed centrifugation distort analytes.',
          'Apply immediate critical-value callback verification procedures.',
        ],
        sections: [
          {
            heading: 'Common Interferences in Chemistry',
            body: 'Hemolysis releases intracellular potassium, AST, LDH, magnesium, and phosphate—never report a K+ from a visibly hemolyzed serum sample without flagging/recollecting! Delayed separation of serum/plasma from RBCs allows ongoing glycolysis, dropping glucose by ~5–7% per hour unless collected in sodium fluoride gray-top tubes. Lipemia causes pseudohyponatremia on indirect ISE analyzers (use direct ISE blood gas electrodes instead).',
          },
        ],
        reviewQuestions: [
          {
            question: 'Which electrolytes and enzymes increase markedly due to in-vitro specimen hemolysis?',
            answer: 'Potassium (K+), LDH, AST, magnesium, and phosphate.',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'mls-205-default',
        title: 'Qubee & Fidel Clinical Chemistry Manual',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Practical chemistry panels, HIL interference rules, and QC logic.',
        whyChoose: 'Ready offline with quick PDF download.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Analytical clinical chemistry text covering assay principles, interferences, reference ranges, and critical values.',
      },
      {
        id: 'mls-205-ncbi',
        title: 'NCBI Bookshelf Clinical Chemistry Reviews',
        authorOrOrg: 'National Library of Medicine',
        editionNote: 'Free Open-Access',
        style: 'Open-Access Free Book',
        summary: 'Free peer-reviewed chapters on renal, hepatic, cardiac, and endocrine laboratory testing.',
        whyChoose: 'Authoritative deep reference at zero cost.',
        externalUrl: 'https://www.ncbi.nlm.nih.gov/books/',
        isOpenAccess: true,
        editionPromptStyle: 'Comprehensive clinical biochemistry review with diagnostic algorithms and sensitivity/specificity notes.',
      },
    ],
  },
  {
    id: 'mls-micro',
    code: 'MLS-301',
    discipline: 'Laboratory',
    title: 'Diagnostic Microbiology & Susceptibility Testing (AST)',
    stage: 'Core Clinical',
    credits: 6,
    overview:
      'Gram stain microscopy, selective/differential culture media, biochemical identification, Kirby-Bauer/MIC AST, and BSL-2/3 biosafety.',
    chapters: [
      {
        id: 'mls-301-c1',
        number: 1,
        title: 'Gram Staining, Media Selection & CLSI/EUCAST AST',
        readMinutes: 9,
        objectives: [
          'Execute the 4-step Gram stain and troubleshoot over-/under-decolorization.',
          'Apply standardized disk diffusion and MIC interpretation rules.',
        ],
        sections: [
          {
            heading: 'Four-Step Gram Stain Discipline',
            body: 'Crystal violet (primary stain, 1 min) → Gram’s iodine (mordant, 1 min) → acetone/ethanol decolorizer (brief critical step!) → safranin counterstain (30–60 s). Gram-positive organisms retain crystal violet due to thick peptidoglycan; Gram-negative organisms lose it and stain pink/red. Pair microscopy with appropriate agar selection: Blood agar (hemolysis), MacConkey (Gram-negative & lactose fermentation), Chocolate agar (fastidious Haemophilus/Neisseria).',
            bullets: [
              'Always run ATCC control strains with new lots of disks, media, or reagents.',
              'Escalate positive sterile-site stains (CSF, blood culture, joint fluid) IMMEDIATELY to clinicians.',
            ],
          },
        ],
        reviewQuestions: [
          {
            question: 'Which agar differentiates lactose-fermenting Gram-negative rods from non-fermenters?',
            answer: 'MacConkey agar (lactose fermenters appear pink/red; non-fermenters colorless).',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'mls-301-default',
        title: 'Qubee & Fidel Diagnostic Microbiology Text',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Practical Gram stain, culture bench flowcharts, and AST standards.',
        whyChoose: 'Tailored directly to clinical microbiology benches.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Bench-level diagnostic microbiology textbook with identification flowcharts, media keys, and AST QC.',
      },
      {
        id: 'mls-301-clsi',
        title: 'CLSI M100 Performance Standards for AST',
        authorOrOrg: 'CLSI',
        editionNote: 'Annual Global Standard',
        style: 'Gold-Standard Reference',
        summary: 'Definitive breakpoints and quality control tables for antibacterial/antifungal testing.',
        whyChoose: 'Required global benchmark for reporting S/I/R accurately.',
        externalUrl: 'https://clsi.org/',
        isOpenAccess: false,
        editionPromptStyle: 'Formal CLSI breakpoint, QC range, and intrinsic resistance verification style.',
      },
    ],
  },
  {
    id: 'mls-bloodbank',
    code: 'MLS-304',
    discipline: 'Laboratory',
    title: 'Immunohematology (Blood Bank) & Serology',
    stage: 'Advanced',
    credits: 5,
    overview:
      'ABO/Rh typing, forward & reverse discrepancies, antibody screening/identification, crossmatch safety, and transfusion reaction investigations.',
    chapters: [
      {
        id: 'mls-304-c1',
        number: 1,
        title: 'ABO/Rh Compatibility & Acute Transfusion Reaction Workup',
        readMinutes: 8,
        objectives: [
          'Verify RBC vs. plasma compatibility rules without error.',
          'List immediate laboratory steps for suspected acute hemolytic transfusion reaction.',
        ],
        sections: [
          {
            heading: 'Golden Compatibility & Reaction Rules',
            body: 'For packed red blood cells (pRBCs), Group O is the universal donor and Group AB is the universal recipient; for plasma (FFP), the reverse applies (Group AB is universal plasma donor). Always reconcile forward (patient RBCs + anti-A/B) with reverse (patient serum + A1/B cells) typing before issuing units. On any suspected acute reaction: STOP the transfusion immediately, check clerical ID at bedside/bank, draw fresh EDTA/plain specimens, perform visual hemolysis check, repeat ABO/Rh typing, and run a Direct Antiglobulin Test (DAT/Coombs).',
          },
        ],
        reviewQuestions: [
          {
            question: 'Which blood group is the universal donor for Fresh Frozen Plasma (FFP)?',
            answer: 'Group AB (contains neither anti-A nor anti-B antibodies).',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'mls-304-default',
        title: 'Qubee & Fidel Blood Bank & Serology Manual',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Zero-error blood banking, typing discrepancy resolution, and DAT/IAT guides.',
        whyChoose: 'Safety-focused reference for clinical rotations.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Safety-critical immunohematology textbook covering ABO/Rh discrepancies, antibody panels, and transfusion reactions.',
      },
      {
        id: 'mls-304-ncbi',
        title: 'NCBI Blood Groups & Red Cell Antigens (Free Book)',
        authorOrOrg: 'National Library of Medicine',
        editionNote: 'Complete Free Textbook',
        style: 'Open-Access Free Book',
        summary: 'Dedicated open-access reference text explaining every major human blood group system.',
        whyChoose: 'Classic, free, deep immunohematology text.',
        externalUrl: 'https://www.ncbi.nlm.nih.gov/books/NBK2261/',
        isOpenAccess: true,
        editionPromptStyle: 'Thorough reference style detailing blood group genetics, antigen biochemistry, and hemolytic disease.',
      },
    ],
  },
  {
    id: 'mls-qa-molecular',
    code: 'MLS-401',
    discipline: 'Laboratory',
    title: 'Molecular Diagnostics & Laboratory Quality Assurance',
    stage: 'Advanced',
    credits: 4,
    overview:
      'PCR/RT-qPCR Ct interpretation, ELISA/immunoassays, Levey-Jennings charts, Westgard multirules, ISO 15189 basics, and laboratory biosafety.',
    chapters: [
      {
        id: 'mls-401-c1',
        number: 1,
        title: 'Westgard Quality Control Rules & PCR Diagnostics',
        readMinutes: 8,
        objectives: [
          'Distinguish random vs. systematic QC errors using Westgard rules.',
          'Explain PCR cycle threshold (Ct) and contamination prevention.',
        ],
        sections: [
          {
            heading: 'Levey-Jennings & Westgard Rejection Rules',
            body: 'Plot daily internal QC values against mean ± 1SD, ± 2SD, ± 3SD. Warning rule 1-2s triggers careful review; rejection rules halt patient reporting immediately until root cause is resolved: 1-3s (single control > ±3SD — random/large shift), 2-2s (two consecutive > +2SD or < −2SD — systematic error), R-4s (range between controls > 4SD — random error), and 10x (ten consecutive on one side of mean — systematic shift).',
            pearl: 'In PCR labs, enforce strict unidirectional workflow (Reagent Prep → Sample Extraction → Amplification) with physical separation and negative/positive controls to prevent amplicon carryover.',
          },
        ],
        reviewQuestions: [
          {
            question: 'Which Westgard rule detects a systematic shift when 2 consecutive QC results exceed +2SD?',
            answer: 'The 2-2s rule (systematic error — reject run and troubleshoot calibration/reagent).',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'mls-401-default',
        title: 'Qubee & Fidel Molecular & Lab QA Guide',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Concise Westgard rules, PCR troubleshooting, and ISO quality systems.',
        whyChoose: 'Clear, immediately usable QA manual.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Clear quality-assurance and molecular-diagnostics guide with Westgard examples and CAPA workflows.',
      },
      {
        id: 'mls-401-who-lqms',
        title: 'WHO Laboratory Quality Management System Handbook',
        authorOrOrg: 'World Health Organization',
        editionNote: 'Free Global PDF Handbook',
        style: 'Open-Access Free Book',
        summary: 'WHO flagship handbook covering all 12 quality system essentials for clinical laboratories.',
        whyChoose: 'Gold-standard free textbook for laboratory managers and MLS students.',
        externalUrl: 'https://www.who.int/publications/i/item/9789241548274',
        isOpenAccess: true,
        editionPromptStyle: 'WHO LQMS systematic framework linking equipment, QC, personnel, documentation, and biosafety.',
      },
    ],
  },
];
