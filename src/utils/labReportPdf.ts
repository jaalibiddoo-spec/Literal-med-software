import { jsPDF } from 'jspdf';
import {
  applyVectorPrintFontsToPdf,
  drawMixedVectorLine,
  ensureVectorPrintFontsLoaded,
  wrapMixedVectorText,
} from './documentExporters';

export type LabAnalyteFlag =
  | 'Normal'
  | 'Low'
  | 'High'
  | 'Critical Low'
  | 'Critical High'
  | 'Abnormal'
  | 'Indeterminate';

export interface LabAnalyteRow {
  panel: string;
  name: string;
  value: string;
  unit: string;
  referenceRange: string;
  flag: LabAnalyteFlag;
  clinicalMeaning: string;
}

export interface LabSystemInterpretation {
  system: string;
  patternSummary: string;
  differentialConsiderations: string[];
  guidelineBasis: string;
}

export interface LabInterpretationReport {
  reportTitle: string;
  specimenAndDate: string;
  overallStatus:
    | 'Normal'
    | 'Borderline / Attention'
    | 'Abnormal — Prompt Review'
    | 'Critical — Urgent Action';
  executiveSummary: string;
  criticalAlerts: string[];
  analytes: LabAnalyteRow[];
  systemInterpretations: LabSystemInterpretation[];
  recommendedNextSteps: string[];
  preAnalyticalAndLimitations: string[];
  references: string[];
}

export interface LabReportMeta {
  fileName: string;
  analyzedAt: string;
  language: string;
  clinicalContext?: string;
}

export interface BuiltLabPdf {
  blob: Blob;
  fileName: string;
  pageCount: number;
}

function statusRgb(status: LabInterpretationReport['overallStatus']): [number, number, number] {
  if (status.startsWith('Critical')) return [185, 28, 28];
  if (status.startsWith('Abnormal')) return [180, 83, 9];
  if (status.startsWith('Borderline')) return [161, 98, 7];
  return [15, 118, 110];
}

function flagRgb(flag: LabAnalyteFlag): [number, number, number] {
  if (flag === 'Critical Low' || flag === 'Critical High') return [185, 28, 28];
  if (flag === 'Low' || flag === 'High' || flag === 'Abnormal') return [180, 83, 9];
  if (flag === 'Normal') return [15, 118, 110];
  return [100, 116, 139];
}

function safeSlug(raw: string): string {
  const s = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return s || 'lab-interpretation';
}

