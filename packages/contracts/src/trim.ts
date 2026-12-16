export const trimEndWhere = (text: string, cut: (char: string) => boolean): string => {
  let end = text.length;
  while (end > 0 && cut(text.charAt(end - 1))) end--;
  return text.slice(0, end);
};

export const trimWhere = (text: string, cut: (char: string) => boolean): string => {
  const kept = trimEndWhere(text, cut);
  let start = 0;
  while (start < kept.length && cut(kept.charAt(start))) start++;
  return kept.slice(start);
};

export const isSpace = (char: string): boolean => char !== "" && char.trim() === "";
