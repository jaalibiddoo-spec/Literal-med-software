export type MedicalDiscipline =
  | 'Medicine'
  | 'Pharmacy'
  | 'Laboratory'
  | 'Midwifery'
  | 'Radiology';

export interface MedicalCourseTrack {
  id: string;
  name: string;
  discipline: MedicalDiscipline;
  level: 'Core' | 'Clinical' | 'Advanced';
  tagline: string;
  focusAreas: string[];
  modules: string[];
  protocolTitle: string;
  protocolSummary: string;
  pitfalls: string[];
  competencies: string[];
}

export interface MedicalReadingItem {
  id: string;
  title: string;
  source: string;
  url: string;
  category:
    | 'Medicine'
    | 'Pharmacy'
    | 'Laboratory'
    | 'Midwifery'
    | 'Radiology'
    | 'Guidelines'
    | 'Public Health';
  format: 'Guideline' | 'Official Portal' | 'Reference' | 'Atlas / Course' | 'Journal';
  summary: string;
  cadence: string;
}

export interface MedicalBuiltInGuide {
  id: string;
  title: string;
  discipline: string;
  readTime: string;
  summary: string;
  sections: Array<{
    heading: string;
    body: string;
    bullets?: string[];
    highlight?: string;
  }>;
}

export interface MedicalBreakthrough {
  id: string;
  year: string;
  title: string;
  discipline: MedicalDiscipline | 'Biomedical Science';
  impact: string;
  sourceUrl: string;
  sourceLabel: string;
}

export interface LabReferenceRange {
  id: string;
  panel:
    | 'CBC / Hematology'
    | 'Metabolic / BMP'
    | 'Liver / LFT'
    | 'Lipids'
    | 'Coagulation'
    | 'Endocrine / Cardiac'
    | 'Maternal / ABG';
  analyte: string;
  adultRange: string;
  units: string;
  note: string;
}

export interface MedicalFlashcardSeed {
  id: string;
  discipline: MedicalDiscipline;
  front: string;
  back: string;
}

