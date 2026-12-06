/** Punctuation that may open a word and is skipped over to reach its first letter, e.g. "(karachi)" or "\"premium\"". */
const LEADING_PUNCTUATION = new Set(['(', '[', '{', '"', "'", '“', '‘', '«', '‹', '-', '/', '&', '#', '*', '.', ',']);

/** True for characters that have an upper/lower case form (Latin, Greek, Cyrillic, …). Avoids `\p{L}` regexes, which not every JS engine we ship on supports. */
function isCased(ch: string): boolean {
  return ch.toLowerCase() !== ch.toUpperCase();
}

/**
 * Capitalizes the first letter of every whitespace-separated word that is
 * entirely lower case. A word with any capital letter in it ("iPad", "ABC",
 * "McDonald", "eBay") is left exactly as typed (L-03), and no letter is ever lowered.
 *
 * - `"iPad case"` → `"iPad Case"`
 * - `"metriqo trading"` → `"Metriqo Trading"`
 * - `"shop 12, main road, karachi"` → `"Shop 12, Main Road, Karachi"`
 * - `"(karachi)"` → `"(Karachi)"` — leading punctuation is skipped
 * - `"12th street"` → `"12th Street"` — a word starting with a digit is left alone
 *
 * Display-only: applied when assembling invoice PDF data, never to stored
 * data, forms or app screens. Null/undefined/empty input is returned unchanged.
 */
export function capitalizeWords<T extends string | null | undefined>(value: T): T {
  if (!value) return value;
  // Split keeping the whitespace runs, so spacing and newlines survive exactly as typed.
  return (value as string)
    .split(/(\s+)/)
    .map((part) => (/^\s*$/.test(part) || hasUpperCase(part) ? part : capitalizeWord(part)))
    .join('') as T;
}

/** True when the word already has a capital letter somewhere, e.g. "iPad", "McDonald", "ABC". */
function hasUpperCase(word: string): boolean {
  for (const ch of word) {
    if (isCased(ch) && ch !== ch.toLowerCase()) return true;
  }
  return false;
}

/** Capitalizes the first cased letter of an all-lower-case word, after any leading punctuation. */
function capitalizeWord(word: string): string {
  let result = '';
  let atWordStart = true;
  for (const ch of word) {
    if (atWordStart && isCased(ch)) {
      const upper = ch.toUpperCase();
      // Skip expansions like "ß" → "SS" so a character never turns into two.
      result += upper.length === ch.length ? upper : ch;
      atWordStart = false;
      continue;
    } else if (atWordStart && !LEADING_PUNCTUATION.has(ch)) {
      // A digit or an uncased script (e.g. Urdu) starts the word as-is.
      atWordStart = false;
    }
    result += ch;
  }
  return result;
}
