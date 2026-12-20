import { useMemo, useState } from 'react';
import {
  Activity,
  Baby,
  Brain,
  Droplets,
  FlaskConical,
  Pill,
  Scale,
  TestTube2,
} from 'lucide-react';
import { LAB_REFERENCE_RANGES } from '../data/medicalStudioData';

type MedToolId =
  | 'bmi-bsa'
  | 'renal'
  | 'iv-drip'
  | 'dose'
  | 'electrolytes'
  | 'ob-apgar'
  | 'gcs-map'
  | 'labs-units';

const MED_TOOLS: Array<{ id: MedToolId; label: string; icon: typeof Activity }> = [
  { id: 'bmi-bsa', label: 'BMI, BSA & IBW', icon: Scale },
  { id: 'renal', label: 'eGFR & CrCl', icon: Activity },
  { id: 'iv-drip', label: 'IV Drip Rate', icon: Droplets },
  { id: 'dose', label: 'Weight-Based Dose', icon: Pill },
  { id: 'electrolytes', label: 'Anion Gap & Na/Ca', icon: TestTube2 },
  { id: 'ob-apgar', label: 'EDD & Apgar', icon: Baby },
  { id: 'gcs-map', label: 'GCS & MAP', icon: Brain },
  { id: 'labs-units', label: 'Lab Ranges & Units', icon: FlaskConical },
];

function num(raw: string): number {
  const v = Number(raw);
  return Number.isFinite(v) ? v : 0;
}