export const MEDICAL_COURSE_TRACKS: MedicalCourseTrack[] = [
  {
    id: 'medicine-core',
    name: 'General Medicine (MD / MBBS)',
    discipline: 'Medicine',
    level: 'Core',
    tagline:
      'Foundations of clinical reasoning, internal medicine, acute care, and evidence-based patient management.',
    focusAreas: ['Clinical History & Exam', 'Internal Medicine', 'Emergency & Triage', 'Infectious Disease'],
    modules: [
      'Gross anatomy, histology & embryology linked to bedside pathology',
      'Human physiology: cardiovascular, respiratory, renal, GI, endocrine & neuro',
      'History taking, focused physical exam & SOAP/SBAR structured documentation',
      'Cardiology: ECG interpretation, acute coronary syndrome, heart failure & HTN',
      'Pulmonology & critical care: asthma/COPD, pneumonia, sepsis & ABG analysis',
      'Nephrology & electrolytes: AKI vs CKD, hyponatremia, hyperkalemia & acid-base',
      'Infectious diseases: antimicrobial stewardship, TB, HIV, malaria & tropical fever',
      'Endocrinology & neurology: diabetes/DKA, thyroid disorders, stroke & meningitis',
    ],
    protocolTitle: 'ABCDE Primary Survey (Acute Deterioration)',
    protocolSummary: `A — Airway: Check patency, stridor, gag/c-spine if trauma; suction & jaw thrust if needed.
B — Breathing: Respiratory rate, SpO2, work of breathing, breath sounds; apply titrated O2.
C — Circulation: HR, BP, capillary refill, skin temp, JVP; IV access, lactate, fluid resuscitation.
D — Disability: AVPU / GCS, pupils, capillary blood glucose ("don't ever forget glucose").
E — Exposure: Full skin/temp inspection for rashes, bleeding, edema; prevent hypothermia.`,
    pitfalls: [
      'Treating a single lab abnormality without re-evaluating the patient’s hemodynamic status.',
      'Missing hypoglycemia or sepsis in older adults presenting only with acute confusion.',
      'Premature diagnostic closure before reviewing vital sign trends and differential diagnoses.',
    ],
    competencies: [
      'Complete focused history & systematic head-to-toe physical examination',
      'Interpret 12-lead ECG rhythm, rate, axis, ischemia, and ST changes',
      'Write concise problem-based assessment, plan, and handoff (SBAR)',
    ],
  },
  {
    id: 'pharmacy-core',
    name: 'Pharmacy & Clinical Pharmacology',
    discipline: 'Pharmacy',
    level: 'Core',
    tagline:
      'Drug mechanisms, safe dosing, pharmacokinetics, interactions, compounding, and medication therapy management.',
    focusAreas: ['Pharmacokinetics / PD', 'Drug Safety & Interactions', 'Antimicrobial Stewardship', 'Patient Counseling'],
    modules: [
      'Pharmacokinetics (ADME): absorption, Vd, hepatic clearance, renal excretion & half-life',
      'Pharmacodynamics: receptor agonists/antagonists, therapeutic index & dose-response',
      'Autonomic, cardiovascular & renal pharmacology (beta-blockers, ACEi/ARBs, diuretics)',
      'Antimicrobial classes, spectrum, PK/PD targets (MIC, AUC/MIC) & resistance mechanisms',
      'CNS, pain & psychiatric therapeutics (opioids, SSRIs, antiepileptics, antipsychotics)',
      'Endocrine, hematology & oncology drugs (insulins, DOACs, warfarin, steroids)',
      'Medication safety: renal/hepatic dose adjustments, high-alert meds & ADR reporting',
      'Pharmaceutical compounding, sterile prep standards & effective patient counseling',
    ],
    protocolTitle: 'Five Rights + Safe Prescribing Verification',
    protocolSummary: `1. Verify Identity & Allergies: Confirm drug/excipient allergies, pregnancy/lactation, weight & renal function (CrCl/eGFR).
2. Right Drug & Indication: Match active ingredient, formulation (IR vs ER), and clinical indication.
3. Right Dose & Frequency: Check mg/kg or renal cap; watch narrow therapeutic index drugs (vancomycin, digoxin, warfarin, lithium).
4. Interaction & Duplication Screen: Review CYP450 inhibitors/inducers, QT prolongation, nephrotoxins & duplicate classes.
5. Clear Counseling: Explain purpose, timing with food, expected effects, adherence & red-flag adverse reactions.`,
    pitfalls: [
      'Confusing extended-release (ER/XR/SR) tablets with immediate-release or crushing enteric-coated formulations.',
      'Skipping renal function adjustment for renally cleared antibiotics, enoxaparin, or metformin.',
      'Missing additive QT prolongation, serotonin syndrome, or hyperkalemia (ACEi + spironolactone + NSAID).',
    ],
    competencies: [
      'Perform complete medication reconciliation and flag clinically significant drug interactions',
      'Calculate accurate weight-based, renal-adjusted, and IV infusion concentrations',
      'Deliver teach-back counseling for inhalers, anticoagulants, and insulin devices',
    ],
  },
  {
    id: 'laboratory-core',
    name: 'Medical Laboratory Science (MLS)',
    discipline: 'Laboratory',
    level: 'Clinical',
    tagline:
      'Diagnostic accuracy across hematology, clinical chemistry, microbiology, blood bank, and quality assurance.',
    focusAreas: ['Hematology & Coag', 'Clinical Chemistry', 'Microbiology & AST', 'Immunohematology & QA'],
    modules: [
      'Pre-analytical quality: phlebotomy order of draw, labeling, hemolysis & transport timing',
      'Hematology: CBC interpretation, RBC morphology, leukemias, malaria/blood smears & ESR',
      'Hemostasis & coagulation: PT/INR, aPTT, fibrinogen, D-dimer & mixing studies',
      'Clinical chemistry: electrolytes, renal/hepatic panels, lipids, cardiac troponin & enzymes',
      'Medical microbiology: Gram stain, culture media, biochemical ID & disk diffusion/MIC AST',
      'Immunohematology / Blood Bank: ABO/Rh grouping, antibody screen & crossmatch safety',
      'Immunology, serology & molecular diagnostics (ELISA, PCR, Ct values, viral load)',
      'Quality control & biosafety: Levey-Jennings charts, Westgard rules, PPE & waste disposal',
    ],
    protocolTitle: 'Standard Phlebotomy Order of Draw (CLSI)',
    protocolSummary: `1. Blood Culture Bottles (sterile yellow/SPS or aerobic then anaerobic)
2. Light Blue Top — Sodium Citrate (Coagulation: PT/INR, aPTT; fill completely to line!)
3. Red / Gold / Tiger Top — Plain / SST (Serum chemistry, serology, hormones)
4. Green Top — Heparin (STAT plasma chemistry, ammonia on ice)
5. Lavender / Purple Top — EDTA (CBC, HbA1c, blood film, ESR, PCR)
6. Gray Top — Sodium Fluoride / Potassium Oxalate (Glucose, lactate)
Tip: Gently invert additive tubes immediately — never shake aggressively (prevents hemolysis).`,
    pitfalls: [
      'Underfilling citrate (blue-top) coagulation tubes falsely prolongs PT/INR and aPTT.',
      'Drawing potassium-rich EDTA before serum chemistry causes marked pseudohyperkalemia and hypocalcemia.',
      'Releasing results when internal QC violates Westgard rejection rules (e.g., 1-3s or 2-2s).',
    ],
    competencies: [
      'Perform aseptic venipuncture, specimen integrity verification, and critical-value callbacks',
      'Execute Gram stain microscopy, blood film differentials, and internal QC troubleshooting',
      'Verify ABO/Rh compatibility and apply biosafety level 2/3 containment practices',
    ],
  },
  {
    id: 'midwifery-core',
    name: 'Midwifery & Maternal-Newborn Health',
    discipline: 'Midwifery',
    level: 'Clinical',
    tagline:
      'Safe, respectful antenatal, intrapartum, postpartum, and essential newborn care grounded in WHO guidance.',
    focusAreas: ['Antenatal Care', 'Intrapartum & Partograph', 'Obstetric Emergencies', 'Essential Newborn Care'],
    modules: [
      'Reproductive anatomy, maternal physiology & preconception/family planning counseling',
      'Antenatal care (WHO 8-contact model): dating, screening, anemia, syphilis/HIV & nutrition',
      'Hypertensive disorders of pregnancy: chronic HTN, preeclampsia, severe features & eclampsia',
      'Normal labor & birth: mechanisms of labor, respectful maternity care & WHO Labour Care Guide',
      'Obstetric emergencies: postpartum hemorrhage (PPH), shoulder dystocia, cord prolapse & sepsis',
      'Gestational diabetes, antepartum hemorrhage (placenta previa/abruption) & preterm labor',
      'Essential newborn care: immediate drying/warmth, skin-to-skin, delayed cord clamping & Apgar',
      'Postpartum care, breastfeeding support, contraception & maternal mental health screening',
    ],
    protocolTitle: 'PPH Emergency Bundle ("4 Ts" Framework)',
    protocolSummary: `Immediate trigger: Estimated blood loss >=500 mL (vaginal) / >=1000 mL (cesarean) or hemodynamic instability.
Call for help -> 2 large-bore IVs, type & crossmatch, crystalloids, empty bladder, fundal massage.
First-line uterotonic: Oxytocin (per WHO/facility protocol) + Tranexamic acid (TXA) within 3 hours if bleeding persists.
Assess & treat the 4 Ts:
• Tone (70%): Uterine atony -> massage, uterotonics, balloon tamponade.
• Trauma (20%): Cervical/vaginal/perineal lacerations, uterine rupture -> inspect & repair.
• Tissue (10%): Retained placenta/membranes -> controlled extraction / evacuation.
• Thrombin (<1%): Coagulopathy/DIC -> replace blood products & fibrinogen.`,
    pitfalls: [
      'Underestimating visual blood loss—use calibrated drapes or weigh soaked pads early.',
      'Delaying magnesium sulfate or antihypertensive therapy in severe preeclampsia/eclampsia.',
      'Separating healthy newborns from skin-to-skin contact, increasing hypothermia and hypoglycemia risk.',
    ],
    competencies: [
      'Accurately plot and interpret the WHO Labour Care Guide / partograph',
      'Score newborn Apgar at 1 and 5 minutes and perform initial resuscitation steps (HBB)',
      'Recognize danger signs in pregnancy, labor, and postpartum for timely escalation',
    ],
  },
  {
    id: 'radiology-core',
    name: 'Radiology & Diagnostic Imaging',
    discipline: 'Radiology',
    level: 'Advanced',
    tagline:
      'Imaging physics, radiation protection, systematic X-ray/CT/MRI/ultrasound interpretation, and contrast safety.',
    focusAreas: ['Physics & ALARA Safety', 'Chest & MSK X-ray', 'CT, MRI & Ultrasound', 'Contrast & Acute Findings'],
    modules: [
      'Radiation physics, X-ray production, attenuation, Hounsfield Units (HU) & MRI T1/T2 basics',
      'Radiation protection (ALARA): time, distance, shielding, pregnancy screening & dose limits',
      'Systematic chest radiograph (CXR): airway, bones, cardiac, diaphragm, effusion, fields & tubes',
      'Musculoskeletal & trauma imaging: fracture terminology, alignment & cervical spine checks',
      'Neuroimaging emergencies: non-contrast head CT for hemorrhage, mass effect & acute ischemia',
      'Abdominal & pelvic imaging: bowel obstruction, pneumoperitoneum, appendicitis & renal stones',
      'Ultrasound fundamentals: probe selection, knobology, FAST exam & obstetric biometry basics',
      'Contrast media safety: iodinated allergy/anaphylaxis readiness, renal risk & gadolinium screening',
    ],
    protocolTitle: 'Systematic Chest X-Ray Check ("RIPE + ABCDEF")',
    protocolSummary: `Technical quality (RIPE):
• Rotation: Clavicular heads equidistant from spinous processes.
• Inspiration: 8–10 posterior ribs (5–7 anterior) visible above diaphragm.
• Penetration: Lower thoracic vertebrae faintly visible behind heart.
• Exposure / Projection: Confirm PA vs AP (heart magnified on AP) & side marker.
Diagnostic sweep (ABCDEF):
• Airway (trachea midline), Breathing (lung fields/pleura/pneumothorax),
• Cardiac silhouette (<50% CTR on PA) & mediastinum,
• Diaphragm (free air under hemidiaphragm?), Effusion (costophrenic blunting),
• Foreign bodies / lines / tubes (ETT, NG, central line) & Skeleton / soft tissues.`,
    pitfalls: [
      'Calling cardiomegaly on a portable AP supine film without noting projection magnification.',
      'Checking only the obvious fracture and missing a second occult injury ("satisfaction of search").',
      'Sending a patient for MRI without verifying metallic implants, pacemakers, or orbital fragments.',
    ],
    competencies: [
      'Apply ALARA and pregnancy safety verification prior to every ionizing exam',
      'Identify critical life-threatening findings (tension pneumothorax, free air, intracranial bleed)',
      'Verify line/tube positions (ETT tip, NG below diaphragm) and structured reporting language',
    ],
  },
];

