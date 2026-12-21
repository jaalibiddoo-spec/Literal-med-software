import { jsPDF } from 'jspdf';
import type {
  MedicalBuiltInGuide,
  MedicalDiscipline,
  MedicalReadingItem,
} from '../data/medicalStudioData';
import type {
  AlternativeBookOption,
  CurriculumChapter,
  CurriculumCourse,
} from '../data/medicalCurriculumTypes';
import {
  applyVectorPrintFontsToPdf,
  drawMixedVectorLine,
  ensureVectorPrintFontsLoaded,
  wrapMixedVectorText,
} from './documentExporters';

export interface BuiltCurriculumPdf {
  blob: Blob;
  fileName: string;
  pageCount: number;
}

export interface CompiledCourseBundle {
  course: CurriculumCourse;
  selectedBook: AlternativeBookOption;
  chapters: CurriculumChapter[];
}

function safeSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 56) || 'curriculum-textbook'
  );
}

async function renderCurriculumBookPdf(options: {
  title: string;
  subtitle: string;
  disciplineLabel: string;
  badgeText: string;
  editionLabel: string;
  overview: string;
  bundles: CompiledCourseBundle[];
  fileName: string;
}): Promise<BuiltCurriculumPdf> {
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
  const marginX = 16;
  const contentW = pageW - marginX * 2;
  const topY = 20;
  const bottomLimit = pageH - 18;

  // ── Page 1: Cover Page ────────────────────────────────────────────────────
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, pageH, 'F');

  // Decorative accent bands
  pdf.setFillColor(15, 118, 110);
  pdf.rect(0, 0, 10, pageH, 'F');
  pdf.setFillColor(245, 158, 11);
  pdf.rect(10, 0, 2.2, pageH, 'F');

  pdf.setTextColor(94, 234, 212);
  drawMixedVectorLine(
    pdf,
    `MEDICAL SCIENCE STUDIO · ${options.disciplineLabel.toUpperCase()}`,
    26,
    46,
    8.5,
    'bold',
    useNoto,
    'left'
  );

  pdf.setFillColor(245, 158, 11);
  pdf.roundedRect(26, 56, 86, 9.5, 2, 2, 'F');
  pdf.setTextColor(15, 23, 42);
  drawMixedVectorLine(
    pdf,
    options.badgeText.toUpperCase(),
    69,
    62.2,
    7.8,
    'bold',
    useNoto,
    'center'
  );

  pdf.setTextColor(255, 255, 255);
  const coverTitleLines = wrapMixedVectorText(pdf, options.title, pageW - 44, 22, 'bold', useNoto);
  let cy = 84;
  for (const line of coverTitleLines) {
    if (cy > 142) break;
    drawMixedVectorLine(pdf, line, 26, cy, 22, 'bold', useNoto, 'left');
    cy += 9.5;
  }

  pdf.setTextColor(203, 213, 225);
  const subLines = wrapMixedVectorText(pdf, options.subtitle, pageW - 44, 10.5, 'normal', useNoto);
  cy += 3;
  for (const line of subLines) {
    if (cy > 152) break;
    drawMixedVectorLine(pdf, line, 26, cy, 10.5, 'normal', useNoto, 'left');
    cy += 5.4;
  }

  // Edition / Overview box
  const dividerY = Math.max(154, cy + 4);
  pdf.setDrawColor(45, 212, 191);
  pdf.setLineWidth(0.35);
  pdf.line(26, dividerY, pageW - 20, dividerY);

  pdf.setTextColor(245, 158, 11);
  drawMixedVectorLine(pdf, 'ACTIVE BOOK EDITION', 26, dividerY + 10, 7.5, 'bold', useNoto, 'left');
  pdf.setTextColor(241, 245, 249);
  const edLines = wrapMixedVectorText(pdf, options.editionLabel, pageW - 46, 9.8, 'bold', useNoto);
  let ey = dividerY + 17;
  for (const line of edLines) {
    if (ey > 205) break;
    drawMixedVectorLine(pdf, line, 26, ey, 9.8, 'bold', useNoto, 'left');
    ey += 5;
  }

  pdf.setTextColor(148, 163, 184);
  const ovLines = wrapMixedVectorText(pdf, options.overview, pageW - 46, 9, 'normal', useNoto);
  let oy = ey + 6;
  for (const line of ovLines) {
    if (oy > 232) break;
    drawMixedVectorLine(pdf, line, 26, oy, 9, 'normal', useNoto, 'left');
    oy += 4.6;
  }

  const totalChapters = options.bundles.reduce((s, b) => s + b.chapters.length, 0);
  const totalCredits = options.bundles.reduce((s, b) => s + b.course.credits, 0);
  const totalAltBooks = options.bundles.reduce((s, b) => s + b.course.alternativeBooks.length, 0);

  // Summary KPIs footer on cover
  pdf.setFillColor(30, 41, 59);
  pdf.roundedRect(26, 238, pageW - 46, 24, 2, 2, 'F');
  const kpis = [
    ['COURSES', String(options.bundles.length)],
    ['CHAPTERS', String(totalChapters)],
    ['CREDITS', String(totalCredits)],
    ['ALT. BOOKS', String(totalAltBooks)],
  ];
  const kw = (pageW - 46) / 4;
  kpis.forEach(([lbl, val], idx) => {
    const cx = 26 + kw * idx + kw / 2;
    pdf.setTextColor(148, 163, 184);
    drawMixedVectorLine(pdf, lbl, cx, 247, 6.8, 'bold', useNoto, 'center');
    pdf.setTextColor(255, 255, 255);
    drawMixedVectorLine(pdf, val, cx, 256, 13, 'bold', useNoto, 'center');
  });

  pdf.setTextColor(148, 163, 184);
  drawMixedVectorLine(
    pdf,
    `Qubee & Fidel Studio · Generated ${new Date().toLocaleDateString()} · Educational Reference`,
    26,
    278,
    7.6,
    'italic',
    useNoto,
    'left'
  );

  // ── Page 2+: Reserve Table of Contents page(s) ────────────────────────────
  const tocEntries: Array<{
    level: 'course' | 'chapter' | 'refs';
    label: string;
    pageNum: number;
  }> = [];

  // Reserve exact Table of Contents pages so zero entries are ever dropped, even in 100+ chapter volumes
  const totalEstimatedTocLines = options.bundles.reduce(
    (sum, b) => sum + 1.35 + b.chapters.length * 1.05,
    1
  );
  const usableTocHeight = bottomLimit - 35 - 4;
  const linesPerTocPage = Math.max(20, Math.floor(usableTocHeight / 5.4));
  const tocPageCount = Math.max(1, Math.ceil(totalEstimatedTocLines / linesPerTocPage));
  const tocStartPage = 2;
  for (let i = 0; i < tocPageCount; i++) {
    pdf.addPage();
  }

  // ── Content Pages ─────────────────────────────────────────────────────────
  let y = topY;
  const startNewPage = () => {
    pdf.addPage();
    y = topY;
  };
  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      startNewPage();
    }
  };

  const drawParagraph = (
    text: string,
    x: number,
    maxW: number,
    fontPt: number,
    style: 'normal' | 'bold' | 'italic',
    color: [number, number, number],
    lineH: number
  ) => {
    const lines = wrapMixedVectorText(pdf, text || '', maxW, fontPt, style, useNoto);
    pdf.setTextColor(color[0], color[1], color[2]);
    for (const l of lines) {
      ensureSpace(lineH + 1);
      drawMixedVectorLine(pdf, l, x, y, fontPt, style, useNoto, 'left');
      y += lineH;
    }
  };

  for (let bIdx = 0; bIdx < options.bundles.length; bIdx++) {
    const bundle = options.bundles[bIdx];
    const { course, selectedBook, chapters } = bundle;

    // Start each course cleanly on a fresh page
    startNewPage();
    const coursePage = pdf.getNumberOfPages();
    tocEntries.push({
      level: 'course',
      label: `${course.code} — ${course.title} (${selectedBook.style})`,
      pageNum: coursePage,
    });

    // Course Header Banner (dynamically sized — never truncates long titles)
    const cTitleLines = wrapMixedVectorText(pdf, course.title, contentW - 12, 13.5, 'bold', useNoto);
    const bannerH = Math.max(22, 14 + cTitleLines.length * 5.6);
    pdf.setFillColor(15, 118, 110);
    pdf.roundedRect(marginX, y - 4, contentW, bannerH, 2, 2, 'F');
    pdf.setTextColor(254, 243, 199);
    drawMixedVectorLine(
      pdf,
      `${course.code} · ${course.discipline.toUpperCase()} · ${course.stage.toUpperCase()} · ${course.credits} CREDITS`,
      marginX + 6,
      y + 2.5,
      7.2,
      'bold',
      useNoto,
      'left'
    );
    pdf.setTextColor(255, 255, 255);
    cTitleLines.forEach((l, i) => {
      drawMixedVectorLine(pdf, l, marginX + 6, y + 9.2 + i * 5.6, 13.5, 'bold', useNoto, 'left');
    });
    y += bannerH + 2;

    drawParagraph(course.overview, marginX, contentW, 9, 'italic', [51, 65, 85], 4.5);
    y += 1.5;
    drawParagraph(
      `Reading Edition: ${selectedBook.title} (${selectedBook.authorOrOrg} — ${selectedBook.editionNote})`,
      marginX,
      contentW,
      7.8,
      'bold',
      [15, 118, 110],
      4
    );
    y += 4;

    // Chapters
    for (const ch of chapters) {
      ensureSpace(26);
      tocEntries.push({
        level: 'chapter',
        label: `Ch. ${ch.number}: ${ch.title}${ch.isGenerated ? ' [Expanded]' : ''}`,
        pageNum: pdf.getNumberOfPages(),
      });

      pdf.setDrawColor(245, 158, 11);
      pdf.setLineWidth(0.8);
      pdf.line(marginX, y - 2, marginX + contentW, y - 2);
      y += 3.5;

      pdf.setTextColor(180, 83, 9);
      drawMixedVectorLine(
        pdf,
        `CHAPTER ${ch.number}${ch.isGenerated ? ' · EXPANDED AI EDITION' : ''} · ${ch.readMinutes} MIN READ`,
        marginX,
        y,
        7.3,
        'bold',
        useNoto,
        'left'
      );
      y += 6;

      drawParagraph(ch.title, marginX, contentW, 13, 'bold', [15, 23, 42], 6);
      y += 2;

      // Learning Objectives Box
      if (ch.objectives.length > 0) {
        const objWrapped: string[] = [];
        for (const o of ch.objectives) {
          objWrapped.push(...wrapMixedVectorText(pdf, `• ${o}`, contentW - 10, 8.1, 'normal', useNoto));
        }
        const boxH = 8 + objWrapped.length * 4;
        ensureSpace(boxH + 3);
        pdf.setFillColor(240, 253, 250);
        pdf.setDrawColor(94, 234, 212);
        pdf.setLineWidth(0.3);
        pdf.roundedRect(marginX, y, contentW, boxH, 1.8, 1.8, 'FD');
        pdf.setTextColor(15, 118, 110);
        drawMixedVectorLine(pdf, 'LEARNING OBJECTIVES', marginX + 4, y + 5, 7, 'bold', useNoto, 'left');
        pdf.setTextColor(19, 78, 74);
        objWrapped.forEach((l, i) => {
          drawMixedVectorLine(pdf, l, marginX + 4, y + 9.2 + i * 4, 8.1, 'normal', useNoto, 'left');
        });
        y += boxH + 5;
      }

      // Sections
      for (const sec of ch.sections) {
        ensureSpace(14);
        drawParagraph(sec.heading, marginX, contentW, 10.5, 'bold', [15, 23, 42], 5.2);
        y += 0.5;
        drawParagraph(sec.body, marginX, contentW, 9, 'normal', [30, 41, 59], 4.6);
        y += 1.5;

        if (sec.bullets && sec.bullets.length > 0) {
          for (const b of sec.bullets) {
            drawParagraph(`• ${b}`, marginX + 3, contentW - 4, 8.6, 'normal', [51, 65, 85], 4.3);
            y += 0.6;
          }
          y += 1.5;
        }

        if (sec.pearl) {
          const pLines = wrapMixedVectorText(pdf, sec.pearl, contentW - 10, 8.3, 'italic', useNoto);
          const pBoxH = 8 + pLines.length * 4;
          ensureSpace(pBoxH + 3);
          pdf.setFillColor(255, 251, 235);
          pdf.setDrawColor(217, 119, 6);
          pdf.setLineWidth(0.35);
          pdf.roundedRect(marginX, y, contentW, pBoxH, 1.6, 1.6, 'FD');
          pdf.setTextColor(180, 83, 9);
          drawMixedVectorLine(pdf, 'CLINICAL / BENCH PEARL', marginX + 4, y + 4.8, 6.8, 'bold', useNoto, 'left');
          pdf.setTextColor(120, 53, 15);
          pLines.forEach((l, i) => {
            drawMixedVectorLine(pdf, l, marginX + 4, y + 9 + i * 4, 8.3, 'italic', useNoto, 'left');
          });
          y += pBoxH + 4;
        }
      }

      // Worked Case Study
      if (ch.caseStudy) {
        const csLines = [
          ...wrapMixedVectorText(pdf, `Case: ${ch.caseStudy.presentation}`, contentW - 10, 8.3, 'normal', useNoto),
          ...wrapMixedVectorText(pdf, `Reasoning: ${ch.caseStudy.reasoning}`, contentW - 10, 8.3, 'normal', useNoto),
          ...wrapMixedVectorText(pdf, `Takeaway: ${ch.caseStudy.takeaway}`, contentW - 10, 8.3, 'bold', useNoto),
        ];
        const csH = 12 + csLines.length * 4;
        const maxSinglePageH = bottomLimit - topY;
        if (csH <= maxSinglePageH && y + csH > bottomLimit) {
          startNewPage();
        } else if (y + 30 > bottomLimit) {
          startNewPage();
        }
        const startBoxY = y;
        pdf.setFillColor(248, 250, 252);
        pdf.setDrawColor(148, 163, 184);
        pdf.setLineWidth(0.3);
        pdf.roundedRect(marginX, startBoxY, contentW, Math.min(csH, bottomLimit - y), 1.8, 1.8, 'FD');
        pdf.setTextColor(15, 23, 42);
        drawMixedVectorLine(
          pdf,
          `CASE STUDY: ${ch.caseStudy.title}`,
          marginX + 4,
          y + 5.2,
          7.6,
          'bold',
          useNoto,
          'left'
        );
        y += 9.5;
        for (const l of csLines) {
          ensureSpace(4.2);
          drawMixedVectorLine(pdf, l, marginX + 4, y, 8.3, 'normal', useNoto, 'left');
          y += 4;
        }
        y += 5;
      }

      // Self-Assessment Review Questions
      if (ch.reviewQuestions && ch.reviewQuestions.length > 0) {
        ensureSpace(14);
        drawParagraph('Self-Assessment Review Questions', marginX, contentW, 9.6, 'bold', [15, 118, 110], 4.8);
        y += 0.8;
        ch.reviewQuestions.forEach((rq, qIdx) => {
          drawParagraph(`Q${qIdx + 1}: ${rq.question}`, marginX + 2, contentW - 2, 8.5, 'bold', [15, 23, 42], 4.2);
          drawParagraph(`Answer: ${rq.answer}`, marginX + 4, contentW - 4, 8.3, 'normal', [51, 65, 85], 4.1);
          y += 1.5;
        });
      }

      y += 4;
    }

    // Alternative Books Directory for this Course
    if (course.alternativeBooks.length > 0) {
      ensureSpace(24);
      y += 3;
      drawParagraph(
        `Alternative Textbooks & Recommended References — ${course.code}`,
        marginX,
        contentW,
        10.2,
        'bold',
        [15, 23, 42],
        5
      );
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.3);
      pdf.line(marginX, y - 1, pageW - marginX, y - 1);
      y += 3;
      for (const ab of course.alternativeBooks) {
        ensureSpace(12);
        drawParagraph(
          `• ${ab.title} (${ab.style}) — ${ab.authorOrOrg} · ${ab.editionNote}`,
          marginX + 1,
          contentW - 2,
          8.3,
          'bold',
          [15, 118, 110],
          4.1
        );
        drawParagraph(ab.whyChoose, marginX + 4, contentW - 5, 7.9, 'normal', [71, 85, 105], 3.8);
        if (ab.externalUrl) {
          drawParagraph(ab.externalUrl, marginX + 4, contentW - 5, 7.4, 'italic', [100, 116, 139], 3.5);
        }
        y += 1.5;
      }
    }
  }

  // Disclaimer final note
  ensureSpace(18);
  y += 4;
  const notice =
    'EDUCATIONAL NOTICE: This curriculum textbook is compiled for academic study and continuous review. Always verify clinical guidelines, medication dosing, and laboratory cutoffs against current official institutional protocols and licensed clinical supervision.';
  const nLines = wrapMixedVectorText(pdf, notice, contentW - 8, 7.4, 'normal', useNoto);
  const nH = 6 + nLines.length * 3.6;
  ensureSpace(nH + 2);
  pdf.setFillColor(255, 251, 235);
  pdf.setDrawColor(217, 119, 6);
  pdf.setLineWidth(0.3);
  pdf.roundedRect(marginX, y, contentW, nH, 1.8, 1.8, 'FD');
  pdf.setTextColor(120, 53, 15);
  nLines.forEach((l, i) => {
    drawMixedVectorLine(pdf, l, marginX + 4, y + 4.8 + i * 3.6, 7.4, 'normal', useNoto, 'left');
  });

  // ── Fill in Table of Contents pages with real page numbers ───────────────
  let tocPage = tocStartPage;
  let tocY = 30;
  const drawTocHeader = () => {
    pdf.setPage(tocPage);
    pdf.setTextColor(15, 118, 110);
    drawMixedVectorLine(pdf, 'CURRICULUM TEXTBOOK', marginX, 16, 7.5, 'bold', useNoto, 'left');
    pdf.setTextColor(15, 23, 42);
    drawMixedVectorLine(pdf, 'Table of Contents', marginX, 24, 16, 'bold', useNoto, 'left');
    pdf.setDrawColor(245, 158, 11);
    pdf.setLineWidth(0.6);
    pdf.line(marginX, 27, pageW - marginX, 27);
    tocY = 35;
  };
  drawTocHeader();

  for (const item of tocEntries) {
    if (tocY > bottomLimit - 4) {
      if (tocPage < tocStartPage + tocPageCount - 1) {
        tocPage += 1;
        drawTocHeader();
      } else {
        break;
      }
    }
    const isCourse = item.level === 'course';
    const x = isCourse ? marginX : marginX + 6;
    const maxW = contentW - (isCourse ? 16 : 22);
    const shortLabel = wrapMixedVectorText(pdf, item.label, maxW, isCourse ? 9.2 : 8.3, isCourse ? 'bold' : 'normal', useNoto)[0] || item.label;
    pdf.setTextColor(isCourse ? 15 : 51, isCourse ? 23 : 65, isCourse ? 42 : 85);
    drawMixedVectorLine(pdf, shortLabel, x, tocY, isCourse ? 9.2 : 8.3, isCourse ? 'bold' : 'normal', useNoto, 'left');
    pdf.setTextColor(15, 118, 110);
    drawMixedVectorLine(pdf, String(item.pageNum), pageW - marginX, tocY, isCourse ? 9.2 : 8.3, 'bold', useNoto, 'right');
    tocY += isCourse ? 6.5 : 5.2;
  }

  // ── Running Headers & Footers on content/TOC pages ───────────────────────
  const pageCount = pdf.getNumberOfPages();
  const footerLabel =
    wrapMixedVectorText(
      pdf,
      `${options.disciplineLabel} Curriculum · ${options.title}`,
      contentW - 28,
      6.8,
      'normal',
      useNoto
    )[0] || options.title;
  for (let p = 2; p <= pageCount; p++) {
    pdf.setPage(p);
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.25);
    pdf.line(marginX, pageH - 12, pageW - marginX, pageH - 12);
    pdf.setTextColor(100, 116, 139);
    drawMixedVectorLine(
      pdf,
      footerLabel,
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
  return {
    blob,
    fileName: options.fileName,
    pageCount,
  };
}

