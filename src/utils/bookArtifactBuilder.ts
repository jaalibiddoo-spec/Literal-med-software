import type { GeneratedBook } from '../types/studio';
import {
  CITATION_STYLE_OPTIONS,
  compileBookBibliography,
  formatCitation,
  sanitizeSafeHttpUrl,
} from './citationEngine';

export interface BookCulturalArtFact {
  id: string;
  category: 'Proverb / Epigraph' | 'Cultural Heritage' | 'Setting & Atmosphere' | 'Literary Craft';
  title: string;
  detail: string;
  chapterRef?: string;
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function extractCulturalArtFacts(book: GeneratedBook): BookCulturalArtFact[] {
  const facts: BookCulturalArtFact[] = [];

  facts.push({
    id: 'craft-overview',
    category: 'Literary Craft',
    title: `${book.genre} · ${book.formatStyle || 'novel-acts'}`,
    detail: `Composed in "${book.literaryRegister || 'classical-literary'}" register (${book.narrativePov || 'Third Person'}, tone: ${book.tone || 'Dramatic'}).${book.themesOrMotifs ? ` Core motifs: ${book.themesOrMotifs}.` : ''}`,
  });

  for (const ch of book.chapters) {
    const chLabel = `Chapter ${ch.chapterNumber}: ${ch.chapterTitle}`;
    if (ch.epigraph?.quote?.trim()) {
      facts.push({
        id: `epigraph-${ch.chapterNumber}`,
        category: 'Proverb / Epigraph',
        title: ch.epigraph.quote.trim(),
        detail: ch.epigraph.attribution?.trim() || 'Oral literary tradition',
        chapterRef: chLabel,
      });
    }
    if (ch.settingCue?.trim()) {
      facts.push({
        id: `setting-${ch.chapterNumber}`,
        category: 'Setting & Atmosphere',
        title: `Scene Geography — Chapter ${ch.chapterNumber}`,
        detail: ch.settingCue.trim(),
        chapterRef: chLabel,
      });
    }
    for (let idx = 0; idx < (ch.culturalNotes?.length ?? 0); idx++) {
      const note = ch.culturalNotes![idx];
      if (!note.term?.trim() || !note.meaning?.trim()) continue;
      facts.push({
        id: `culture-${ch.chapterNumber}-${idx}`,
        category: 'Cultural Heritage',
        title: note.term.trim(),
        detail: note.meaning.trim(),
        chapterRef: chLabel,
      });
    }
  }

  return facts;
}

export function buildBookMarkdownArtifact(book: GeneratedBook): string {
  const lines: string[] = [];
  lines.push(`# ${book.title}`);
  if (book.subtitle?.trim()) {
    lines.push(`*${book.subtitle.trim()}*`);
  }
  lines.push('');
  lines.push(`- **Language:** ${book.language.toUpperCase()}`);
  lines.push(`- **Genre:** ${book.genre}`);
  if (book.cover?.authorName) {
    lines.push(`- **Author:** ${book.cover.authorName}`);
  }
  lines.push(`- **Chapters:** ${book.chapters.length}`);
  if (book.themesOrMotifs?.trim()) {
    lines.push(`- **Themes:** ${book.themesOrMotifs.trim()}`);
  }
  lines.push('');

  if (book.synopsis?.trim()) {
    lines.push('## Synopsis');
    lines.push('');
    lines.push(book.synopsis.trim());
    lines.push('');
  }

  for (const ch of book.chapters) {
    lines.push(`---`);
    lines.push('');
    lines.push(`## Chapter ${ch.chapterNumber}: ${ch.chapterTitle}`);
    lines.push('');
    if (ch.settingCue?.trim()) {
      lines.push(`*${ch.settingCue.trim()}*`);
      lines.push('');
    }
    if (ch.epigraph?.quote?.trim()) {
      lines.push(`> "${ch.epigraph.quote.trim()}"`);
      if (ch.epigraph.attribution?.trim()) {
        lines.push(`> — ${ch.epigraph.attribution.trim()}`);
      }
      lines.push('');
    }
    for (const sec of ch.sections) {
      if (sec.heading?.trim()) {
        lines.push(`### ${sec.heading.trim()}`);
        lines.push('');
      }
      for (const p of sec.paragraphs) {
        if (p.trim()) {
          lines.push(p.trim());
          lines.push('');
        }
      }
    }
    if (Array.isArray(ch.disciplineInsights) && ch.disciplineInsights.length > 0) {
      lines.push('#### 5-Discipline Synthesis Matrix');
      lines.push('');
      for (const ins of ch.disciplineInsights) {
        lines.push(
          `- **${ins.discipline} — ${ins.conceptName}**${ins.keyThinkerOrTheory ? ` (*${ins.keyThinkerOrTheory}*)` : ''}: ${ins.explanation} *Practice:* ${ins.practicalApplication}`
        );
      }
      lines.push('');
    }
    if (ch.caseStudy?.scenario) {
      lines.push(`#### Exemplary Case Study: ${ch.caseStudy.title}`);
      lines.push('');
      lines.push(ch.caseStudy.scenario);
      if (ch.caseStudy.interdisciplinaryAnalysis) {
        lines.push('');
        lines.push(`**Interdisciplinary Analysis:** ${ch.caseStudy.interdisciplinaryAnalysis}`);
      }
      lines.push('');
    }
    if (ch.actionProtocol) {
      lines.push(`#### Mastery Protocol: ${ch.actionProtocol.pillarTitle}`);
      lines.push('');
      (ch.actionProtocol.steps ?? []).forEach((step, idx) => {
        lines.push(`${idx + 1}. ${step}`);
      });
      if (ch.actionProtocol.socraticQuestion) {
        lines.push('');
        lines.push(`> **Socratic Reflection:** ${ch.actionProtocol.socraticQuestion}`);
      }
      lines.push('');
    }
    if (ch.culturalNotes && ch.culturalNotes.length > 0) {
      lines.push('#### Cultural & Concept Notes');
      for (const note of ch.culturalNotes) {
        lines.push(`- **${note.term}**: ${note.meaning}`);
      }
      lines.push('');
    }
    if (ch.evidencePack) {
      const ep = ch.evidencePack;
      lines.push('#### Evidence Review, Counter-Arguments & Limitations');
      const verifiedCount = (ep.sources ?? []).filter((s) => s.verifiedBySearch).length;
      if (verifiedCount > 0) {
        lines.push(`*${verifiedCount} live search-verified source(s) attached.*`);
        lines.push('');
      }
      if (Array.isArray(ep.claims) && ep.claims.length > 0) {
        lines.push('**Key Claims:**');
        for (const cl of ep.claims) {
          lines.push(
            `- [${cl.status.toUpperCase()}] **${cl.claim}** — ${cl.evidenceSummary}`
          );
        }
        lines.push('');
      }
      if (Array.isArray(ep.counterArguments) && ep.counterArguments.length > 0) {
        lines.push('**Counter-Arguments & Competing Perspectives:**');
        for (const ca of ep.counterArguments) {
          lines.push(`- ${ca}`);
        }
        lines.push('');
      }
      if (Array.isArray(ep.limitations) && ep.limitations.length > 0) {
        lines.push('**Scope & Limitations:**');
        for (const lim of ep.limitations) {
          lines.push(`- ${lim}`);
        }
        lines.push('');
      }
      if (Array.isArray(ep.sources) && ep.sources.length > 0) {
        lines.push('**Chapter Sources:**');
        const activeStyle = book.citationStyle ?? 'apa';
        ep.sources.forEach((src, sIdx) => {
          const safeUrl = sanitizeSafeHttpUrl(src.url);
          const tag = src.verifiedBySearch ? '[Verified]' : '[Reference]';
          lines.push(
            `- ${tag} ${formatCitation(src, activeStyle, sIdx + 1)}${safeUrl ? ` (${safeUrl})` : ''}`
          );
        });
        lines.push('');
      }
    }
  }

  const bibliography = compileBookBibliography(book);
  if (bibliography.length > 0) {
    const activeStyle = book.citationStyle ?? 'apa';
    const styleLabel =
      CITATION_STYLE_OPTIONS.find((s) => s.id === activeStyle)?.label ?? 'APA 7th';
    lines.push('---');
    lines.push('');
    lines.push(`## References & Bibliography (${styleLabel})`);
    lines.push('');
    bibliography.forEach((src, idx) => {
      const prefix = src.verifiedBySearch ? '[Search-Verified] ' : '';
      lines.push(`${idx + 1}. ${prefix}${formatCitation(src, activeStyle, idx + 1)}`);
    });
    lines.push('');
  }

  return lines.join('\n');
}

export function buildBookJsonArtifact(book: GeneratedBook): string {
  const sanitized = {
    id: book.id,
    title: book.title,
    subtitle: book.subtitle,
    synopsis: book.synopsis,
    language: book.language,
    genre: book.genre,
    narrativePov: book.narrativePov,
    tone: book.tone,
    formatStyle: book.formatStyle,
    literaryRegister: book.literaryRegister,
    literaryDepth: book.literaryDepth,
    themesOrMotifs: book.themesOrMotifs,
    authorName: book.cover?.authorName || 'Independent Author',
    characterCast: (book.characterCast ?? []).map((c) => ({
      name: c.name,
      gender: c.gender,
      ageGroup: c.ageGroup,
      role: c.role,
      voiceName: c.voiceName,
    })),
    chapters: book.chapters,
    citationStyle: book.citationStyle ?? 'apa',
    evidenceGroundingEnabled: Boolean(book.evidenceGroundingEnabled),
    bibliography: compileBookBibliography(book),
    culturalArtFacts: extractCulturalArtFacts(book),
    updatedAt: book.updatedAt,
  };
  return JSON.stringify(sanitized, null, 2);
}

export function buildBookHtmlArtifact(book: GeneratedBook): string {
  const author = escapeHtml(book.cover?.authorName || 'Independent Author');
  const title = escapeHtml(book.title);
  const subtitle = escapeHtml(book.subtitle || '');
  const synopsis = escapeHtml(book.synopsis || '');
  const facts = extractCulturalArtFacts(book);
  const bibliography = compileBookBibliography(book);
  const activeStyle = book.citationStyle ?? 'apa';
  const styleLabel =
    CITATION_STYLE_OPTIONS.find((s) => s.id === activeStyle)?.label ?? 'APA 7th';

  const tocHtml = book.chapters
    .map(
      (ch) =>
        `<li><a href="#chapter-${ch.chapterNumber}"><span class="num">${String(ch.chapterNumber).padStart(2, '0')}</span><span>${escapeHtml(ch.chapterTitle)}</span></a></li>`
    )
    .join('\n');

  const chaptersHtml = book.chapters
    .map((ch) => {
      const epigraphHtml = ch.epigraph?.quote?.trim()
        ? `<blockquote class="epigraph"><p>“${escapeHtml(ch.epigraph.quote)}”</p>${
            ch.epigraph.attribution?.trim()
              ? `<cite>— ${escapeHtml(ch.epigraph.attribution)}</cite>`
              : ''
          }</blockquote>`
        : '';

      const settingHtml = ch.settingCue?.trim()
        ? `<p class="setting">${escapeHtml(ch.settingCue)}</p>`
        : '';

      const sectionsHtml = ch.sections
        .map((sec) => {
          const hHtml = sec.heading?.trim()
            ? `<h3>${escapeHtml(sec.heading)}</h3>`
            : '';
          const pHtml = sec.paragraphs
            .filter((p) => p.trim())
            .map((p) => `<p>${escapeHtml(p)}</p>`)
            .join('\n');
          return `<section class="scene">${hHtml}${pHtml}</section>`;
        })
        .join('\n');

      const insightsHtml =
        Array.isArray(ch.disciplineInsights) && ch.disciplineInsights.length > 0
          ? `<section class="disciplines"><h4>5-Discipline Synthesis Matrix</h4><div class="disciplines-grid">${ch.disciplineInsights
              .map(
                (ins) => `<div class="discipline-card">
        <div class="disc-badge">${escapeHtml(ins.discipline)}</div>
        <div class="disc-title">${escapeHtml(ins.conceptName)}</div>
        ${ins.keyThinkerOrTheory ? `<div class="disc-thinker">${escapeHtml(ins.keyThinkerOrTheory)}</div>` : ''}
        <p class="disc-body">${escapeHtml(ins.explanation)}</p>
        ${ins.practicalApplication ? `<p class="disc-practice"><strong>Practice:</strong> ${escapeHtml(ins.practicalApplication)}</p>` : ''}
      </div>`
              )
              .join('')}</div></section>`
          : '';

      const caseStudyHtml = ch.caseStudy?.scenario
        ? `<aside class="case-study"><h4>Exemplary Case Study: ${escapeHtml(ch.caseStudy.title)}</h4><p>${escapeHtml(ch.caseStudy.scenario)}</p>${ch.caseStudy.interdisciplinaryAnalysis ? `<p class="case-analysis"><strong>Multi-Lens Analysis:</strong> ${escapeHtml(ch.caseStudy.interdisciplinaryAnalysis)}</p>` : ''}</aside>`
        : '';

      const protocolHtml =
        ch.actionProtocol &&
        (ch.actionProtocol.steps?.length > 0 || ch.actionProtocol.socraticQuestion)
          ? `<aside class="protocol-box"><h4>Mastery Protocol: ${escapeHtml(ch.actionProtocol.pillarTitle)}</h4>${
              ch.actionProtocol.steps?.length > 0
                ? `<ol>${ch.actionProtocol.steps.map((st) => `<li>${escapeHtml(st)}</li>`).join('')}</ol>`
                : ''
            }${
              ch.actionProtocol.socraticQuestion
                ? `<p class="socratic"><strong>Socratic Inquiry:</strong> ${escapeHtml(ch.actionProtocol.socraticQuestion)}</p>`
                : ''
            }</aside>`
          : '';

      const notesHtml =
        ch.culturalNotes && ch.culturalNotes.length > 0
          ? `<aside class="notes"><h4>Scholarly &amp; Cultural Lexicon</h4><ul>${ch.culturalNotes
              .map(
                (n) =>
                  `<li><strong>${escapeHtml(n.term)}:</strong> ${escapeHtml(n.meaning)}</li>`
              )
              .join('')}</ul></aside>`
          : '';

      const evidenceHtml = ch.evidencePack
        ? `<aside class="evidence-box">
  <div class="evidence-header">
    <h4>Evidence Review &amp; Counter-Arguments</h4>
    <span class="evidence-meta">${(ch.evidencePack.sources ?? []).filter((s) => s.verifiedBySearch).length} search-verified source(s)</span>
  </div>
  ${
    Array.isArray(ch.evidencePack.claims) && ch.evidencePack.claims.length > 0
      ? `<div class="evidence-claims">${ch.evidencePack.claims
          .map(
            (cl) => `<div class="claim-item">
        <span class="claim-status claim-${escapeHtml(cl.status)}">${escapeHtml(cl.status.toUpperCase())}</span>
        <strong>${escapeHtml(cl.claim)}</strong>
        <p>${escapeHtml(cl.evidenceSummary)}</p>
      </div>`
          )
          .join('')}</div>`
      : ''
  }
  ${
    Array.isArray(ch.evidencePack.counterArguments) &&
    ch.evidencePack.counterArguments.length > 0
      ? `<div class="evidence-sub"><strong>Counter-Arguments:</strong><ul>${ch.evidencePack.counterArguments.map((ca) => `<li>${escapeHtml(ca)}</li>`).join('')}</ul></div>`
      : ''
  }
  ${
    Array.isArray(ch.evidencePack.limitations) &&
    ch.evidencePack.limitations.length > 0
      ? `<div class="evidence-sub"><strong>Scope &amp; Limitations:</strong><ul>${ch.evidencePack.limitations.map((lim) => `<li>${escapeHtml(lim)}</li>`).join('')}</ul></div>`
      : ''
  }
  ${
    Array.isArray(ch.evidencePack.sources) && ch.evidencePack.sources.length > 0
      ? `<div class="evidence-sub"><strong>Sources:</strong><ol>${ch.evidencePack.sources
          .map((src, sIdx) => {
            const safeUrl = sanitizeSafeHttpUrl(src.url);
            const citationText = escapeHtml(formatCitation(src, activeStyle, sIdx + 1));
            const badge = src.verifiedBySearch
              ? '<span class="src-badge verified">Verified</span> '
              : '<span class="src-badge ref">Reference</span> ';
            const linkHtml = safeUrl
              ? ` <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">Open source</a>`
              : '';
            return `<li>${badge}${citationText}${linkHtml}</li>`;
          })
          .join('')}</ol></div>`
      : ''
  }
</aside>`
        : '';

      return `<article id="chapter-${ch.chapterNumber}" class="chapter">
  <div class="ch-kicker">Chapter ${ch.chapterNumber}</div>
  <h2>${escapeHtml(ch.chapterTitle)}</h2>
  ${settingHtml}
  ${epigraphHtml}
  ${sectionsHtml}
  ${insightsHtml}
  ${caseStudyHtml}
  ${protocolHtml}
  ${notesHtml}
  ${evidenceHtml}
</article>`;
    })
    .join('\n');

  const bibliographyHtml =
    bibliography.length > 0
      ? `<section id="bibliography" class="bib-section">
  <div class="bib-header">
    <h2>References &amp; Bibliography</h2>
    <span class="evidence-meta">${escapeHtml(styleLabel)} · ${bibliography.length} unique source(s)</span>
  </div>
  <ol class="bib-list">
    ${bibliography
      .map((src, idx) => {
        const safeUrl = sanitizeSafeHttpUrl(src.url);
        const badge = src.verifiedBySearch
          ? '<span class="src-badge verified">Search-Verified</span> '
          : '<span class="src-badge ref">Scholarly Ref</span> ';
        const linkHtml = safeUrl
          ? ` <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(safeUrl)}</a>`
          : '';
        return `<li>${badge}${escapeHtml(formatCitation(src, activeStyle, idx + 1))}${linkHtml}</li>`;
      })
      .join('\n    ')}
  </ol>
</section>`
      : '';