export const MEDICAL_READING_LIBRARY: MedicalReadingItem[] = [
  {
    id: 'who-guidelines',
    title: 'WHO Guidelines & Clinical Publications',
    source: 'World Health Organization',
    url: 'https://www.who.int/publications/guidelines',
    category: 'Guidelines',
    format: 'Guideline',
    summary: 'Global evidence-based clinical, maternal, newborn, infectious disease, and essential medicines guidance.',
    cadence: 'Continuously updated',
  },
  {
    id: 'who-eml',
    title: 'WHO Model Lists of Essential Medicines',
    source: 'World Health Organization',
    url: 'https://www.who.int/groups/expert-committee-on-selection-and-use-of-essential-medicines/essential-medicines-lists',
    category: 'Pharmacy',
    format: 'Guideline',
    summary: 'Authoritative global standard for prioritizing safe, effective, and cost-efficient medications.',
    cadence: 'Biennial update',
  },
  {
    id: 'pubmed-home',
    title: 'PubMed Biomedical Literature Database',
    source: 'NCBI / NLM',
    url: 'https://pubmed.ncbi.nlm.nih.gov/',
    category: 'Medicine',
    format: 'Official Portal',
    summary: 'Over 37 million citations for peer-reviewed biomedical research, systematic reviews, and clinical trials.',
    cadence: 'Daily indexing',
  },
  {
    id: 'ncbi-bookshelf',
    title: 'NCBI Bookshelf (StatPearls & Free Textbooks)',
    source: 'National Library of Medicine',
    url: 'https://www.ncbi.nlm.nih.gov/books/',
    category: 'Medicine',
    format: 'Reference',
    summary: 'Free full-text clinical reviews, pharmacology summaries, lab medicine references, and medical texts.',
    cadence: 'Ongoing updates',
  },
  {
    id: 'cdc-mmwr',
    title: 'CDC MMWR (Morbidity and Mortality Weekly Report)',
    source: 'U.S. CDC',
    url: 'https://www.cdc.gov/mmwr/index.html',
    category: 'Public Health',
    format: 'Journal',
    summary: 'Rapid public health alerts, vaccine recommendations, outbreak analyses, and practice updates.',
    cadence: 'Weekly release',
  },
  {
    id: 'nice-guidelines',
    title: 'NICE Evidence-Based Clinical Guidance',
    source: 'National Institute for Health and Care Excellence',
    url: 'https://www.nice.org.uk/guidance',
    category: 'Guidelines',
    format: 'Guideline',
    summary: 'Clear, structured diagnostic and treatment pathways spanning internal medicine, pharmacy, and obstetrics.',
    cadence: 'Ongoing updates',
  },
  {
    id: 'cochrane-library',
    title: 'Cochrane Library (Systematic Reviews)',
    source: 'Cochrane Collaboration',
    url: 'https://www.cochranelibrary.com/',
    category: 'Guidelines',
    format: 'Journal',
    summary: 'Gold-standard meta-analyses evaluating benefits and harms of healthcare interventions.',
    cadence: 'Monthly updates',
  },
  {
    id: 'nejm-latest',
    title: 'New England Journal of Medicine (NEJM)',
    source: 'NEJM Group',
    url: 'https://www.nejm.org/',
    category: 'Medicine',
    format: 'Journal',
    summary: 'Landmark randomized clinical trials, diagnostic case records, and major medical breakthroughs.',
    cadence: 'Weekly issue',
  },
  {
    id: 'lancet-home',
    title: 'The Lancet (Global Medicine & Clinical Trials)',
    source: 'The Lancet',
    url: 'https://www.thelancet.com/',
    category: 'Public Health',
    format: 'Journal',
    summary: 'Global health commissions, infectious disease breakthroughs, and high-impact clinical studies.',
    cadence: 'Weekly issue',
  },
  {
    id: 'fda-drugs',
    title: 'FDA Drug Safety Communications & Approvals',
    source: 'U.S. FDA',
    url: 'https://www.fda.gov/drugs/drug-safety-and-availability',
    category: 'Pharmacy',
    format: 'Official Portal',
    summary: 'Official labeling updates, safety warnings, recalls, and novel medication approvals.',
    cadence: 'Ongoing updates',
  },
  {
    id: 'medlineplus-drugs',
    title: 'MedlinePlus Drug & Supplement Reference',
    source: 'NLM / NIH',
    url: 'https://medlineplus.gov/druginformation.html',
    category: 'Pharmacy',
    format: 'Reference',
    summary: 'Clear, patient-friendly medication monographs covering usage, precautions, and side effects.',
    cadence: 'Regularly reviewed',
  },
  {
    id: 'clsi-standards',
    title: 'CLSI Clinical Laboratory Standards',
    source: 'Clinical & Laboratory Standards Institute',
    url: 'https://clsi.org/',
    category: 'Laboratory',
    format: 'Guideline',
    summary: 'International standards for phlebotomy, antimicrobial susceptibility testing (AST), and lab QC.',
    cadence: 'Annual updates',
  },
  {
    id: 'testing-com',
    title: 'Testing.com (Lab Tests Explained)',
    source: 'Lab Tests Online Archive',
    url: 'https://www.testing.com/',
    category: 'Laboratory',
    format: 'Reference',
    summary: 'Concise reference on blood, urine, molecular, and microbiology tests with interpretation notes.',
    cadence: 'Regularly reviewed',
  },
  {
    id: 'who-lcg',
    title: 'WHO Labour Care Guide & Intrapartum Care',
    source: 'World Health Organization',
    url: 'https://www.who.int/publications/i/item/9789240017566',
    category: 'Midwifery',
    format: 'Guideline',
    summary: 'Next-generation WHO tool replacing the traditional partograph for safe, respectful birth monitoring.',
    cadence: 'Global standard',
  },
  {
    id: 'who-pph',
    title: 'WHO Maternal & Newborn Health Publications',
    source: 'World Health Organization',
    url: 'https://www.who.int/health-topics/maternal-health',
    category: 'Midwifery',
    format: 'Official Portal',
    summary: 'Evidence updates on antenatal care, PPH bundles, preeclampsia management, and newborn survival.',
    cadence: 'Ongoing updates',
  },
  {
    id: 'figo-guidelines',
    title: 'FIGO Obstetrics & Midwifery Guidelines',
    source: 'International Federation of Gynecology & Obstetrics',
    url: 'https://www.figo.org/resources',
    category: 'Midwifery',
    format: 'Guideline',
    summary: 'Practical clinical recommendations on PPH, gestational diabetes, hypertension, and safe delivery.',
    cadence: 'Ongoing updates',
  },
  {
    id: 'radiopaedia',
    title: 'Radiopaedia.org (Radiology Reference & Cases)',
    source: 'Radiopaedia',
    url: 'https://radiopaedia.org/',
    category: 'Radiology',
    format: 'Atlas / Course',
    summary: 'Collaborative radiology encyclopedia with X-ray, CT, MRI, and ultrasound teaching cases.',
    cadence: 'Continuously updated',
  },
  {
    id: 'acr-criteria',
    title: 'ACR Appropriateness Criteria (Imaging Selection)',
    source: 'American College of Radiology',
    url: 'https://www.acr.org/Clinical-Resources/ACR-Appropriateness-Criteria',
    category: 'Radiology',
    format: 'Guideline',
    summary: 'Evidence-based guidance for choosing the safest and most effective imaging study per clinical scenario.',
    cadence: 'Annual updates',
  },
];