export async function buildCourseTextbookPdfBlob(
  course: CurriculumCourse,
  selectedBook: AlternativeBookOption,
  chapters: CurriculumChapter[]
): Promise<BuiltCurriculumPdf> {
  return renderCurriculumBookPdf({
    title: course.title,
    subtitle: `${course.code} · ${course.discipline} Required Course (${course.stage})`,
    disciplineLabel: course.discipline,
    badgeText: `${course.code} · ${course.credits} Credits`,
    editionLabel: `${selectedBook.title} — ${selectedBook.authorOrOrg}`,
    overview: course.overview,
    bundles: [{ course, selectedBook, chapters }],
    fileName: `${safeSlug(`${course.code}-${course.title}-${selectedBook.style}`)}.pdf`,
  });
}

export async function buildDisciplineCurriculumPdfBlob(
  discipline: MedicalDiscipline,
  bundles: CompiledCourseBundle[]
): Promise<BuiltCurriculumPdf> {
  return renderCurriculumBookPdf({
    title: `Complete ${discipline} Curriculum Textbook`,
    subtitle: `All ${bundles.length} required courses integrated into one continuous study volume`,
    disciplineLabel: discipline,
    badgeText: `Full ${discipline} Volume`,
    editionLabel: 'Qubee & Fidel Studio + Selected Alternative Book Editions',
    overview: `Comprehensive unified study textbook compiling every required core course, clinical pearl, worked case study, self-assessment review, and alternative textbook directory for ${discipline}.`,
    bundles,
    fileName: `${safeSlug(`complete-${discipline}-curriculum-textbook`)}.pdf`,
  });
}