  const factsHtml =
    facts.length > 0
      ? `<section id="art-facts" class="facts-section">
  <h2>Cultural Art Facts &amp; Heritage Companion</h2>
  <div class="facts-grid">
    ${facts
      .slice(0, 24)
      .map(
        (f) => `<div class="fact-card">
      <div class="fact-cat">${escapeHtml(f.category)}</div>
      <div class="fact-title">${escapeHtml(f.title)}</div>
      <div class="fact-detail">${escapeHtml(f.detail)}</div>
    </div>`
      )
      .join('\n')}
  </div>
</section>`
      : '';

  return `<!doctype html>
<html lang="${escapeHtml(book.language === 'trilingual' ? 'om' : book.language)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — Interactive Book Artifact</title>
  <style>
    :root {
      --bg: #f8faf9;
      --surface: #ffffff;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #475569;
      --accent: #0f766e;
      --accent-soft: #f0fdfa;
    }
    html.dark {
      --bg: #091311;
      --surface: #0f1c19;
      --border: #1e332d;
      --text: #e2e8f0;
      --muted: #94a3b8;
      --accent: #2dd4bf;
      --accent-soft: #112a25;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: Georgia, "Noto Serif Ethiopic", Cambria, serif;
      line-height: 1.75;
    }
    .topbar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 24px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      font-family: system-ui, -apple-system, sans-serif;
    }
    .topbar-title { font-weight: 700; font-size: 14px; }
    .topbar-meta { font-size: 12px; color: var(--muted); }
    .btn {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      padding: 6px 12px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn:hover { border-color: var(--accent); color: var(--accent); }
    .layout {
      max-width: 1120px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: 260px minmax(0, 1fr);
      gap: 32px;
      padding: 28px 24px 64px;
    }
    @media (max-width: 820px) {
      .layout { grid-template-columns: 1fr; }
      .toc { position: static !important; }
    }
    .toc {
      position: sticky;
      top: 68px;
      align-self: start;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 16px;
      font-family: system-ui, -apple-system, sans-serif;
    }
    .toc h3 {
      margin: 0 0 12px;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
    }
    .toc ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; }
    .toc a {
      display: flex;
      gap: 8px;
      text-decoration: none;
      color: var(--text);
      font-size: 12px;
      padding: 4px 6px;
      border-radius: 6px;
    }
    .toc a:hover { background: var(--accent-soft); color: var(--accent); }
    .toc .num { font-family: ui-monospace, monospace; color: var(--accent); }
    .manuscript {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 40px 44px;
    }
    @media (max-width: 640px) {
      .manuscript { padding: 24px 20px; }
    }
    .hero { border-bottom: 1px solid var(--border); padding-bottom: 28px; margin-bottom: 32px; }
    .hero-kicker {
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: var(--accent);
      font-weight: 700;
    }
    .hero h1 { font-size: 32px; line-height: 1.2; margin: 8px 0 10px; }
    .hero .subtitle { font-style: italic; color: var(--muted); font-size: 17px; margin: 0 0 12px; }
    .hero .author { font-family: system-ui, sans-serif; font-size: 13px; color: var(--muted); }
    .hero .synopsis { margin-top: 18px; font-size: 15px; color: var(--muted); }
    .chapter { padding: 24px 0 36px; border-bottom: 1px solid var(--border); }
    .chapter:last-of-type { border-bottom: none; }
    .ch-kicker {
      font-family: system-ui, sans-serif;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--accent);
    }
    .chapter h2 { font-size: 24px; margin: 6px 0 10px; }
    .setting { font-family: system-ui, sans-serif; font-size: 12px; color: var(--muted); font-style: italic; margin: 0 0 16px; }
    .epigraph {
      margin: 16px 0 24px;
      padding: 12px 18px;
      border-left: 3px solid var(--accent);
      background: var(--accent-soft);
      border-radius: 0 8px 8px 0;
    }
    .epigraph p { margin: 0 0 4px; font-style: italic; }
    .epigraph cite { font-family: system-ui, sans-serif; font-size: 12px; color: var(--muted); }
    .scene h3 { font-family: system-ui, sans-serif; font-size: 15px; margin: 22px 0 10px; color: var(--accent); }
    .scene p { margin: 0 0 14px; font-size: 16px; text-align: justify; }
    .notes {
      margin-top: 22px;
      padding: 14px 18px;
      border: 1px solid var(--border);
      border-radius: 8px;
      font-family: system-ui, sans-serif;
      font-size: 13px;
    }
    .notes h4 { margin: 0 0 8px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); }
    .notes ul { margin: 0; padding-left: 18px; }
    .disciplines { margin-top: 24px; font-family: system-ui, sans-serif; }
    .disciplines h4 { margin: 0 0 12px; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--accent); }
    .disciplines-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
    .discipline-card { border: 1px solid var(--border); border-radius: 8px; padding: 12px 14px; background: var(--bg); }
    .disc-badge { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.07em; color: var(--accent); }
    .disc-title { font-size: 14px; font-weight: 700; margin: 4px 0 2px; }
    .disc-thinker { font-size: 11px; color: var(--muted); font-style: italic; margin-bottom: 6px; }
    .disc-body { font-size: 13px; margin: 0 0 6px; line-height: 1.5; }
    .disc-practice { font-size: 12px; margin: 0; color: var(--muted); line-height: 1.45; }
    .case-study { margin-top: 22px; padding: 14px 18px; border-left: 3px solid var(--accent); background: var(--bg); border-radius: 0 8px 8px 0; font-family: system-ui, sans-serif; font-size: 13.5px; }
    .case-study h4 { margin: 0 0 8px; font-size: 13px; color: var(--accent); }
    .case-study p { margin: 0 0 8px; line-height: 1.55; }
    .protocol-box { margin-top: 20px; padding: 14px 18px; border: 1px solid var(--accent); background: var(--accent-soft); border-radius: 8px; font-family: system-ui, sans-serif; font-size: 13.5px; }
    .protocol-box h4 { margin: 0 0 8px; font-size: 13px; color: var(--accent); }
    .protocol-box ol { margin: 0 0 10px; padding-left: 20px; }
    .protocol-box li { margin-bottom: 4px; }
    .protocol-box .socratic { margin: 0; font-style: italic; }
    .facts-section { margin-top: 36px; padding-top: 28px; border-top: 1px solid var(--border); font-family: system-ui, sans-serif; }
    .facts-section h2 { font-size: 18px; margin: 0 0 16px; }
    .facts-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
    .fact-card { border: 1px solid var(--border); border-radius: 8px; padding: 12px; background: var(--bg); }
    .fact-cat { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--accent); }
    .fact-title { font-size: 13px; font-weight: 700; margin: 4px 0; }
    .fact-detail { font-size: 12px; color: var(--muted); line-height: 1.5; }
    .evidence-box { margin-top: 22px; padding: 14px 18px; border: 1px solid var(--border); border-left: 3px solid var(--accent); border-radius: 8px; background: var(--bg); font-family: system-ui, -apple-system, sans-serif; font-size: 13px; }
    .evidence-header, .bib-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
    .evidence-header h4 { margin: 0; font-size: 12.5px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--accent); }
    .evidence-meta { font-size: 11px; color: var(--muted); font-family: ui-monospace, monospace; }
    .evidence-claims { display: grid; gap: 8px; margin-bottom: 10px; }
    .claim-item { padding: 8px 10px; border: 1px solid var(--border); border-radius: 6px; background: var(--surface); }
    .claim-item p { margin: 4px 0 0; font-size: 12.5px; color: var(--muted); line-height: 1.5; }
    .claim-status { display: inline-block; font-size: 10px; font-weight: 700; padding: 1px 6px; border-radius: 4px; margin-right: 6px; }
    .claim-supported { background: #ccfbf1; color: #115e59; }
    .claim-contested { background: #fef3c7; color: #92400e; }
    .claim-conceptual { background: #e2e8f0; color: #334155; }
    .evidence-sub { margin-top: 10px; font-size: 12.5px; }
    .evidence-sub ul, .evidence-sub ol { margin: 4px 0 0; padding-left: 18px; }
    .evidence-sub li { margin-bottom: 4px; line-height: 1.5; }
    .src-badge { display: inline-block; font-size: 10px; font-weight: 700; padding: 1px 5px; border-radius: 4px; }
    .src-badge.verified { background: #ccfbf1; color: #115e59; }
    .src-badge.ref { background: #e2e8f0; color: #334155; }
    .bib-section { margin-top: 36px; padding-top: 28px; border-top: 2px solid var(--border); font-family: system-ui, -apple-system, sans-serif; }
    .bib-section h2 { font-size: 20px; margin: 0; }
    .bib-list { padding-left: 22px; margin: 12px 0 0; display: grid; gap: 10px; font-size: 13px; line-height: 1.6; }
    .bib-list a, .evidence-sub a { color: var(--accent); text-decoration: underline; word-break: break-all; }
  </style>
</head>
<body>
  <header class="topbar">
    <div>
      <div class="topbar-title">${title}</div>
      <div class="topbar-meta">${escapeHtml(book.genre)} · ${book.chapters.length} chapters</div>
    </div>
    <div style="display:flex;gap:8px;">
      <button class="btn" onclick="document.documentElement.classList.toggle('dark')">Toggle Theme</button>
      <button class="btn" onclick="window.print()">Print</button>
    </div>
  </header>
  <div class="layout">
    <nav class="toc" aria-label="Table of contents">
      <h3>Contents</h3>
      <ul>
        ${tocHtml}
        ${bibliography.length > 0 ? '<li><a href="#bibliography"><span class="num">§</span><span>References &amp; Bibliography</span></a></li>' : ''}
        ${facts.length > 0 ? '<li><a href="#art-facts"><span class="num">★</span><span>Art &amp; Cultural Facts</span></a></li>' : ''}
      </ul>
    </nav>
    <main class="manuscript">
      <div class="hero">
        <div class="hero-kicker">${escapeHtml(book.genre)} · ${escapeHtml(book.language.toUpperCase())}</div>
        <h1>${title}</h1>
        ${subtitle ? `<p class="subtitle">${subtitle}</p>` : ''}
        <div class="author">By ${author}</div>
        ${synopsis ? `<p class="synopsis">${synopsis}</p>` : ''}
      </div>
      ${chaptersHtml}
      ${bibliographyHtml}
      ${factsHtml}
    </main>
  </div>
</body>
</html>`;
}