export const MEDICAL_BUILTIN_GUIDES: MedicalBuiltInGuide[] = [
  {
    id: 'abg-stepwise',
    title: 'Stepwise ABG & Acid-Base Interpretation',
    discipline: 'Medicine / Lab',
    readTime: '4 min',
    summary: 'Rapid 5-step bedside method to classify respiratory, metabolic, and mixed acid-base disorders.',
    sections: [
      {
        heading: '1. Normal Arterial Values',
        body: 'Start by checking pH, PaCO2, and HCO3- together.',
        bullets: [
          'pH: 7.35 – 7.45 (acidemia < 7.35, alkalemia > 7.45)',
          'PaCO2: 35 – 45 mmHg (respiratory component)',
          'HCO3-: 22 – 26 mEq/L (metabolic component)',
          'PaO2: 80 – 100 mmHg on room air (FiO2 0.21)',
        ],
      },
      {
        heading: '2. Primary Disorder & Anion Gap',
        body: 'Match the direction of pH with PaCO2 or HCO3-. Always calculate the Anion Gap in metabolic acidosis.',
        highlight: 'Anion Gap = Na+ - (Cl- + HCO3-)   |   Normal: 8 – 12 mEq/L',
        bullets: [
          'High AG Metabolic Acidosis (MUDPILES / GOLDMARK): DKA, lactic acidosis, renal failure, toxins',
          'Normal AG Metabolic Acidosis: diarrhea, renal tubular acidosis (RTA), saline excess',
        ],
      },
    ],
  },
  {
    id: 'sepsis-bundle',
    title: 'Sepsis Recognition & First-Hour Bundle',
    discipline: 'Medicine / Pharmacy / Lab',
    readTime: '4 min',
    summary: 'Early identification of life-threatening organ dysfunction and time-critical diagnostics.',
    sections: [
      {
        heading: 'Key Bedside Red Flags',
        body: 'Screen any patient with suspected infection and acute deterioration.',
        bullets: [
          'Altered mental status, hypotension (MAP < 65 mmHg), or tachycardia',
          'Tachypnea (RR >= 22/min), low SpO2, oliguria, or mottled extremities',
          'Elevated serum lactate (> 2 mmol/L signals tissue hypoperfusion)',
        ],
      },
      {
        heading: 'First-Hour Priorities (Surviving Sepsis Principles)',
        body: 'Execute diagnostics and therapy in parallel without delaying antibiotics for non-essential tests.',
        bullets: [
          'Measure blood lactate (repeat if initially > 2 mmol/L)',
          'Draw 2 sets of blood cultures before antibiotics (if no significant delay)',
          'Administer IV broad-spectrum empiric antimicrobials matched to likely source & local antibiogram',
          'Begin crystalloid resuscitation for hypotension/lactate >= 4 mmol/L and reassess response',
        ],
      },
    ],
  },
  {
    id: 'renal-dosing-guide',
    title: 'Renal Adjustment & High-Alert Drug Safety',
    discipline: 'Pharmacy',
    readTime: '4 min',
    summary: 'Essential medication checks to prevent toxicity in acute kidney injury and CKD.',
    sections: [
      {
        heading: 'Common Drugs Requiring Renal Attention',
        body: 'Verify Cockcroft-Gault CrCl (or eGFR per drug label) before initiating or renewing.',
        bullets: [
          'Antimicrobials: vancomycin, aminoglycosides, piperacillin-tazobactam, meropenem, nitrofurantoin',
          'Anticoagulants: enoxaparin (LMWH), dabigatran, apixaban, rivaroxaban',
          'Diabetes & Pain: metformin (avoid/reduce at low eGFR), NSAIDs, gabapentin, morphine metabolites',
        ],
      },
      {
        heading: 'Acute "Sick Day" Medication Pause',
        body: 'Educate patients with dehydration, vomiting, or severe diarrhea to consult clinicians about temporarily holding:',
        highlight: 'S — Sulfonylureas/SGLT2i | A — ACEi/ARBs | D — Diuretics | M — Metformin | N — NSAIDs',
      },
    ],
  },
  {
    id: 'preeclampsia-guide',
    title: 'Hypertension in Pregnancy & Eclampsia Safety',
    discipline: 'Midwifery',
    readTime: '3 min',
    summary: 'Quick differentiation of gestational hypertension vs preeclampsia with severe features.',
    sections: [
      {
        heading: 'Diagnostic Thresholds (>= 20 Weeks)',
        body: 'Confirm elevated BP (>= 140/90 mmHg) on two occasions at least 4 hours apart (or urgent >= 160/110 mmHg).',
        bullets: [
          'Severe BP: >= 160 mmHg systolic or >= 110 mmHg diastolic',
          'Severe features: severe headache, visual changes, RUQ/epigastric pain, pulmonary edema, platelets < 100k, elevated creatinine or AST/ALT',
          'Eclampsia: new-onset tonic-clonic seizures in a patient with preeclampsia',
        ],
      },
      {
        heading: 'Core Safety Actions',
        body: 'Always follow local/WHO protocols for antihypertensives, magnesium sulfate seizure prophylaxis, close urine output, deep tendon reflexes, and fetal surveillance.',
      },
    ],
  },
  {
    id: 'radiology-safety-guide',
    title: 'ALARA Radiation Protection & Contrast Safety',
    discipline: 'Radiology',
    readTime: '3 min',
    summary: 'Essential dose-reduction habits, MRI zones, and iodinated contrast readiness.',
    sections: [
      {
        heading: 'Three Pillars of Radiation Protection',
        body: 'Apply ALARA (As Low As Reasonably Achievable) for every ionizing exam (X-ray, CT, fluoroscopy).',
        bullets: [
          'Time: minimize fluoroscopy exposure duration',
          'Distance: intensity follows inverse-square law (1/d²)',
          'Shielding: structural barriers and appropriate collimation',
        ],
      },
      {
        heading: 'Before Any Contrast or MRI Exam',
        body: 'Verify clinical justification and safety checklist prior to patient entry.',
        bullets: [
          'Confirm pregnancy status when imaging abdomen/pelvis with ionizing radiation',
          'Screen prior contrast reactions, asthma, renal function, and IV patency',
          'MRI metallic safety check: pacemakers, cochlear implants, aneurysm clips, intraocular metal',
        ],
      },
    ],
  },
];

