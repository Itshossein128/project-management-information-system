const ARABIC_SCRIPT_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LETTER_RE = /\p{L}/u;

/**
 * Extract clean avatar initials:
 * - Single initial for Persian/Arabic script (prevents unintended joined ligatures)
 * - Up to two uppercase initials for Latin/other scripts
 * - null when display name is phone/numeric so an icon fallback is shown instead
 */
export function getUserAvatarInitials(name: string): string | null {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((part) => LETTER_RE.test(part));
  if (words.length === 0) return null;
  const firstLetter = Array.from(words[0]).find((ch) => LETTER_RE.test(ch));
  if (!firstLetter) return null;
  if (ARABIC_SCRIPT_RE.test(firstLetter)) {
    return firstLetter;
  }
  const secondLetter =
    words.length > 1
      ? Array.from(words[words.length - 1]).find((ch) => LETTER_RE.test(ch))
      : undefined;
  return `${firstLetter}${secondLetter ?? ""}`.toUpperCase();
}