export async function buildAllDisciplinesMasterPdfBlob(
  bundles: CompiledCourseBundle[]
): Promise<BuiltCurriculumPdf> {
  return renderCurriculumBookPdf({
    title: 'Complete Health Sciences Master Textbook (All 5 Disciplines)',
    subtitle: `All ${bundles.length} required courses across Medicine, Pharmacy, Laboratory, Midwifery & Radiology`,
    disciplineLabel: 'All 5 Disciplines',
    badgeText: 'Master Library Volume',
    editionLabel: 'Qubee & Fidel Studio + All Selected Alternative & Expanded Editions',
    overview:
      'Complete unlimited master PDF library compiling every required course, built-in chapter, expanded AI chapter, custom offline chapter, clinical pearl, worked case study, review Q&A, and alternative book directory across all five disciplines.',
    bundles,
    fileName: 'complete-medical-science-master-textbook-all-disciplines.pdf',
  });
}

export async function buildClinicalGuidesPdfBlob(
  guides: MedicalBuiltInGuide[],
  title: string,
  fileName: string
): Promise<BuiltCurriculumPdf> {
  await ensureVectorPrintFontsLoaded();
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const useNoto = applyVectorPrintFontsToPdf(pdf);
  const pageW = 210;
  const pageH = 297;
  const marginX = 16;
  const contentW = pageW - marginX * 2;
  const topY = 20;
  const bottomLimit = pageH - 18;
  let y = topY;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      pdf.addPage();
      y = topY;
    }
  };
  const drawLines = (
    text: string,
    x: number,
    maxW: number,
    fontPt: number,
    style: 'normal' | 'bold' | 'italic',
    color: [number, number, number],
    lineH: number
  ) => {
    const lines = wrapMixedVectorText(pdf, text, maxW, fontPt, style, useNoto);
    pdf.setTextColor(color[0], color[1], color[2]);
    for (const line of lines) {
      ensureSpace(lineH + 1);
      drawMixedVectorLine(pdf, line, x, y, fontPt, style, useNoto, 'left');
      y += lineH;
    }
  };

  pdf.setFillColor(15, 118, 110);
  pdf.roundedRect(marginX, y - 4, contentW, 24, 2, 2, 'F');
  pdf.setTextColor(254, 243, 199);
  drawMixedVectorLine(pdf, 'MEDICAL SCIENCE STUDIO · CLINICAL QUICK GUIDES', marginX + 6, y + 3, 7.2, 'bold', useNoto, 'left');
  pdf.setTextColor(255, 255, 255);
  drawMixedVectorLine(pdf, title, marginX + 6, y + 12, 13.5, 'bold', useNoto, 'left');
  y += 28;

  guides.forEach((guide, idx) => {
    if (idx > 0) {
      pdf.addPage();
      y = topY;
    }
    drawLines(`${guide.discipline.toUpperCase()} · ${guide.readTime} READ`, marginX, contentW, 7.4, 'bold', [180, 83, 9], 4);
    drawLines(guide.title, marginX, contentW, 13.5, 'bold', [15, 23, 42], 6);
    drawLines(guide.summary, marginX, contentW, 9, 'italic', [71, 85, 105], 4.5);
    y += 3;
    for (const sec of guide.sections) {
      ensureSpace(12);
      drawLines(sec.heading, marginX, contentW, 10.5, 'bold', [15, 118, 110], 5);
      drawLines(sec.body, marginX, contentW, 9, 'normal', [30, 41, 59], 4.6);
      if (sec.highlight) {
        const hl = wrapMixedVectorText(pdf, sec.highlight, contentW - 8, 8.2, 'bold', useNoto);
        const hBox = 7 + hl.length * 4;
        ensureSpace(hBox + 3);
        pdf.setFillColor(15, 23, 42);
        pdf.roundedRect(marginX, y, contentW, hBox, 1.5, 1.5, 'F');
        pdf.setTextColor(254, 243, 199);
        hl.forEach((l, i) => drawMixedVectorLine(pdf, l, marginX + 4, y + 5 + i * 4, 8.2, 'bold', useNoto, 'left'));
        y += hBox + 4;
      }
      if (sec.bullets && sec.bullets.length > 0) {
        for (const b of sec.bullets) {
          drawLines(`• ${b}`, marginX + 3, contentW - 4, 8.6, 'normal', [51, 65, 85], 4.3);
        }
      }
      y += 2.5;
    }
  });

  const pageCount = pdf.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    pdf.setPage(p);
    pdf.setDrawColor(226, 232, 240);
    pdf.line(marginX, pageH - 12, pageW - marginX, pageH - 12);
    pdf.setTextColor(100, 116, 139);
    drawMixedVectorLine(pdf, title, marginX, pageH - 7.5, 6.8, 'normal', useNoto, 'left');
    drawMixedVectorLine(pdf, `Page ${p} of ${pageCount}`, pageW - marginX, pageH - 7.5, 6.8, 'bold', useNoto, 'right');
  }

  return { blob: pdf.output('blob'), fileName: `${safeSlug(fileName)}.pdf`, pageCount };
}