export const MEDICAL_BREAKTHROUGHS: MedicalBreakthrough[] = [
  {
    id: 'bt-crispr-therapy',
    year: '2023–2024',
    title: 'First CRISPR Gene-Editing Therapies Approved for Sickle Cell Disease',
    discipline: 'Biomedical Science',
    impact:
      'Regulators approved exagamglogene autotemcel (Casgevy), marking the first licensed CRISPR-based gene therapy for severe sickle cell disease and beta-thalassemia.',
    sourceUrl: 'https://www.fda.gov/vaccines-blood-biologics/casgevy',
    sourceLabel: 'FDA Official Summary',
  },
  {
    id: 'bt-mrna-nobel',
    year: '2023',
    title: 'Nucleoside-Modified mRNA Platform (Nobel Prize in Medicine)',
    discipline: 'Pharmacy',
    impact:
      'Katalin Karikó and Drew Weissman unlocked mRNA base modifications, enabling rapid, scalable vaccine development and new therapeutic platforms.',
    sourceUrl: 'https://www.nobelprize.org/prizes/medicine/2023/summary/',
    sourceLabel: 'NobelPrize.org',
  },
  {
    id: 'bt-glp1-cardiometabolic',
    year: '2023–2025',
    title: 'GLP-1 Receptor Agonists Expand to Cardiovascular & Renal Outcomes',
    discipline: 'Medicine',
    impact:
      'Large randomized trials demonstrated major reductions in cardiovascular events, heart failure symptoms, and chronic kidney disease progression beyond glycemic control.',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/37952131/',
    sourceLabel: 'PubMed (SELECT Trial)',
  },
  {
    id: 'bt-alphafold',
    year: '2020–2024',
    title: 'AI Protein Structure Prediction (AlphaFold — Nobel Prize in Chemistry)',
    discipline: 'Biomedical Science',
    impact:
      'Accurate 3D protein folding transformed structural biology, antibiotic discovery, enzyme engineering, and diagnostic target modeling.',
    sourceUrl: 'https://www.nobelprize.org/prizes/chemistry/2024/summary/',
    sourceLabel: 'NobelPrize.org',
  },
  {
    id: 'bt-r21-malaria',
    year: '2023',
    title: 'WHO Recommendation of Second Malaria Vaccine (R21/Matrix-M)',
    discipline: 'Midwifery',
    impact:
      'Added a high-supply, affordable malaria vaccine alongside RTS,S to protect millions of infants, young children, and mothers in endemic regions.',
    sourceUrl: 'https://www.who.int/news/item/02-10-2023-who-recommends-r21-matrix-m-vaccine-for-malaria-prevention-in-updated-advice-on-immunization',
    sourceLabel: 'WHO Announcement',
  },
  {
    id: 'bt-photon-ct',
    year: '2021–Present',
    title: 'Photon-Counting Detector CT in Clinical Radiology',
    discipline: 'Radiology',
    impact:
      'Counts individual X-ray photons directly for sharper spatial resolution, intrinsic spectral imaging, and meaningfully lower patient radiation doses.',
    sourceUrl: 'https://radiopaedia.org/articles/photon-counting-detector-ct',
    sourceLabel: 'Radiopaedia Review',
  },
  {
    id: 'bt-liquid-biopsy',
    year: '2020–Present',
    title: 'ctDNA Liquid Biopsy & Rapid Multiplex Molecular Diagnostics',
    discipline: 'Laboratory',
    impact:
      'Minimally invasive blood-based tumor DNA sequencing and rapid syndromic PCR panels cut diagnostic turnaround from days to hours.',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/?term=circulating+tumor+DNA+liquid+biopsy+clinical+utility',
    sourceLabel: 'PubMed Reviews',
  },
  {
    id: 'bt-txa-woman',
    year: '2017–Present',
    title: 'Tranexamic Acid (TXA) in Postpartum Hemorrhage (WOMAN Trial)',
    discipline: 'Midwifery',
    impact:
      'Showed early IV TXA within 3 hours significantly reduces death due to bleeding in postpartum hemorrhage, now embedded in WHO emergency bundles.',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/28456509/',
    sourceLabel: 'PubMed (WOMAN Trial)',
  },
];

