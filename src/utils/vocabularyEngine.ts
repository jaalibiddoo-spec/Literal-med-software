import type { SupportedLanguage } from '../types/studio';
import {
  analyzeOromoWord,
  buildPhoneticText,
  detectLanguage,
} from './languageEngine';

export interface FlashcardItem {
  id: string;
  word: string;
  language: SupportedLanguage;
  syllables: string[];
  phonetic: string;
  hints: string[];
  contextSentence: string;
  frequency: number;
}

const COMMON_IGNORE = new Set([
  'fi', 'kan', 'akka', 'irra', 'keessa', 'the', 'and', 'for', 'with', 'that',
  'this', 'from', 'are', 'was', 'were', 'have', 'into', 'your', 'isaa', 'kun',
  'sun', 'yoo', 'ykn', 'ani', 'ati', 'nuti', 'isin', 'isaan', 'malee', 'garuu',
]);

export function extractVocabularyFlashcards(
  paragraphs: Array<{ heading?: string; text: string }>,
  maxCards = 18
): FlashcardItem[] {
  const stats = new Map<
    string,
    {
      display: string;
      count: number;
      sentence: string;
      lang: SupportedLanguage;
    }
  >();

  for (const para of paragraphs) {
    const sentences = para.text
      .split(/(?<=[.!?።፧])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const sentence of sentences) {
      const sentenceLang = detectLanguage(sentence).language;
      const tokens = sentence.split(/\s+/).filter(Boolean);
      for (const raw of tokens) {
        const cleaned = raw.replace(/^[^\p{L}]+|[^\p{L}']+$/gu, '');
        if (cleaned.length < 4) continue;
        const lower = cleaned.toLowerCase();
        if (COMMON_IGNORE.has(lower)) continue;

        const existing = stats.get(lower);
        if (existing) {
          existing.count += 1;
        } else {
          stats.set(lower, {
            display: cleaned,
            count: 1,
            sentence,
            lang: /[\u1200-\u137F]/.test(cleaned)
              ? sentenceLang === 'ti'
                ? 'ti'
                : 'am'
              : sentenceLang === 'en'
                ? 'en'
                : sentenceLang,
          });
        }
      }
    }
  }

  const scored = Array.from(stats.entries())
    .map(([key, item]) => {
      const isEthiopic = /[\u1200-\u137F]/.test(item.display);
      const oromoAnalysis = !isEthiopic && item.lang !== 'en'
        ? analyzeOromoWord(item.display)
        : null;
      const featureBonus = (oromoAnalysis?.features.length ?? 0) * 2 + (isEthiopic ? 2 : 0);
      return {
        key,
        item,
        oromoAnalysis,
        score: item.count + featureBonus + Math.min(3, item.display.length / 4),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCards);

  return scored.map(({ key, item, oromoAnalysis }) => ({
    id: `fc_${key}`,
    word: item.display,
    language: item.lang,
    syllables: oromoAnalysis?.syllables ?? [item.display],
    phonetic: buildPhoneticText(item.display, item.lang),
    hints:
      oromoAnalysis && oromoAnalysis.features.length > 0
        ? oromoAnalysis.features.map((f) => `${f.token}: ${f.hint}`)
        : item.lang === 'am' || item.lang === 'ti'
          ? ['Ethiopic Fidel syllable script']
          : ['Standard pronunciation'],
    contextSentence: item.sentence,
    frequency: item.count,
  }));
}