export async function buildLabInterpretationPdfBlob(
  report: LabInterpretationReport,
  meta: LabReportMeta
): Promise<BuiltLabPdf> {
  await ensureVectorPrintFontsLoaded();

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  const useNoto = applyVectorPrintFontsToPdf(pdf);

  const pageW = 210;
  const pageH = 297;
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const bottomLimit = pageH - 18;
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      pdf.addPage();
      y = 18;
    }
  };

  const drawTextLines = (
    text: string,
    x: number,
    maxW: number,
    fontPt: number,
    style: 'normal' | 'bold' | 'italic',
    color: [number, number, number],
    lineHeightMm: number
  ) => {
    const lines = wrapMixedVectorText(pdf, text || '', maxW, fontPt, style, useNoto);
    pdf.setTextColor(color[0], color[1], color[2]);
    for (const line of lines) {
      ensureSpace(lineHeightMm + 1);
      drawMixedVectorLine(pdf, line, x, y, fontPt, style, useNoto, 'left');
      y += lineHeightMm;
    }
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(14);
    y += 4;
    pdf.setFillColor(15, 118, 110);
    pdf.rect(marginX, y - 3.6, 2.2, 5.4, 'F');
    pdf.setTextColor(15, 23, 42);
    drawMixedVectorLine(pdf, title.toUpperCase(), marginX + 4.5, y + 0.6, 9.5, 'bold', useNoto, 'left');
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.3);
    pdf.line(marginX, y + 2.8, pageW - marginX, y + 2.8);
    y += 7.2;
  };

  // ── Page 1 Masthead Banner ────────────────────────────────────────────────
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 38, 'F');
  pdf.setFillColor(245, 158, 11);
  pdf.rect(0, 38, pageW, 1.4, 'F');

  pdf.setTextColor(94, 234, 212);
  drawMixedVectorLine(
    pdf,
    'MEDICAL SCIENCE STUDIO · EVIDENCE-BASED LABORATORY INTERPRETATION',
    marginX,
    12,
    7.5,
    'bold',
    useNoto,
    'left'
  );

  const titleLines = wrapMixedVectorText(
    pdf,
    report.reportTitle || 'Laboratory Result Interpretation',
    contentW,
    15,
    'bold',
    useNoto
  ).slice(0, 2);
  pdf.setTextColor(255, 255, 255);
  let titleY = 21;
  for (const tl of titleLines) {
    drawMixedVectorLine(pdf, tl, marginX, titleY, 15, 'bold', useNoto, 'left');
    titleY += 6.2;
  }

  pdf.setTextColor(203, 213, 225);
  const subMeta = `Source: ${meta.fileName}  ·  Analyzed: ${new Date(meta.analyzedAt).toLocaleString()}  ·  Language: ${meta.language}`;
  drawMixedVectorLine(pdf, subMeta, marginX, 34, 7.2, 'normal', useNoto, 'left');

  y = 46;

  // ── Overall Triage & Specimen Strip ───────────────────────────────────────
  const [stR, stG, stB] = statusRgb(report.overallStatus);
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(203, 213, 225);
  pdf.setLineWidth(0.3);
  pdf.roundedRect(marginX, y, contentW, 16, 2, 2, 'FD');

  pdf.setFillColor(stR, stG, stB);
  pdf.roundedRect(marginX + 3, y + 3.2, 62, 9.6, 1.5, 1.5, 'F');
  pdf.setTextColor(255, 255, 255);
  drawMixedVectorLine(
    pdf,
    report.overallStatus.toUpperCase(),
    marginX + 34,
    y + 9.2,
    7,
    'bold',
    useNoto,
    'center'
  );

  pdf.setTextColor(71, 85, 105);
  drawMixedVectorLine(pdf, 'SPECIMEN / REPORT INFO', marginX + 69, y + 6.5, 6.5, 'bold', useNoto, 'left');
  pdf.setTextColor(15, 23, 42);
  const specLines = wrapMixedVectorText(
    pdf,
    report.specimenAndDate || 'Not specified',
    contentW - 73,
    8,
    'normal',
    useNoto
  ).slice(0, 2);
  specLines.forEach((line, i) => {
    drawMixedVectorLine(pdf, line, marginX + 69, y + 11.2 + i * 3.4, 8, 'normal', useNoto, 'left');
  });
  y += 21;

  if (meta.clinicalContext?.trim()) {
    const ctxLines = wrapMixedVectorText(
      pdf,
      `Provided Context: ${meta.clinicalContext.trim()}`,
      contentW - 6,
      7.6,
      'italic',
      useNoto
    );
    const boxH = Math.max(8, ctxLines.length * 3.6 + 4);
    ensureSpace(boxH + 2);
    pdf.setFillColor(241, 245, 249);
    pdf.roundedRect(marginX, y, contentW, boxH, 1.5, 1.5, 'F');
    pdf.setTextColor(51, 65, 85);
    ctxLines.forEach((l, i) => {
      drawMixedVectorLine(pdf, l, marginX + 3, y + 4.4 + i * 3.6, 7.6, 'italic', useNoto, 'left');
    });
    y += boxH + 4;
  }

  // ── Critical Alerts Box ───────────────────────────────────────────────────
  if (report.criticalAlerts.length > 0) {
    const allAlertLines: string[] = [];
    for (const alert of report.criticalAlerts) {
      const wrapped = wrapMixedVectorText(pdf, `• ${alert}`, contentW - 8, 8.2, 'bold', useNoto);
      allAlertLines.push(...wrapped);
    }
    const boxH = 10 + allAlertLines.length * 4.1;
    ensureSpace(boxH + 3);
    pdf.setFillColor(254, 242, 242);
    pdf.setDrawColor(220, 38, 38);
    pdf.setLineWidth(0.5);
    pdf.roundedRect(marginX, y, contentW, boxH, 2, 2, 'FD');
    pdf.setTextColor(153, 27, 27);
    drawMixedVectorLine(pdf, 'CRITICAL / URGENT ALERTS', marginX + 4, y + 5.5, 8.2, 'bold', useNoto, 'left');
    allAlertLines.forEach((l, i) => {
      drawMixedVectorLine(pdf, l, marginX + 4, y + 10.2 + i * 4.1, 8.2, 'bold', useNoto, 'left');
    });
    y += boxH + 5;
  }

  // ── Executive Summary ─────────────────────────────────────────────────────
  drawSectionHeading('Executive Clinical Summary');
  drawTextLines(report.executiveSummary, marginX, contentW, 8.8, 'normal', [30, 41, 59], 4.4);
  y += 2;

  // ── Extracted Analytes Table ──────────────────────────────────────────────
  if (report.analytes.length > 0) {
    drawSectionHeading(`Extracted Laboratory Analytes (${report.analytes.length})`);

    const colTest = marginX;
    const colVal = marginX + 48;
    const colRef = marginX + 76;
    const colFlag = marginX + 106;
    const colNote = marginX + 129;
    const wTest = 46;
    const wVal = 26;
    const wRef = 28;
    const wFlag = 21;
    const wNote = pageW - marginX - colNote;

    const drawTableHeader = () => {
      pdf.setFillColor(15, 23, 42);
      pdf.rect(marginX, y, contentW, 6.8, 'F');
      pdf.setTextColor(255, 255, 255);
      drawMixedVectorLine(pdf, 'TEST / PANEL', colTest + 1.5, y + 4.5, 6.6, 'bold', useNoto, 'left');
      drawMixedVectorLine(pdf, 'RESULT', colVal + 1, y + 4.5, 6.6, 'bold', useNoto, 'left');
      drawMixedVectorLine(pdf, 'REF. RANGE', colRef + 1, y + 4.5, 6.6, 'bold', useNoto, 'left');
      drawMixedVectorLine(pdf, 'FLAG', colFlag + 1, y + 4.5, 6.6, 'bold', useNoto, 'left');
      drawMixedVectorLine(pdf, 'CLINICAL NOTE', colNote + 1, y + 4.5, 6.6, 'bold', useNoto, 'left');
      y += 6.8;
    };

    ensureSpace(16);
    drawTableHeader();

    report.analytes.forEach((row, idx) => {
      const testLines = wrapMixedVectorText(pdf, `${row.name}${row.panel ? ` (${row.panel})` : ''}`, wTest - 1.5, 7.1, 'bold', useNoto);
      const valLines = wrapMixedVectorText(pdf, `${row.value} ${row.unit}`.trim(), wVal - 1, 7.1, 'normal', useNoto);
      const refLines = wrapMixedVectorText(pdf, row.referenceRange || 'Not shown', wRef - 1, 6.9, 'normal', useNoto);
      const flagLines = wrapMixedVectorText(pdf, row.flag, wFlag - 1, 6.8, 'bold', useNoto);
      const noteLines = wrapMixedVectorText(pdf, row.clinicalMeaning, wNote - 1, 6.9, 'normal', useNoto);

      const maxLines = Math.max(
        testLines.length,
        valLines.length,
        refLines.length,
        flagLines.length,
        noteLines.length,
        1
      );
      const rowH = maxLines * 3.5 + 3.2;

      if (y + rowH > bottomLimit) {
        pdf.addPage();
        y = 18;
        drawTableHeader();
      }

      if (idx % 2 === 1) {
        pdf.setFillColor(248, 250, 252);
        pdf.rect(marginX, y, contentW, rowH, 'F');
      }
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.2);
      pdf.line(marginX, y + rowH, pageW - marginX, y + rowH);

      pdf.setTextColor(15, 23, 42);
      testLines.forEach((l, i) => drawMixedVectorLine(pdf, l, colTest + 1.5, y + 4.1 + i * 3.5, 7.1, 'bold', useNoto, 'left'));
      valLines.forEach((l, i) => drawMixedVectorLine(pdf, l, colVal + 1, y + 4.1 + i * 3.5, 7.1, 'normal', useNoto, 'left'));
      pdf.setTextColor(71, 85, 105);
      refLines.forEach((l, i) => drawMixedVectorLine(pdf, l, colRef + 1, y + 4.1 + i * 3.5, 6.9, 'normal', useNoto, 'left'));

      const [fR, fG, fB] = flagRgb(row.flag);
      pdf.setTextColor(fR, fG, fB);
      flagLines.forEach((l, i) => drawMixedVectorLine(pdf, l, colFlag + 1, y + 4.1 + i * 3.5, 6.8, 'bold', useNoto, 'left'));

      pdf.setTextColor(51, 65, 85);
      noteLines.forEach((l, i) => drawMixedVectorLine(pdf, l, colNote + 1, y + 4.1 + i * 3.5, 6.9, 'normal', useNoto, 'left'));

      y += rowH;
    });
    y += 4;
  }

  // ── Evidence-Based System Interpretations ─────────────────────────────────
  if (report.systemInterpretations.length > 0) {
    drawSectionHeading('Evidence-Based System Interpretation');
    for (const sys of report.systemInterpretations) {
      const pLines = wrapMixedVectorText(pdf, sys.patternSummary, contentW - 8, 8, 'normal', useNoto);
      const diffText =
        sys.differentialConsiderations.length > 0
          ? `Differentials: ${sys.differentialConsiderations.join(' · ')}`
          : '';
      const dLines = diffText ? wrapMixedVectorText(pdf, diffText, contentW - 8, 7.5, 'normal', useNoto) : [];
      const gLines = sys.guidelineBasis
        ? wrapMixedVectorText(pdf, `Guideline Basis: ${sys.guidelineBasis}`, contentW - 8, 7.3, 'italic', useNoto)
        : [];
      const cardH = 9 + pLines.length * 3.8 + dLines.length * 3.5 + gLines.length * 3.5 + 3;
      ensureSpace(Math.min(cardH + 2, 60));

      pdf.setFillColor(248, 250, 252);
      pdf.setDrawColor(203, 213, 225);
      pdf.setLineWidth(0.25);
      const actualStartY = y;
      pdf.roundedRect(marginX, actualStartY, contentW, Math.min(cardH, bottomLimit - y), 1.8, 1.8, 'FD');

      pdf.setTextColor(15, 118, 110);
      drawMixedVectorLine(pdf, sys.system, marginX + 4, y + 5.5, 8.6, 'bold', useNoto, 'left');
      y += 9;

      pdf.setTextColor(30, 41, 59);
      for (const l of pLines) {
        ensureSpace(4.2);
        drawMixedVectorLine(pdf, l, marginX + 4, y, 8, 'normal', useNoto, 'left');
        y += 3.8;
      }
      if (dLines.length > 0) {
        y += 0.8;
        pdf.setTextColor(71, 85, 105);
        for (const l of dLines) {
          ensureSpace(3.9);
          drawMixedVectorLine(pdf, l, marginX + 4, y, 7.5, 'normal', useNoto, 'left');
          y += 3.5;
        }
      }
      if (gLines.length > 0) {
        y += 0.8;
        pdf.setTextColor(180, 83, 9);
        for (const l of gLines) {
          ensureSpace(3.9);
          drawMixedVectorLine(pdf, l, marginX + 4, y, 7.3, 'italic', useNoto, 'left');
          y += 3.5;
        }
      }
      y += 4.8;
    }
  }

  // ── Recommended Next Steps ────────────────────────────────────────────────
  if (report.recommendedNextSteps.length > 0) {
    drawSectionHeading('Recommended Follow-Up & Next Steps');
    report.recommendedNextSteps.forEach((step, idx) => {
      drawTextLines(`${idx + 1}. ${step}`, marginX + 1, contentW - 2, 8.2, 'normal', [30, 41, 59], 4.1);
      y += 1;
    });
  }

  // ── Pre-Analytical Factors & Limitations ──────────────────────────────────
  if (report.preAnalyticalAndLimitations.length > 0) {
    drawSectionHeading('Pre-Analytical Considerations & Limitations');
    report.preAnalyticalAndLimitations.forEach((item) => {
      drawTextLines(`• ${item}`, marginX + 1, contentW - 2, 7.8, 'normal', [71, 85, 105], 3.8);
      y += 0.6;
    });
  }

  // ── References ────────────────────────────────────────────────────────────
  if (report.references.length > 0) {
    drawSectionHeading('Guideline & Reference Basis');
    report.references.forEach((ref) => {
      drawTextLines(`• ${ref}`, marginX + 1, contentW - 2, 7.6, 'italic', [71, 85, 105], 3.7);
      y += 0.4;
    });
  }

  // ── Clinical Disclaimer Box ───────────────────────────────────────────────
  const discText =
    'CLINICAL VERIFICATION NOTICE: This evidence-based summary is generated for educational and presentation support only. It is not a medical diagnosis or prescription. All transcribed values must be verified against the original certified laboratory report and interpreted in full clinical context by a licensed physician or qualified healthcare professional.';
  const discLines = wrapMixedVectorText(pdf, discText, contentW - 8, 7.2, 'normal', useNoto);
  const discH = discLines.length * 3.5 + 5.5;
  ensureSpace(discH + 4);
  y += 3;
  pdf.setFillColor(255, 251, 235);
  pdf.setDrawColor(217, 119, 6);
  pdf.setLineWidth(0.35);
  pdf.roundedRect(marginX, y, contentW, discH, 1.8, 1.8, 'FD');
  pdf.setTextColor(120, 53, 15);
  discLines.forEach((l, i) => {
    drawMixedVectorLine(pdf, l, marginX + 4, y + 4.4 + i * 3.5, 7.2, 'normal', useNoto, 'left');
  });

  // ── Footers on Every Page ─────────────────────────────────────────────────
  const pageCount = pdf.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    pdf.setPage(p);
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.25);
    pdf.line(marginX, pageH - 12, pageW - marginX, pageH - 12);
    pdf.setTextColor(100, 116, 139);
    drawMixedVectorLine(
      pdf,
      'Medical Science Studio · Laboratory Result Interpreter (Educational Reference)',
      marginX,
      pageH - 7.5,
      6.8,
      'normal',
      useNoto,
      'left'
    );
    drawMixedVectorLine(
      pdf,
      `Page ${p} of ${pageCount}`,
      pageW - marginX,
      pageH - 7.5,
      6.8,
      'bold',
      useNoto,
      'right'
    );
  }

  const blob = pdf.output('blob');
  const fileName = `${safeSlug(report.reportTitle)}-${new Date(meta.analyzedAt).toISOString().slice(0, 10)}.pdf`;
  return { blob, fileName, pageCount };
}