export const LAB_REFERENCE_RANGES: LabReferenceRange[] = [
  { id: 'wbc', panel: 'CBC / Hematology', analyte: 'WBC (Leukocytes)', adultRange: '4.0 – 11.0', units: '×10⁹/L', note: 'Infection, inflammation, stress, or hematologic disease.' },
  { id: 'hb-m', panel: 'CBC / Hematology', analyte: 'Hemoglobin (Adult M / F)', adultRange: '13.5–17.5 / 12.0–15.5', units: 'g/dL', note: 'Pregnancy lower threshold commonly ~11.0 g/dL.' },
  { id: 'plt', panel: 'CBC / Hematology', analyte: 'Platelets', adultRange: '150 – 450', units: '×10⁹/L', note: 'Check for EDTA clumping on smear before diagnosing thrombocytopenia.' },
  { id: 'na', panel: 'Metabolic / BMP', analyte: 'Sodium (Na⁺)', adultRange: '135 – 145', units: 'mmol/L', note: 'Correct Na⁺ in marked hyperglycemia.' },
  { id: 'k', panel: 'Metabolic / BMP', analyte: 'Potassium (K⁺)', adultRange: '3.5 – 5.0', units: 'mmol/L', note: 'Check ECG promptly if severe hyper/hypokalemia; rule out hemolysis.' },
  { id: 'cl', panel: 'Metabolic / BMP', analyte: 'Chloride (Cl⁻)', adultRange: '98 – 106', units: 'mmol/L', note: 'Used in Anion Gap calculation.' },
  { id: 'hco3', panel: 'Metabolic / BMP', analyte: 'Bicarbonate (HCO₃⁻)', adultRange: '22 – 26', units: 'mmol/L', note: 'Low in metabolic acidosis or chronic resp. alkalosis.' },
  { id: 'cr', panel: 'Metabolic / BMP', analyte: 'Creatinine (Adult M / F)', adultRange: '0.7–1.3 / 0.6–1.1', units: 'mg/dL', note: '62–115 / 53–97 µmol/L; evaluate with eGFR/CrCl trend.' },
  { id: 'glu', panel: 'Metabolic / BMP', analyte: 'Fasting Glucose', adultRange: '70 – 99', units: 'mg/dL', note: '3.9–5.5 mmol/L; diabetes >= 126 mg/dL confirmed.' },
  { id: 'ca', panel: 'Metabolic / BMP', analyte: 'Calcium (Total)', adultRange: '8.5 – 10.2', units: 'mg/dL', note: 'Adjust for low serum albumin or check ionized calcium.' },
  { id: 'ast', panel: 'Liver / LFT', analyte: 'AST', adultRange: '10 – 40', units: 'U/L', note: 'Present in liver, skeletal muscle, heart, and RBCs.' },
  { id: 'alt', panel: 'Liver / LFT', analyte: 'ALT', adultRange: '7 – 56', units: 'U/L', note: 'More specific for hepatocellular injury than AST.' },
  { id: 'bili', panel: 'Liver / LFT', analyte: 'Total Bilirubin', adultRange: '0.1 – 1.2', units: 'mg/dL', note: '1.7–20.5 µmol/L; split direct vs indirect when elevated.' },
  { id: 'alb', panel: 'Liver / LFT', analyte: 'Albumin', adultRange: '3.5 – 5.0', units: 'g/dL', note: 'Reflects synthetic liver function, nutrition, and acute inflammation.' },
  { id: 'chol', panel: 'Lipids', analyte: 'Total Cholesterol', adultRange: '< 200', units: 'mg/dL', note: 'Desirable (< 5.2 mmol/L); interpret with LDL/HDL/risk score.' },
  { id: 'inr', panel: 'Coagulation', analyte: 'PT / INR (non-anticoagulated)', adultRange: '0.8 – 1.2', units: 'ratio', note: 'Warfarin target commonly 2.0–3.0 depending on indication.' },
  { id: 'aptt', panel: 'Coagulation', analyte: 'aPTT', adultRange: '25 – 35', units: 'seconds', note: 'Varies by lab reagent; monitors unfractionated heparin.' },
  { id: 'hba1c', panel: 'Endocrine / Cardiac', analyte: 'HbA1c', adultRange: '< 5.7', units: '%', note: '5.7–6.4% prediabetes; >= 6.5% diabetes diagnostic threshold.' },
  { id: 'tsh', panel: 'Endocrine / Cardiac', analyte: 'TSH', adultRange: '0.4 – 4.0', units: 'mIU/L', note: 'Interpret with free T4; trimester-specific ranges in pregnancy.' },
  { id: 'ph', panel: 'Maternal / ABG', analyte: 'Arterial pH', adultRange: '7.35 – 7.45', units: 'pH', note: 'Acidemia < 7.35; alkalemia > 7.45.' },
  { id: 'lact', panel: 'Maternal / ABG', analyte: 'Lactate (Arterial)', adultRange: '0.5 – 2.0', units: 'mmol/L', note: 'Elevated in shock, sepsis, tissue hypoxia, or vigorous seizure.' },
];