export async function buildReadingLibraryPdfBlob(
  items: MedicalReadingItem[],
  title = 'Official Guidelines & Reading Library Directory',
  fileName = 'medical-guidelines-reading-library'
): Promise<BuiltCurriculumPdf> {
  await ensureVectorPrintFontsLoaded();
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const useNoto = applyVectorPrintFontsToPdf(pdf);
  const pageW = 210;
  const pageH = 297;
  const marginX = 16;
  const contentW = pageW - marginX * 2;
  const topY = 20;
  const bottomLimit = pageH - 18;
  let y = topY;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      pdf.addPage();
      y = topY;
    }
  };
  const drawLines = (
    text: string,
    x: number,
    maxW: number,
    fontPt: number,
    style: 'normal' | 'bold' | 'italic',
    color: [number, number, number],
    lineH: number
  ) => {
    const lines = wrapMixedVectorText(pdf, text, maxW, fontPt, style, useNoto);
    pdf.setTextColor(color[0], color[1], color[2]);
    for (const line of lines) {
      ensureSpace(lineH + 1);
      drawMixedVectorLine(pdf, line, x, y, fontPt, style, useNoto, 'left');
      y += lineH;
    }
  };

  pdf.setFillColor(15, 23, 42);
  pdf.roundedRect(marginX, y - 4, contentW, 22, 2, 2, 'F');
  pdf.setTextColor(94, 234, 212);
  drawMixedVectorLine(pdf, `CURATED REFERENCE DIRECTORY · ${items.length} RESOURCES`, marginX + 6, y + 3, 7.2, 'bold', useNoto, 'left');
  pdf.setTextColor(255, 255, 255);
  drawMixedVectorLine(pdf, title, marginX + 6, y + 11.5, 12.5, 'bold', useNoto, 'left');
  y += 26;

  items.forEach((item, idx) => {
    ensureSpace(18);
    drawLines(
      `${idx + 1}. ${item.title} [${item.category} · ${item.format}]`,
      marginX,
      contentW,
      9.4,
      'bold',
      [15, 118, 110],
      4.5
    );
    drawLines(`${item.source} — ${item.summary}`, marginX + 3, contentW - 4, 8.3, 'normal', [51, 65, 85], 4.1);
    if (item.url) {
      drawLines(item.url, marginX + 3, contentW - 4, 7.6, 'italic', [100, 116, 139], 3.7);
    }
    y += 2.5;
  });

  const pageCount = pdf.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    pdf.setPage(p);
    pdf.setDrawColor(226, 232, 240);
    pdf.line(marginX, pageH - 12, pageW - marginX, pageH - 12);
    pdf.setTextColor(100, 116, 139);
    drawMixedVectorLine(pdf, title, marginX, pageH - 7.5, 6.8, 'normal', useNoto, 'left');
    drawMixedVectorLine(pdf, `Page ${p} of ${pageCount}`, pageW - marginX, pageH - 7.5, 6.8, 'bold', useNoto, 'right');
  }

  return { blob: pdf.output('blob'), fileName: `${safeSlug(fileName)}.pdf`, pageCount };
}
