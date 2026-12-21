import type { CurriculumCourse } from './medicalCurriculumTypes';

export const MIDWIFERY_RADIOLOGY_COURSES: CurriculumCourse[] = [
  // ══════════════════════════════════════════════════════════════════════════
  // 4. MIDWIFERY & MATERNAL-NEWBORN HEALTH — 5 REQUIRED CORE COURSES
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: 'mid-repro-anc',
    code: 'MID-101',
    discipline: 'Midwifery',
    title: 'Reproductive Anatomy & Antenatal Care (WHO 8-Contact)',
    stage: 'Pre-Clinical',
    credits: 5,
    overview:
      'Maternal physiologic adaptations, pelvic anatomy, pregnancy dating, WHO 8-contact antenatal model, nutrition, screening, and birth-preparedness counseling.',
    chapters: [
      {
        id: 'mid-101-c1',
        number: 1,
        title: 'Maternal Adaptation & WHO 8-Contact Antenatal Schedule',
        readMinutes: 9,
        objectives: [
          'Explain physiologic pregnancy changes (plasma volume, cardiac output, coagulation, GFR).',
          'Apply the WHO 8-contact ANC schedule, essential labs, and danger-sign counseling.',
        ],
        sections: [
          {
            heading: 'Normal Physiologic Shifts vs. Pathology',
            body: 'Plasma volume expands ~40–50% while red cell mass rises ~20–30%, producing physiologic hemodilution (anemia threshold < 11.0 g/dL in trimesters 1 & 3, < 10.5 g/dL in trimester 2). Cardiac output climbs 30–50%, systemic vascular resistance falls (mild mid-trimester BP dip), and coagulation factors increase (hypercoagulable VTE risk). GFR rises ~50%, lowering normal pregnancy creatinine.',
            bullets: [
              'WHO 8 Contacts: Week 12 (1st), Weeks 20 & 26, Weeks 30, 34, 36, 38, and 40.',
              'Core Screening: hemoglobin, blood group/Rh, HIV, syphilis, hepatitis B, urine protein/bacteriuria, gestational diabetes risk, BP at EVERY visit.',
              'Supplements: daily iron + folic acid (prevent neural tube defects & anemia), tetanus toxoid vaccination, IPTp-SP & ITNs in malaria-endemic settings.',
            ],
          },
        ],
        reviewQuestions: [
          {
            question: 'How many minimum antenatal contacts does the WHO model recommend for a positive pregnancy experience?',
            answer: 'Eight (8) scheduled contacts throughout pregnancy.',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'mid-101-default',
        title: 'Qubee & Fidel Antenatal & Reproductive Health Text',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'WHO-aligned antenatal contacts, adaptations, and screening checklists.',
        whyChoose: 'Structured offline reading with PDF download.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Clear WHO-aligned midwifery textbook emphasizing respectful care, maternal physiology, and screening.',
      },
      {
        id: 'mid-101-who-anc',
        title: 'WHO Recommendations on Antenatal Care',
        authorOrOrg: 'World Health Organization',
        editionNote: 'Free Official Guideline',
        style: 'Open-Access Free Book',
        summary: 'Definitive global evidence-based guideline behind the 8-contact antenatal care model.',
        whyChoose: 'Direct primary policy and clinical standard.',
        externalUrl: 'https://www.who.int/health-topics/maternal-health',
        isOpenAccess: true,
        editionPromptStyle: 'WHO guideline-summary style pairing each intervention with rationale, timing, and equity notes.',
      },
      {
        id: 'mid-101-figo',
        title: 'FIGO Maternal Health Clinical Resources',
        authorOrOrg: 'FIGO',
        editionNote: 'Open Global Resources',
        style: 'Gold-Standard Reference',
        summary: 'Global obstetric and midwifery recommendations for antenatal screening and safety.',
        whyChoose: 'Authoritative international obstetric collaboration.',
        externalUrl: 'https://www.figo.org/resources',
        isOpenAccess: true,
        editionPromptStyle: 'Practical FIGO clinical statement format with counseling and screening triggers.',
      },
    ],
  },
  {
    id: 'mid-labor-lcg',
    code: 'MID-202',
    discipline: 'Midwifery',
    title: 'Normal Labor, Birth & WHO Labour Care Guide',
    stage: 'Core Clinical',
    credits: 6,
    overview:
      'Mechanisms of labor, respectful maternity care, pain relief, fetal heart surveillance, active phase alert thresholds in the WHO Labour Care Guide, and safe third stage.',
    chapters: [
      {
        id: 'mid-202-c1',
        number: 1,
        title: 'Respectful Maternity Care & WHO Labour Care Guide (LCG)',
        readMinutes: 9,
        objectives: [
          'Define the active first stage threshold (5 cm) in the updated WHO Labour Care Guide.',
          'Monitor maternal comfort, fetal heart rate, contractions, and labor progress safely.',
        ],
        sections: [
          {
            heading: 'What Changed from Traditional Partograph to LCG',
            body: 'The WHO Labour Care Guide defines active first stage starting at 5 cm cervical dilation (previously 4 cm) and recognizes that healthy labor often progresses slower than 1 cm/hour—reducing unnecessary cesarean sections. It embeds supportive care (birth companion, mobility, oral fluids, pain relief) directly alongside safety alerts for fetal heart rate (< 110 or >= 160 bpm), late decelerations, maternal fever/tachycardia/hypertension, and prolonged duration at each centimeter.',
            pearl: 'Every woman in labor deserves dignity, privacy, a companion of choice, informed consent before every exam, and active management of the third stage (AMTSL) to prevent PPH.',
          },
        ],
        reviewQuestions: [
          {
            question: 'At what cervical dilation does the WHO Labour Care Guide define the onset of active first stage of labor?',
            answer: '5 cm cervical dilation.',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'mid-202-default',
        title: 'Qubee & Fidel Normal Labor & Birth Manual',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Step-by-step labor mechanics, respectful care, and LCG monitoring.',
        whyChoose: 'Practical labor-ward reading with offline PDF.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Warm, clinically exact midwifery manual centered on respectful maternity care and the WHO Labour Care Guide.',
      },
      {
        id: 'mid-202-who-lcg',
        title: 'WHO Labour Care Guide: User’s Manual (Free)',
        authorOrOrg: 'World Health Organization',
        editionNote: 'Official WHO Manual',
        style: 'Open-Access Free Book',
        summary: 'Official step-by-step manual with plotting examples, alert thresholds, and action guidance.',
        whyChoose: 'The actual global tool replacing the traditional partograph.',
        externalUrl: 'https://www.who.int/publications/i/item/9789240017566',
        isOpenAccess: true,
        editionPromptStyle: 'Exact WHO LCG manual style with section-by-section plotting rules and escalation alerts.',
      },
    ],
  },
  {
    id: 'mid-emergencies',
    code: 'MID-301',
    discipline: 'Midwifery',
    title: 'Obstetric Emergencies (PPH, Eclampsia & Dystocia)',
    stage: 'Core Clinical',
    credits: 6,
    overview:
      'Time-critical response bundles for postpartum hemorrhage (4 Ts + TXA), severe preeclampsia/eclampsia, shoulder dystocia (HELPERR), cord prolapse, and maternal sepsis.',
    chapters: [
      {
        id: 'mid-emergencies-c1',
        number: 1,
        title: 'Postpartum Hemorrhage (PPH) & Eclampsia Bundles',
        readMinutes: 10,
        objectives: [
          'Execute rapid calibrated blood loss recognition, uterotonic + TXA therapy, and 4 Ts treatment.',
          'Manage severe preeclampsia (>= 160/110) and eclamptic seizures safely.',
        ],
        sections: [
          {
            heading: 'PPH Emergency Bundle (Calibrated Detection + 4 Ts)',
            body: 'Trigger PPH response at >= 500 mL blood loss after vaginal birth (>= 1000 mL cesarean) or ANY hemodynamic instability. Call for help, place 2 large-bore IVs, draw type & crossmatch, begin crystalloids, empty bladder, massage fundus, give first-line oxytocin, and administer IV tranexamic acid (TXA 1 g over 10 min) within 3 hours if bleeding persists (supported by the landmark WOMAN trial). Treat the 4 Ts systematically: Tone (atony ~70%), Trauma (lacerations/rupture ~20%), Tissue (retained placenta ~10%), Thrombin (coagulopathy <1%).',
            bullets: [
              'Magnesium sulfate is first-line for eclampsia seizure control & severe preeclampsia prophylaxis — monitor respiratory rate, patellar reflexes, and urine output (keep calcium gluconate antidote at bedside!).',
              'Shoulder dystocia: NEVER apply fundal pressure or excessive downward head traction — call help, McRoberts maneuver + suprapubic pressure.',
            ],
          },
        ],
        reviewQuestions: [
          {
            question: 'What antidote must always be kept at bedside during magnesium sulfate therapy?',
            answer: 'Calcium gluconate (10% solution) for magnesium toxicity (loss of reflexes, respiratory depression).',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'mid-301-default',
        title: 'Qubee & Fidel Obstetric Emergencies Handbook',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Action-first PPH, eclampsia, shoulder dystocia, and sepsis bundles.',
        whyChoose: 'Crisp drill-ready reference for maternity units.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Urgent, step-by-step obstetric emergency drill manual with exact triggers, drug roles, and safety warnings.',
      },
      {
        id: 'mid-301-figo',
        title: 'FIGO PPH & Hypertensive Disorders Recommendations',
        authorOrOrg: 'FIGO',
        editionNote: 'Free Global Standards',
        style: 'Gold-Standard Reference',
        summary: 'Updated global emergency bundles for postpartum hemorrhage and maternal hypertension.',
        whyChoose: 'Evidence-based international obstetric guidance.',
        externalUrl: 'https://www.figo.org/resources',
        isOpenAccess: true,
        editionPromptStyle: 'FIGO emergency recommendation format highlighting early bundle activation and escalation pathways.',
      },
    ],
  },
  {
    id: 'mid-newborn',
    code: 'MID-305',
    discipline: 'Midwifery',
    title: 'Essential Newborn Care & Neonatal Resuscitation',
    stage: 'Core Clinical',
    credits: 5,
    overview:
      'Immediate golden-minute newborn stabilization, Helping Babies Breathe (HBB), Apgar scoring, thermal protection, delayed cord clamping, and neonatal danger signs.',
    chapters: [
      {
        id: 'mid-305-c1',
        number: 1,
        title: 'The Golden Minute, Skin-to-Skin & Apgar Scoring',
        readMinutes: 8,
        objectives: [
          'Execute drying, warmth, delayed cord clamping, and bag-mask ventilation within 60 seconds when needed.',
          'Score Apgar accurately at 1 and 5 minutes and identify early sepsis danger signs.',
        ],
        sections: [
          {
            heading: 'Immediate Newborn Care & Resuscitation Sequence',
            body: 'Dry thoroughly and place breathing term infants immediately skin-to-skin with the mother to prevent hypothermia, hypoglycemia, and infection. Clamp the cord after 1–3 minutes once pulsations slow (delayed cord clamping improves infant iron stores). If the baby is not crying or gasping after drying and clearing visible secretions, clamp and cut the cord promptly and initiate effective room-air bag-mask ventilation within the first Golden Minute (40–60 breaths/min, watching chest rise).',
            bullets: [
              'Apgar (0–2 each): Appearance, Pulse, Grimace, Activity, Respiration.',
              'Newborn danger signs: fast breathing (>= 60/min), chest indrawing, temp < 36.5°C or >= 37.5°C, poor feeding, lethargy, convulsions, jaundice on palms/soles or day 1.',
            ],
          },
        ],
        reviewQuestions: [
          {
            question: 'Within what timeframe should positive-pressure ventilation begin if a newborn is apneic or gasping?',
            answer: 'Within the first 60 seconds ("The Golden Minute").',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'mid-305-default',
        title: 'Qubee & Fidel Newborn Care & Resuscitation',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Golden-minute HBB sequence, Apgar, and danger-sign identification.',
        whyChoose: 'Clear, easy-to-review neonatal stabilization text.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Clear neonatal midwifery manual emphasizing HBB Golden Minute steps and newborn danger signs.',
      },
      {
        id: 'mid-305-who-nb',
        title: 'WHO Essential Newborn Care & Maternal Portal',
        authorOrOrg: 'World Health Organization',
        editionNote: 'Open-Access Standard',
        style: 'Open-Access Free Book',
        summary: 'Official global guidance on thermal protection, breastfeeding, immunizations, and small/sick newborns.',
        whyChoose: 'Trusted worldwide public health benchmark.',
        externalUrl: 'https://www.who.int/health-topics/newborn-health',
        isOpenAccess: true,
        editionPromptStyle: 'WHO newborn-care guideline style detailing immediate care, KMC for low birth weight, and sepsis triage.',
      },
    ],
  },
  {
    id: 'mid-postpartum',
    code: 'MID-401',
    discipline: 'Midwifery',
    title: 'Postpartum Care, Lactation & Family Planning',
    stage: 'Advanced',
    credits: 4,
    overview:
      'Postpartum maternal surveillance (4 contacts), breastfeeding support, perinatal mental health screening, and WHO Medical Eligibility Criteria (MEC) for contraception.',
    chapters: [
      {
        id: 'mid-401-c1',
        number: 1,
        title: 'Postpartum Warning Signs & Contraception Safety',
        readMinutes: 7,
        objectives: [
          'Screen postpartum mothers for late PPH, sepsis, VTE, preeclampsia, and depression.',
          'Apply WHO MEC principles for postpartum breastfeeding contraception.',
        ],
        sections: [
          {
            heading: 'Four-Pillar Postpartum Recovery & Counseling',
            body: 'Peak maternal mortality occurs in the first 48 hours and first week after birth. Monitor BP, temp, uterine involution, lochia, perineal/incision healing, bladder emptying, mood (EPDS screening), and exclusive breastfeeding latch. For breastfeeding mothers, avoid combined estrogen-progestin contraceptives in the early postpartum period (VTE risk & reduced milk supply); progestin-only methods, postpartum IUDs, and lactational amenorrhea method (when criteria are met) are safer early choices.',
          },
        ],
        reviewQuestions: [
          {
            question: 'Why are estrogen-containing combined contraceptives avoided early postpartum in breastfeeding mothers?',
            answer: 'Elevated venous thromboembolism (VTE) risk and potential suppression of breast milk supply.',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'mid-401-default',
        title: 'Qubee & Fidel Postpartum & Family Planning',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Complete postpartum safety, lactation support, and contraception counseling.',
        whyChoose: 'Integrated maternal-wellbeing guide ready offline.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Compassionate, evidence-based postpartum and reproductive counseling textbook referencing WHO MEC.',
      },
      {
        id: 'mid-401-who-mec',
        title: 'WHO Medical Eligibility Criteria (MEC) for Contraception',
        authorOrOrg: 'World Health Organization',
        editionNote: 'Global Reference Tool',
        style: 'Open-Access Free Book',
        summary: 'Category 1–4 safety matrix for selecting contraception across every medical condition.',
        whyChoose: 'Gold-standard global safety matrix.',
        externalUrl: 'https://www.who.int/publications/i/item/9789241549158',
        isOpenAccess: true,
        editionPromptStyle: 'Structured WHO MEC category 1–4 clinical counseling format.',
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // 5. RADIOLOGY & DIAGNOSTIC IMAGING — 5 REQUIRED CORE COURSES
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: 'rad-physics-alara',
    code: 'RAD-101',
    discipline: 'Radiology',
    title: 'Imaging Physics & ALARA Radiation Protection',
    stage: 'Pre-Clinical',
    credits: 5,
    overview:
      'X-ray generation, attenuation, Hounsfield Units (CT), MRI T1/T2 fundamentals, ultrasound physics, ALARA optimization, and pregnancy/pediatric protection.',
    chapters: [
      {
        id: 'rad-101-c1',
        number: 1,
        title: 'CT Hounsfield Units, MRI Weighting & ALARA Pillars',
        readMinutes: 9,
        objectives: [
          'Interpret key CT Hounsfield Units (air, fat, water, blood, bone).',
          'Distinguish T1 vs. T2 MRI fluid appearances and apply ALARA safely.',
        ],
        sections: [
          {
            heading: 'Cross-Sectional Tissue Signatures',
            body: 'On CT, X-ray attenuation is quantified in Hounsfield Units (HU): Air ≈ −1000, Lung ≈ −700 to −500, Fat ≈ −100 to −50, Water = 0, Soft tissue ≈ +30 to +60, Acute hemorrhage ≈ +50 to +80, Cortical bone ≈ +1000. On MRI, water/CSF is DARK on T1 and BRIGHT on T2 ("WW2 — Water is White on T2"); fat is bright on both conventional T1 and T2 (dark on fat-sat).',
            bullets: [
              'ALARA Pillars: Time (minimize fluoro time), Distance (doubling distance cuts exposure to 1/4 — inverse square law!), Shielding & tight collimation.',
              'Always verify pregnancy status and clinical justification before ionizing abdomen/pelvis studies.',
            ],
          },
        ],
        reviewQuestions: [
          {
            question: 'If you double your distance from a point X-ray source, how does radiation intensity change?',
            answer: 'It decreases to one-fourth (25%) according to the inverse-square law (1/d²).',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'rad-101-default',
        title: 'Qubee & Fidel Imaging Physics & ALARA Text',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Intuitive HU tables, MRI physics, and radiation safety habits.',
        whyChoose: 'Clear, math-light foundation ready offline.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Intuitive diagnostic-imaging physics textbook with comparison tables for X-ray, CT, MRI, and US plus ALARA rules.',
      },
      {
        id: 'rad-101-radiopaedia',
        title: 'Radiopaedia Physics & Fundamentals Library',
        authorOrOrg: 'Radiopaedia.org',
        editionNote: 'Free Visual Encyclopedia',
        style: 'Open-Access Free Book',
        summary: 'Free, peer-reviewed physics articles paired with real clinical images and artifacts.',
        whyChoose: 'Best visual reference for imaging students globally.',
        externalUrl: 'https://radiopaedia.org/articles/physics',
        isOpenAccess: true,
        editionPromptStyle: 'Visual Radiopaedia style linking physical concepts directly to real image appearances and artifacts.',
      },
    ],
  },
  {
    id: 'rad-cxr',
    code: 'RAD-201',
    discipline: 'Radiology',
    title: 'Chest & Cardiothoracic Radiography',
    stage: 'Core Clinical',
    credits: 5,
    overview:
      'RIPE technical quality verification, ABCDEF diagnostic sweep, pneumonia/effusion/pneumothorax patterns, silhouette sign, and line/tube placement safety.',
    chapters: [
      {
        id: 'rad-cxr-c1',
        number: 1,
        title: 'RIPE + ABCDEF Sweep & Critical Chest Findings',
        readMinutes: 9,
        objectives: [
          'Verify film quality (Rotation, Inspiration, Penetration, Exposure/Projection) before interpreting.',
          'Spot tension pneumothorax, free subdiaphragmatic air, and malpositioned ETT/NG tubes.',
        ],
        sections: [
          {
            heading: 'Classic Silhouette Signs & Tube Checks',
            body: 'First confirm PA vs. AP projection—portable AP films magnify the cardiac silhouette, so never call cardiomegaly on AP alone! On a normal upright PA film, look for the silhouette sign: loss of the right heart border localizes right middle lobe disease; loss of the left heart border points to lingula; loss of the hemidiaphragm signals lower lobe pathology. Check ETT tip ~3–5 cm above the carina and NG tube tip well below the diaphragm within the gastric bubble before feeding.',
            pearl: 'Deep, crisp black costophrenic sulcus on a supine chest film ("deep sulcus sign") can be the only clue to an occult pneumothorax in trauma.',
          },
        ],
        reviewQuestions: [
          {
            question: 'Loss of the right heart border on a PA chest radiograph localizes disease to which lobe?',
            answer: 'The right middle lobe (RML).',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'rad-201-default',
        title: 'Qubee & Fidel Chest Radiography Guide',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Systematic RIPE + ABCDEF workflow, silhouette signs, and emergency lines/tubes.',
        whyChoose: 'Structured step-by-step reporting method.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Systematic chest X-ray atlas text covering RIPE quality, ABCDEF sweep, classic signs, and reporting phrasing.',
      },
      {
        id: 'rad-201-radiopaedia',
        title: 'Radiopaedia Chest Imaging Teaching Cases',
        authorOrOrg: 'Radiopaedia.org',
        editionNote: 'Free Case Atlas',
        style: 'Case-Based Clinical',
        summary: 'Thousands of annotated chest X-ray and thoracic CT cases with differential lists.',
        whyChoose: 'Unbeatable visual pattern recognition training.',
        externalUrl: 'https://radiopaedia.org/cases',
        isOpenAccess: true,
        editionPromptStyle: 'Case-based teaching review presenting image findings, key differential diagnosis, and pitfalls.',
      },
    ],
  },
  {
    id: 'rad-msk-trauma',
    code: 'RAD-205',
    discipline: 'Radiology',
    title: 'Musculoskeletal & Trauma Radiography',
    stage: 'Core Clinical',
    credits: 5,
    overview:
      'Fracture description language, minimum two orthogonal views, cervical spine alignment lines, joint dislocations, and avoiding "satisfaction of search."',
    chapters: [
      {
        id: 'rad-msk-c1',
        number: 1,
        title: 'Orthogonal Views, Fracture Terminology & C-Spine Check',
        readMinutes: 8,
        objectives: [
          'Describe fractures systematically (location, type, displacement, angulation, open vs. closed, articular extension).',
          'Trace the three lateral cervical spine contour lines.',
        ],
        sections: [
          {
            heading: 'Standardized Trauma Reporting',
            body: 'One view is NO view—always obtain at least two orthogonal views (e.g., AP and lateral) including the joint above and below long-bone shafts. On lateral cervical spine radiographs, trace smoothly along the anterior vertebral line, posterior vertebral line, and spinolaminar line from C1 down to the C7–T1 junction. Always resist "satisfaction of search": after spotting one obvious fracture, deliberately finish inspecting every remaining bone and soft-tissue plane.',
          },
        ],
        reviewQuestions: [
          {
            question: 'What is "satisfaction of search" in trauma radiology?',
            answer: 'Stopping the systematic review after finding one abnormality, causing a second clinically important injury to be missed.',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'rad-205-default',
        title: 'Qubee & Fidel MSK & Trauma Imaging',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Systematic fracture reporting, alignment lines, and occult injury traps.',
        whyChoose: 'Crisp emergency trauma checklists.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Practical MSK trauma radiology manual with exact descriptive terminology and alignment checklists.',
      },
      {
        id: 'rad-205-acr',
        title: 'ACR Appropriateness Criteria (Trauma & MSK)',
        authorOrOrg: 'American College of Radiology',
        editionNote: 'Official Evidence Criteria',
        style: 'Gold-Standard Reference',
        summary: 'Evidence-based imaging selection rankings per clinical scenario and radiation level.',
        whyChoose: 'Authoritative guide on when to order X-ray vs. CT vs. MRI.',
        externalUrl: 'https://www.acr.org/Clinical-Resources/ACR-Appropriateness-Criteria',
        isOpenAccess: true,
        editionPromptStyle: 'ACR appropriateness rationale comparing diagnostic yield, modality choice, and radiation dose level.',
      },
    ],
  },
  {
    id: 'rad-neuro-abd',
    code: 'RAD-301',
    discipline: 'Radiology',
    title: 'Neuroimaging & Abdominal CT Emergencies',
    stage: 'Advanced',
    credits: 6,
    overview:
      'Non-contrast head CT for hemorrhage/ischemia/mass effect, subdural vs. epidural hematomas, pneumoperitoneum, bowel obstruction, and acute abdomen CT.',
    chapters: [
      {
        id: 'rad-301-c1',
        number: 1,
        title: 'Head CT Emergencies: Epidural vs. Subdural & Stroke',
        readMinutes: 9,
        objectives: [
          'Differentiate epidural (biconvex/lens) vs. subdural (crescentic) hematoma morphology.',
          'Exclude intracranial hemorrhage rapidly prior to ischemic stroke thrombolysis.',
        ],
        sections: [
          {
            heading: 'Immediate Non-Contrast Head CT Priorities',
            body: 'Non-contrast CT (NCCT) is the urgent first test in acute stroke or head trauma because bright acute blood (+50 to +80 HU) is immediately visible. Epidural hematomas (commonly middle meningeal artery tear) form a lens-shaped/biconvex collection limited by cranial sutures. Subdural hematomas (bridging vein tear) form a crescentic shape that crosses sutures freely but respects the falx/tentorium. Inspect midline shift, basal cistern effacement, ventricular asymmetry, and loss of gray-white differentiation.',
          },
        ],
        reviewQuestions: [
          {
            question: 'Which intracranial bleed typically forms a crescentic shape that crosses suture lines?',
            answer: 'Subdural hematoma (bridging vein injury).',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'rad-301-default',
        title: 'Qubee & Fidel Neuro & Abdominal CT Manual',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Emergency CT red flags across brain, spine, and acute abdomen.',
        whyChoose: 'High-speed on-call pattern recognition.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Sharp on-call CT interpretation handbook highlighting life-threatening findings and classic mimics.',
      },
      {
        id: 'rad-301-radiopaedia',
        title: 'Radiopaedia Neuro & Abdomen CT Cases',
        authorOrOrg: 'Radiopaedia.org',
        editionNote: 'Free Visual Atlas',
        style: 'Open-Access Free Book',
        summary: 'Peer-reviewed emergency CT guides with cross-sectional labeled cases.',
        whyChoose: 'Best companion for real CT scroll intuition.',
        externalUrl: 'https://radiopaedia.org/',
        isOpenAccess: true,
        editionPromptStyle: 'Radiopaedia-style annotated CT findings breakdown with clinical correlation.',
      },
    ],
  },
  {
    id: 'rad-us-contrast',
    code: 'RAD-305',
    discipline: 'Radiology',
    title: 'Ultrasound Fundamentals & Contrast Media Safety',
    stage: 'Advanced',
    credits: 4,
    overview:
      'Probe selection, knobology, eFAST trauma exam, obstetric biometry basics, iodinated contrast anaphylaxis/renal risk, and MRI zone screening.',
    chapters: [
      {
        id: 'rad-305-c1',
        number: 1,
        title: 'Ultrasound Probes, eFAST & Contrast Safety Screening',
        readMinutes: 8,
        objectives: [
          'Select high-frequency linear vs. curvilinear vs. phased-array probes appropriately.',
          'Complete pre-contrast renal/allergy screening and MRI ferromagnetic checks.',
        ],
        sections: [
          {
            heading: 'Probe Frequency Trade-Off & Contrast Readiness',
            body: 'Higher-frequency linear probes (7–15 MHz) yield crisp superficial resolution (vessels, thyroid, lung pleura, MSK) with shallow depth; lower-frequency curvilinear probes (2–5 MHz) penetrate deeply (abdomen, obstetrics, pelvis); phased-array probes slip between ribs for cardiac and eFAST views. Prior to IV iodinated contrast, verify prior reaction history, asthma, hydration/renal status (eGFR), and IV patency—keep epinephrine immediately ready. Before MRI Zone IV entry, screen ALL patients and staff for pacemakers, aneurysm clips, cochlear implants, and intraocular metal.',
          },
        ],
        reviewQuestions: [
          {
            question: 'Which ultrasound probe provides the highest spatial resolution for superficial vascular access?',
            answer: 'A high-frequency linear array transducer.',
          },
        ],
      },
    ],
    alternativeBooks: [
      {
        id: 'rad-305-default',
        title: 'Qubee & Fidel Ultrasound & Contrast Safety',
        authorOrOrg: 'Studio Curriculum Edition',
        editionNote: 'Built-in Chapters + PDF',
        style: 'Studio Textbook',
        summary: 'Probe physics, eFAST windows, contrast reactions, and MRI safety zones.',
        whyChoose: 'Essential safety checklist before every contrast or MRI scan.',
        isBuiltInDefault: true,
        editionPromptStyle: 'Clear point-of-care ultrasound and contrast/MRI safety textbook with pre-scan checklists.',
      },
      {
        id: 'rad-305-acr-contrast',
        title: 'ACR Manual on Contrast Media & Safety',
        authorOrOrg: 'American College of Radiology',
        editionNote: 'Official Free PDF Manual',
        style: 'Open-Access Free Book',
        summary: 'Industry-standard manual for iodinated/gadolinium contrast reactions, renal safety, and extravasation.',
        whyChoose: 'The definitive contrast-safety manual worldwide.',
        externalUrl: 'https://www.acr.org/Clinical-Resources/Contrast-Manual',
        isOpenAccess: true,
        editionPromptStyle: 'ACR contrast-safety manual style detailing reaction grading, premedication, and acute management.',
      },
    ],
  },
];