export const MEDICAL_FLASHCARD_SEEDS: MedicalFlashcardSeed[] = [
  {
    id: 'fc_sepsis_abx',
    discipline: 'Medicine',
    front: 'What is the normal Anion Gap formula and reference range?',
    back: 'Anion Gap = Na⁺ − (Cl⁻ + HCO₃⁻). Typical normal range is 8–12 mEq/L (albumin-adjusted if hypoalbuminemia is present).',
  },
  {
    id: 'fc_order_draw',
    discipline: 'Laboratory',
    front: 'In the CLSI order of draw, which tube comes immediately after Blood Cultures and why?',
    back: 'Light Blue (Sodium Citrate) for coagulation tests. Placing it before EDTA/serum tubes prevents additive carryover that alters PT/INR and aPTT.',
  },
  {
    id: 'fc_pph_4ts',
    discipline: 'Midwifery',
    front: 'What are the "4 Ts" causes of postpartum hemorrhage (PPH), in descending frequency?',
    back: 'Tone (uterine atony, ~70%), Trauma (lacerations/rupture, ~20%), Tissue (retained placenta/clots, ~10%), Thrombin (coagulopathy, <1%).',
  },
  {
    id: 'fc_renal_drugs',
    discipline: 'Pharmacy',
    front: 'What does the SADMAN mnemonic remind clinicians to review during acute dehydration?',
    back: 'Sulfonylureas/SGLT2i, ACE inhibitors/ARBs, Diuretics, Metformin, and NSAIDs — medications that raise AKI, hypoglycemia, or lactic acidosis risk.',
  },
  {
    id: 'fc_alara',
    discipline: 'Radiology',
    front: 'What are the three core pillars of ALARA radiation protection?',
    back: 'Time (minimize exposure), Distance (inverse-square law: doubling distance drops dose to 1/4), and Shielding (barriers & tight collimation).',
  },
];