export function MedicalToolsPanel() {
  const [activeTool, setActiveTool] = useState<MedToolId>('bmi-bsa');

  // BMI / BSA / IBW
  const [heightCm, setHeightCm] = useState('170');
  const [weightKg, setWeightKg] = useState('70');
  const [anthroSex, setAnthroSex] = useState<'female' | 'male'>('male');

  const anthroResult = useMemo(() => {
    const h = num(heightCm);
    const w = num(weightKg);
    if (h <= 0 || w <= 0) return null;
    const hm = h / 100;
    const bmi = w / (hm * hm);
    const bsa = Math.sqrt((h * w) / 3600);
    const inches = h / 2.54;
    const baseIbw = anthroSex === 'male' ? 50 : 45.5;
    const ibw = Math.max(0, baseIbw + 2.3 * (inches - 60));
    const category =
      bmi < 18.5
        ? 'Underweight'
        : bmi < 25
          ? 'Healthy range'
          : bmi < 30
            ? 'Overweight'
            : bmi < 35
              ? 'Obesity Class I'
              : bmi < 40
                ? 'Obesity Class II'
                : 'Obesity Class III';
    return { bmi, bsa, ibw, category };
  }, [heightCm, weightKg, anthroSex]);

  // Renal: CKD-EPI 2021 + Cockcroft-Gault
  const [renalAge, setRenalAge] = useState('45');
  const [renalSex, setRenalSex] = useState<'female' | 'male'>('female');
  const [renalCr, setRenalCr] = useState('1.0');
  const [renalWeight, setRenalWeight] = useState('68');

  const renalResult = useMemo(() => {
    const age = num(renalAge);
    const cr = num(renalCr);
    const wt = num(renalWeight);
    if (age <= 0 || cr <= 0) return null;
    const kappa = renalSex === 'female' ? 0.7 : 0.9;
    const alpha = renalSex === 'female' ? -0.241 : -0.302;
    const sexMult = renalSex === 'female' ? 1.012 : 1;
    const minRatio = Math.min(cr / kappa, 1);
    const maxRatio = Math.max(cr / kappa, 1);
    const egfr =
      142 * Math.pow(minRatio, alpha) * Math.pow(maxRatio, -1.2) * Math.pow(0.9938, age) * sexMult;
    const crcl =
      wt > 0
        ? (((140 - age) * wt) / (72 * cr)) * (renalSex === 'female' ? 0.85 : 1)
        : null;
    const stage =
      egfr >= 90
        ? 'G1 (Normal or high)'
        : egfr >= 60
          ? 'G2 (Mildly decreased)'
          : egfr >= 45
            ? 'G3a (Mild–moderate)'
            : egfr >= 30
              ? 'G3b (Moderate–severe)'
              : egfr >= 15
                ? 'G4 (Severely decreased)'
                : 'G5 (Kidney failure)';
    return { egfr, crcl, stage };
  }, [renalAge, renalSex, renalCr, renalWeight]);

  // IV Drip Rate
  const [ivVolMl, setIvVolMl] = useState('1000');
  const [ivHours, setIvHours] = useState('8');
  const [ivDropFactor, setIvDropFactor] = useState('20');

  const ivResult = useMemo(() => {
    const vol = num(ivVolMl);
    const hrs = num(ivHours);
    const df = num(ivDropFactor);
    if (vol <= 0 || hrs <= 0 || df <= 0) return null;
    const mlPerHr = vol / hrs;
    const gttPerMin = (vol * df) / (hrs * 60);
    return { mlPerHr, gttPerMin };
  }, [ivVolMl, ivHours, ivDropFactor]);

  // Weight-based Dose
  const [doseWtKg, setDoseWtKg] = useState('18');
  const [doseMgPerKg, setDoseMgPerKg] = useState('15');
  const [concMg, setConcMg] = useState('250');
  const [concMl, setConcMl] = useState('5');
  const [dosesPerDay, setDosesPerDay] = useState('3');

  const doseResult = useMemo(() => {
    const w = num(doseWtKg);
    const mgKg = num(doseMgPerKg);
    const cMg = num(concMg);
    const cMl = num(concMl);
    const freq = num(dosesPerDay);
    if (w <= 0 || mgKg <= 0) return null;
    const singleMg = w * mgKg;
    const volumeMl = cMg > 0 && cMl > 0 ? (singleMg / cMg) * cMl : null;
    const dailyMg = freq > 0 ? singleMg * freq : null;
    return { singleMg, volumeMl, dailyMg };
  }, [doseWtKg, doseMgPerKg, concMg, concMl, dosesPerDay]);

  // Electrolytes
  const [elNa, setElNa] = useState('138');
  const [elCl, setElCl] = useState('102');
  const [elHco3, setElHco3] = useState('24');
  const [elAlb, setElAlb] = useState('4.0');
  const [elGlu, setElGlu] = useState('100');
  const [elCa, setElCa] = useState('9.1');

  const elResult = useMemo(() => {
    const na = num(elNa);
    const cl = num(elCl);
    const hco3 = num(elHco3);
    const alb = num(elAlb);
    const glu = num(elGlu);
    const ca = num(elCa);
    const ag = na - (cl + hco3);
    const correctedAg = alb > 0 ? ag + 2.5 * (4.0 - alb) : ag;
    const correctedNa = glu > 100 ? na + 0.016 * (glu - 100) : na;
    const correctedCa = alb > 0 ? ca + 0.8 * (4.0 - alb) : ca;
    return { ag, correctedAg, correctedNa, correctedCa };
  }, [elNa, elCl, elHco3, elAlb, elGlu, elCa]);

  // OB EDD & Apgar
  const [lmpDate, setLmpDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 84);
    return d.toISOString().slice(0, 10);
  });
  const [cycleLen, setCycleLen] = useState('28');
  const [apgarA, setApgarA] = useState(2);
  const [apgarP, setApgarP] = useState(2);
  const [apgarG, setApgarG] = useState(2);
  const [apgarAct, setApgarAct] = useState(2);
  const [apgarR, setApgarR] = useState(2);

  const obResult = useMemo(() => {
    if (!lmpDate) return null;
    const lmp = new Date(`${lmpDate}T00:00:00Z`);
    if (Number.isNaN(lmp.getTime())) return null;
    const adj = num(cycleLen) - 28;
    const edd = new Date(lmp);
    edd.setUTCDate(edd.getUTCDate() + 280 + adj);
    const todayUtc = Date.now();
    const diffDays = Math.floor((todayUtc - lmp.getTime()) / 86_400_000);
    const weeks = Math.floor(Math.max(0, diffDays) / 7);
    const days = Math.max(0, diffDays) % 7;
    const trimester =
      weeks < 13 ? '1st Trimester' : weeks < 28 ? '2nd Trimester' : '3rd Trimester';
    return { edd: edd.toISOString().slice(0, 10), weeks, days, trimester, diffDays };
  }, [lmpDate, cycleLen]);

  const apgarTotal = apgarA + apgarP + apgarG + apgarAct + apgarR;
  const apgarNote =
    apgarTotal >= 7
      ? 'Reassuring (7–10)'
      : apgarTotal >= 4
        ? 'Moderately depressed (4–6) — evaluate & support'
        : 'Severely depressed (0–3) — immediate neonatal resuscitation';

  // GCS & MAP
  const [gcsEye, setGcsEye] = useState(4);
  const [gcsVerbal, setGcsVerbal] = useState(5);
  const [gcsMotor, setGcsMotor] = useState(6);
  const [sbp, setSbp] = useState('120');
  const [dbp, setDbp] = useState('80');

  const gcsTotal = gcsEye + gcsVerbal + gcsMotor;
  const gcsSeverity =
    gcsTotal >= 13 ? 'Mild (13–15)' : gcsTotal >= 9 ? 'Moderate (9–12)' : 'Severe (3–8) — airway risk';
  const mapVal = useMemo(() => {
    const s = num(sbp);
    const d = num(dbp);
    if (s <= 0 || d <= 0) return null;
    return (s + 2 * d) / 3;
  }, [sbp, dbp]);

  // Lab Units & Reference Ranges
  const [unitType, setUnitType] = useState<'glucose' | 'creatinine' | 'bilirubin' | 'calcium' | 'temp' | 'weight'>('glucose');
  const [unitValue, setUnitValue] = useState('100');
  const [labSearch, setLabSearch] = useState('');
  const [labPanel, setLabPanel] = useState('All');

  const unitConversions = useMemo(() => {
    const v = Number(unitValue);
    if (!Number.isFinite(v)) return null;
    switch (unitType) {
      case 'glucose':
        return {
          a: `${v} mg/dL = ${(v / 18.0182).toFixed(2)} mmol/L`,
          b: `${v} mmol/L = ${(v * 18.0182).toFixed(1)} mg/dL`,
        };
      case 'creatinine':
        return {
          a: `${v} mg/dL = ${(v * 88.42).toFixed(1)} µmol/L`,
          b: `${v} µmol/L = ${(v / 88.42).toFixed(2)} mg/dL`,
        };
      case 'bilirubin':
        return {
          a: `${v} mg/dL = ${(v * 17.104).toFixed(1)} µmol/L`,
          b: `${v} µmol/L = ${(v / 17.104).toFixed(2)} mg/dL`,
        };
      case 'calcium':
        return {
          a: `${v} mg/dL = ${(v * 0.2495).toFixed(2)} mmol/L`,
          b: `${v} mmol/L = ${(v / 0.2495).toFixed(2)} mg/dL`,
        };
      case 'temp':
        return {
          a: `${v} °C = ${((v * 9) / 5 + 32).toFixed(1)} °F`,
          b: `${v} °F = ${(((v - 32) * 5) / 9).toFixed(1)} °C`,
        };
      case 'weight':
        return {
          a: `${v} kg = ${(v * 2.20462).toFixed(2)} lb`,
          b: `${v} lb = ${(v / 2.20462).toFixed(2)} kg`,
        };
    }
  }, [unitType, unitValue]);

  const filteredLabs = useMemo(() => {
    const q = labSearch.trim().toLowerCase();
    return LAB_REFERENCE_RANGES.filter((row) => {
      if (labPanel !== 'All' && row.panel !== labPanel) return false;
      if (q && !`${row.analyte} ${row.panel} ${row.note} ${row.units}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [labSearch, labPanel]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {MED_TOOLS.map((tool) => {
          const Icon = tool.icon;
          const active = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => setActiveTool(tool.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                active
                  ? 'border-teal-600 bg-teal-700 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tool.label}</span>
            </button>
          );
        })}
      </div>

      {activeTool === 'bmi-bsa' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              BMI, Body Surface Area (Mosteller) &amp; Ideal Body Weight (Devine)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Used in nutrition screening, oncology/chemotherapy dosing, and ventilator tidal volume sizing.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Height (cm)</span>
              <input
                type="number"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Weight (kg)</span>
              <input
                type="number"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Sex (for IBW)</span>
              <select
                value={anthroSex}
                onChange={(e) => setAnthroSex(e.target.value as 'female' | 'male')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </label>
          </div>
          {anthroResult && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 dark:border-teal-800 dark:bg-teal-950/30">
                <div className="text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">BMI</div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                  {anthroResult.bmi.toFixed(1)} <span className="text-xs font-normal">kg/m²</span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">{anthroResult.category}</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">BSA (Mosteller)</div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                  {anthroResult.bsa.toFixed(2)} <span className="text-xs font-normal">m²</span>
                </div>
                <div className="text-[11px] text-slate-500">√((cm × kg) / 3600)</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">IBW (Devine)</div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                  {anthroResult.ibw.toFixed(1)} <span className="text-xs font-normal">kg</span>
                </div>
                <div className="text-[11px] text-slate-500">Adult estimate (height &gt; 60 in)</div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTool === 'renal' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Renal Function: CKD-EPI 2021 eGFR &amp; Cockcroft-Gault CrCl
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Race-free 2021 CKD-EPI creatinine equation for CKD staging; Cockcroft-Gault for drug renal dosing reference.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Age (years)</span>
              <input type="number" value={renalAge} onChange={(e) => setRenalAge(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Sex</span>
              <select value={renalSex} onChange={(e) => setRenalSex(e.target.value as 'female' | 'male')} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                <option value="female">Female</option>
                <option value="male">Male</option>
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Serum Creatinine (mg/dL)</span>
              <input type="number" step="0.1" value={renalCr} onChange={(e) => setRenalCr(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Weight (kg, for CrCl)</span>
              <input type="number" value={renalWeight} onChange={(e) => setRenalWeight(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
            </label>
          </div>
          {renalResult && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 dark:border-teal-800 dark:bg-teal-950/30">
                <div className="text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                  CKD-EPI 2021 eGFR
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                  {renalResult.egfr.toFixed(1)} <span className="text-xs font-normal">mL/min/1.73m²</span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">{renalResult.stage}</div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  Cockcroft-Gault CrCl
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                  {renalResult.crcl !== null ? renalResult.crcl.toFixed(1) : '—'}{' '}
                  <span className="text-xs font-normal">mL/min</span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  Steady-state adults only; adjust per AKI trend &amp; drug monograph.
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTool === 'iv-drip' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            IV Fluid Rate &amp; Gravity Drip Calculator
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Total Volume (mL)</span>
              <input type="number" value={ivVolMl} onChange={(e) => setIvVolMl(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Infusion Time (hours)</span>
              <input type="number" step="0.5" value={ivHours} onChange={(e) => setIvHours(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Drop Factor (gtt/mL)</span>
              <select value={ivDropFactor} onChange={(e) => setIvDropFactor(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950">
                <option value="10">10 gtt/mL (macro)</option>
                <option value="15">15 gtt/mL (macro)</option>
                <option value="20">20 gtt/mL (standard macro)</option>
                <option value="60">60 gtt/mL (microdrip)</option>
              </select>
            </label>
          </div>
          {ivResult && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 dark:border-teal-800 dark:bg-teal-950/30">
                <div className="text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">Pump Rate</div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                  {ivResult.mlPerHr.toFixed(1)} <span className="text-xs font-normal">mL/hr</span>
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">Gravity Drip</div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                  {Math.round(ivResult.gttPerMin)} <span className="text-xs font-normal">gtt/min</span>
                </div>
                <div className="text-[11px] text-slate-500">Exact: {ivResult.gttPerMin.toFixed(1)} drops/min</div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTool === 'dose' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Weight-Based Dose &amp; Suspension Volume Calculator
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Always double-check maximum adult single/daily caps in your official formulary before prescribing or dispensing.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Weight (kg)</span>
              <input type="number" step="0.5" value={doseWtKg} onChange={(e) => setDoseWtKg(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Dose (mg/kg)</span>
              <input type="number" step="0.1" value={doseMgPerKg} onChange={(e) => setDoseMgPerKg(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Stock mg</span>
              <input type="number" value={concMg} onChange={(e) => setConcMg(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Per Volume (mL)</span>
              <input type="number" value={concMl} onChange={(e) => setConcMl(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Doses / Day</span>
              <input type="number" min="1" value={dosesPerDay} onChange={(e) => setDosesPerDay(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
            </label>
          </div>
          {doseResult && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 dark:border-teal-800 dark:bg-teal-950/30">
                <div className="text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">Single Dose</div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                  {doseResult.singleMg.toFixed(1)} <span className="text-xs font-normal">mg</span>
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">Liquid Volume</div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                  {doseResult.volumeMl !== null ? doseResult.volumeMl.toFixed(2) : '—'}{' '}
                  <span className="text-xs font-normal">mL</span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Daily</div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                  {doseResult.dailyMg !== null ? doseResult.dailyMg.toFixed(1) : '—'}{' '}
                  <span className="text-xs font-normal">mg/day</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTool === 'electrolytes' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Anion Gap, Corrected Sodium &amp; Albumin-Corrected Calcium
          </h3>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ['Na⁺ (mmol/L)', elNa, setElNa],
              ['Cl⁻ (mmol/L)', elCl, setElCl],
              ['HCO₃⁻ (mmol/L)', elHco3, setElHco3],
              ['Albumin (g/dL)', elAlb, setElAlb],
              ['Glucose (mg/dL)', elGlu, setElGlu],
              ['Calcium (mg/dL)', elCa, setElCa],
            ].map(([label, val, setter]) => (
              <label key={label as string} className="space-y-1 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">{label as string}</span>
                <input
                  type="number"
                  step="0.1"
                  value={val as string}
                  onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 dark:border-teal-800 dark:bg-teal-950/30">
              <div className="text-[10px] font-bold uppercase text-teal-700 dark:text-teal-400">Anion Gap</div>
              <div className="mt-1 font-mono text-xl font-bold">{elResult.ag.toFixed(1)} mEq/L</div>
              <div className="text-[11px] text-slate-500">Normal: 8–12 mEq/L</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="text-[10px] font-bold uppercase text-slate-500">Albumin-Adj. AG</div>
              <div className="mt-1 font-mono text-xl font-bold">{elResult.correctedAg.toFixed(1)} mEq/L</div>
              <div className="text-[11px] text-slate-500">+2.5 per g/dL below 4.0</div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 dark:border-amber-800 dark:bg-amber-950/30">
              <div className="text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">Corrected Na⁺</div>
              <div className="mt-1 font-mono text-xl font-bold">{elResult.correctedNa.toFixed(1)} mmol/L</div>
              <div className="text-[11px] text-slate-500">Katz (glucose &gt; 100)</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="text-[10px] font-bold uppercase text-slate-500">Corrected Ca²⁺</div>
              <div className="mt-1 font-mono text-xl font-bold">{elResult.correctedCa.toFixed(2)} mg/dL</div>
              <div className="text-[11px] text-slate-500">+0.8 per g/dL below 4.0</div>
            </div>
          </div>
        </div>
      )}

      {activeTool === 'ob-apgar' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Pregnancy EDD &amp; Gestational Age (Naegele’s Rule)
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">First Day of LMP</span>
                <input type="date" value={lmpDate} onChange={(e) => setLmpDate(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Cycle Length (days)</span>
                <input type="number" min="21" max="42" value={cycleLen} onChange={(e) => setCycleLen(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
              </label>
            </div>
            {obResult && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 dark:border-teal-800 dark:bg-teal-950/30">
                  <div className="text-[10px] font-bold uppercase text-teal-700 dark:text-teal-400">Estimated Due Date</div>
                  <div className="mt-1 font-mono text-lg font-bold">{obResult.edd}</div>
                  <div className="text-[11px] text-slate-500">Confirm with 1st-trimester ultrasound</div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 dark:border-amber-800 dark:bg-amber-950/30">
                  <div className="text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">Gestational Age</div>
                  <div className="mt-1 font-mono text-lg font-bold">
                    {obResult.diffDays < 0 ? 'Future LMP' : `${obResult.weeks}w ${obResult.days}d`}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">{obResult.trimester}</div>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Newborn Apgar Score</h3>
              <span className="font-mono text-xl font-bold text-teal-700 dark:text-teal-400">{apgarTotal} / 10</span>
            </div>
            <div className="space-y-2 text-xs">
              {[
                ['Appearance (Color)', apgarA, setApgarA, ['Blue/pale all over', 'Acrocyanosis', 'Pink all over']],
                ['Pulse (Heart Rate)', apgarP, setApgarP, ['Absent', '< 100 bpm', '>= 100 bpm']],
                ['Grimace (Reflex)', apgarG, setApgarG, ['No response', 'Grimace', 'Cry / cough / sneeze']],
                ['Activity (Muscle Tone)', apgarAct, setApgarAct, ['Limp', 'Some flexion', 'Active motion']],
                ['Respiration', apgarR, setApgarR, ['Absent', 'Slow / irregular', 'Good, crying']],
              ].map(([label, val, setter, opts]) => (
                <label key={label as string} className="grid grid-cols-[140px_1fr] items-center gap-2">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">{label as string}</span>
                  <select
                    value={val as number}
                    onChange={(e) => (setter as (n: number) => void)(Number(e.target.value))}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {(opts as string[]).map((opt, idx) => (
                      <option key={opt} value={idx}>{idx} — {opt}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-200">
              {apgarNote}
            </div>
          </div>
        </div>
      )}

      {activeTool === 'gcs-map' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Glasgow Coma Scale (GCS)</h3>
              <span className="font-mono text-xl font-bold text-teal-700 dark:text-teal-400">
                {gcsTotal} / 15
              </span>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Eye Opening (E)</span>
              <select value={gcsEye} onChange={(e) => setGcsEye(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                <option value={4}>4 — Spontaneous</option>
                <option value={3}>3 — To verbal command / speech</option>
                <option value={2}>2 — To pressure / pain</option>
                <option value={1}>1 — None</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Verbal Response (V)</span>
              <select value={gcsVerbal} onChange={(e) => setGcsVerbal(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                <option value={5}>5 — Oriented</option>
                <option value={4}>4 — Confused</option>
                <option value={3}>3 — Inappropriate words</option>
                <option value={2}>2 — Incomprehensible sounds</option>
                <option value={1}>1 — None</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Motor Response (M)</span>
              <select value={gcsMotor} onChange={(e) => setGcsMotor(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                <option value={6}>6 — Obeys commands</option>
                <option value={5}>5 — Localizes pain</option>
                <option value={4}>4 — Withdraws from pain</option>
                <option value={3}>3 — Abnormal flexion (decorticate)</option>
                <option value={2}>2 — Extension (decerebrate)</option>
                <option value={1}>1 — None</option>
              </select>
            </label>
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
              E{gcsEye}V{gcsVerbal}M{gcsMotor} · {gcsSeverity}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Mean Arterial Pressure (MAP)</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Systolic BP (mmHg)</span>
                <input type="number" value={sbp} onChange={(e) => setSbp(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Diastolic BP (mmHg)</span>
                <input type="number" value={dbp} onChange={(e) => setDbp(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
              </label>
            </div>
            {mapVal !== null && (
              <div className={`rounded-xl border p-4 ${mapVal < 65 ? 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40' : 'border-teal-200 bg-teal-50/50 dark:border-teal-800 dark:bg-teal-950/30'}`}>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  MAP = (SBP + 2 × DBP) / 3
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                  {mapVal.toFixed(1)} <span className="text-xs font-normal">mmHg</span>
                </div>
                <div className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                  {mapVal < 65
                    ? 'Below 65 mmHg — assess for shock / organ hypoperfusion.'
                    : 'Typical adult perfusion target is >= 65 mmHg.'}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTool === 'labs-units' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              SI ↔ Conventional Unit Converter
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                aria-label="Unit type"
                value={unitType}
                onChange={(e) => setUnitType(e.target.value as typeof unitType)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="glucose">Glucose (mg/dL ↔ mmol/L)</option>
                <option value="creatinine">Creatinine (mg/dL ↔ µmol/L)</option>
                <option value="bilirubin">Total Bilirubin (mg/dL ↔ µmol/L)</option>
                <option value="calcium">Calcium (mg/dL ↔ mmol/L)</option>
                <option value="temp">Temperature (°C ↔ °F)</option>
                <option value="weight">Weight (kg ↔ lb)</option>
              </select>
              <input
                type="number"
                step="0.1"
                value={unitValue}
                onChange={(e) => setUnitValue(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            {unitConversions && (
              <div className="grid gap-2 sm:grid-cols-2 font-mono text-xs">
                <div className="rounded-xl bg-slate-950 px-4 py-3 text-emerald-300">{unitConversions.a}</div>
                <div className="rounded-xl bg-slate-950 px-4 py-3 text-amber-200">{unitConversions.b}</div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Adult Laboratory Reference Ranges ({filteredLabs.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                <input
                  value={labSearch}
                  onChange={(e) => setLabSearch(e.target.value)}
                  placeholder="Search analyte..."
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  aria-label="Filter lab panel"
                  value={labPanel}
                  onChange={(e) => setLabPanel(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {['All', 'CBC / Hematology', 'Metabolic / BMP', 'Liver / LFT', 'Lipids', 'Coagulation', 'Endocrine / Cardiac', 'Maternal / ABG'].map(
                    (p) => (
                      <option key={p} value={p}>{p}</option>
                    )
                  )}
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-3">Panel</th>
                    <th className="py-2 pr-3">Analyte</th>
                    <th className="py-2 pr-3">Typical Adult Range</th>
                    <th className="py-2 pr-3">Units</th>
                    <th className="py-2">Clinical Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {filteredLabs.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2 pr-3 text-[11px] text-slate-500 whitespace-nowrap">{row.panel}</td>
                      <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">{row.analyte}</td>
                      <td className="py-2 pr-3 font-mono text-teal-700 dark:text-teal-400 whitespace-nowrap">{row.adultRange}</td>
                      <td className="py-2 pr-3 font-mono text-slate-500 whitespace-nowrap">{row.units}</td>
                      <td className="py-2 text-[11px] text-slate-600 dark:text-slate-400">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredLabs.length === 0 && (
                <div className="py-6 text-center text-xs text-slate-500">
                  No lab analytes match your filter.
                </div>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Reference intervals vary slightly by laboratory method, instrument, age, sex, and pregnancy trimester. Always verify against your local lab sheet.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
