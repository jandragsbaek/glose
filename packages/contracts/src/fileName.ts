import { trimEndWhere } from "./trim.ts";

const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001F]/gu;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/iu;
const MAX_LENGTH = 120;

export const toFileName = (raw: string): string => {
  let name = raw
    .normalize("NFC")
    .replaceAll(FORBIDDEN, " ")
    .replaceAll(/\s+/gu, " ")
    .trim()
    .replace(/^\.+/u, "");
  if (name.length > MAX_LENGTH) name = name.slice(0, MAX_LENGTH);
  name = trimEndWhere(name, (char) => char === "." || char === " ");
  return RESERVED.test(name) ? `${name}_` : name;
};

export const isFileName = (id: string): boolean => id.length > 0 && toFileName(id) === id;

export const fileNameKey = (name: string): string => name.normalize("NFC").toLowerCase();

export const sameFileName = (a: string, b: string): boolean => fileNameKey(a) === fileNameKey(b);
