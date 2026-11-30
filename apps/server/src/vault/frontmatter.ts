import {
  localDay,
  type NoteProperty,
  type PropertyKind,
  type PropertyValue,
  propertyKind,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import * as Yaml from "yaml";

import { writeFileAtomic } from "../storage.ts";

import { FRONTMATTER } from "./sourceFile.ts";

const fieldsOf = (markdown: string | null) => {
  if (markdown === null) return null;
  const match = FRONTMATTER.exec(markdown.replaceAll(/\r\n?/gu, "\n"));
  if (match === null) return null;
  const document = Yaml.parseDocument(match[1] ?? "");
  return document.errors.length === 0 && Yaml.isMap(document.contents) ? document.contents : null;
};

const keyOf = (pair: Yaml.Pair): unknown => (Yaml.isScalar(pair.key) ? pair.key.value : pair.key);

export interface Keeping {
  readonly owned: ReadonlySet<string>;
  readonly today: string;
  readonly created: boolean;
}

export const keepOtherFields = (
  previous: string | null,
  rendered: string,
  { owned, today, created }: Keeping,
): string => {
  const match = FRONTMATTER.exec(rendered);
  if (match === null) return rendered;
  const document = Yaml.parseDocument(match[1] ?? "");
  const before = fieldsOf(previous);
  if (created) {
    const kept = before?.get("created", true);
    if (kept !== undefined) document.set("created", kept);
    else if (previous === null) document.set("created", today);
  }
  document.set("updated", today);
  for (const pair of before?.items ?? []) {
    const key = keyOf(pair);
    if (typeof key !== "string" || owned.has(key) || document.has(key)) continue;
    document.set(key, pair.value);
  }
  return `---\n${document.toString()}---\n${match[2] ?? ""}`;
};

export interface FieldsWrite {
  readonly file: string;
  readonly rendered: string;
  readonly owned: ReadonlySet<string>;
  readonly created: boolean;
  readonly from?: string;
}

export const writeKeepingFields = Effect.fn("writeKeepingFields")(function* (
  fs: FileSystem.FileSystem,
  { file, rendered, owned, created, from = file }: FieldsWrite,
) {
  const previous = (yield* fs.exists(from)) ? yield* fs.readFileString(from) : null;
  const today = localDay(yield* Clock.currentTimeMillis);
  yield* writeFileAtomic(fs, file, keepOtherFields(previous, rendered, { owned, today, created }));
});

const asText = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value);
  }
  if (typeof value === "symbol" || typeof value === "function") return value.toString();
  return JSON.stringify(value);
};

const isTextList = (value: unknown): value is ReadonlyArray<string> =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const asValue = (value: unknown, kind: PropertyKind): PropertyValue => {
  if (kind === "list" && isTextList(value)) return value;
  const scalar = typeof value === "number" || typeof value === "boolean";
  if ((kind === "number" || kind === "checkbox") && scalar) return value;
  return asText(value);
};

export const propertiesOf = (
  frontmatter: unknown,
  locked: ReadonlySet<string>,
): ReadonlyArray<NoteProperty> =>
  typeof frontmatter === "object" && frontmatter !== null && !Array.isArray(frontmatter)
    ? Object.entries(frontmatter).map(([key, value]) => {
        const kind = propertyKind(value);
        return { key, kind, value: asValue(value, kind), locked: locked.has(key) };
      })
    : [];
