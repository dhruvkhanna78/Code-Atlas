import type { AskLanguage } from '@code-atlas/shared';

const DEVANAGARI_RE = /[\u0900-\u097F]/;

const STRONG_HINGLISH_MARKERS = new Set([
  'batao', 'bataiye', 'samjhao', 'samjhaiye', 'kaise', 'kya', 'kyu', 'kyun',
  'kahan', 'kaha', 'kaun', 'kisko', 'uska', 'iska', 'iske', 'isme', 'ismein',
  'chalta', 'chalti', 'karna', 'karega', 'karegi', 'hota', 'hoti', 'nahi', 'nahin',
]);

const HINGLISH_WORDS = new Set([
  'hai', 'hain', 'mein', 'me', 'ka', 'ki', 'ke', 'ko', 'se', 'par', 'pe',
  'aur', 'ya', 'yeh', 'ye', 'woh', 'wo', 'bhi', 'toh', 'to', 'kuch', 'sab',
  'file', 'code', 'function', 'wala', 'wali', 'wale', 'dikhao', 'dekh',
]);

export function detectLanguage(
  question: string,
  requested?: AskLanguage,
): AskLanguage {
  if (requested === 'en' || requested === 'hi' || requested === 'hinglish') {
    return requested;
  }

  if (DEVANAGARI_RE.test(question)) {
    return 'hi';
  }

  const tokens = question
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);

  let strongHits = 0;
  let weakHits = 0;
  for (const token of tokens) {
    if (STRONG_HINGLISH_MARKERS.has(token)) {
      strongHits += 1;
    } else if (HINGLISH_WORDS.has(token)) {
      weakHits += 1;
    }
  }

  if (strongHits >= 1 && (strongHits + weakHits >= 2 || tokens.length <= 5)) {
    return 'hinglish';
  }
  if (strongHits >= 2) {
    return 'hinglish';
  }

  return 'en';
}

export function getLanguageInstruction(language: AskLanguage): string {
  switch (language) {
    case 'hi':
      return 'Respond in clear, natural Hindi (Devanagari script). Keep code identifiers, file paths, and line numbers exact in English.';
    case 'hinglish':
      return 'Respond in clear, natural Hinglish (Hindi written in Roman script mixed with English technical terms). Keep code identifiers, file paths, and line numbers exact.';
    case 'en':
    default:
      return 'Respond clearly and concisely in English.';
  }
}
