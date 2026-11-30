import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { webUrl } from "../research/WebPages.ts";

const ADDRESS_IN_TEXT = /https?:\/\/[^\s<>"'`]+/giu;

const count = (text: string, mark: string) => text.split(mark).length - 1;

const trailsAddress = (address: string, last: string) => {
  if (".,;:!?'\"".includes(last)) return true;
  if (last === ")") return count(address, ")") > count(address, "(");
  if (last === "]") return count(address, "]") > count(address, "[");
  return false;
};

export const trimAddress = (raw: string): string => {
  let address = raw;
  for (;;) {
    const last = address.at(-1);
    if (last === undefined) return address;
    if (!trailsAddress(address, last)) return address;
    address = address.slice(0, -1);
  }
};

const addressesInText = (text: string): ReadonlyArray<string> =>
  Array.from(text.matchAll(ADDRESS_IN_TEXT), (match) => trimAddress(match[0]));

const SearchSources = Schema.Struct({
  type: Schema.Literal("web_search_call"),
  action: Schema.Struct({
    sources: Schema.optionalKey(
      Schema.Array(Schema.Struct({ url: Schema.optionalKey(Schema.String) })),
    ),
  }),
});
const decodeSearchSources = Schema.decodeUnknownOption(SearchSources);

const UserText = Schema.Struct({
  type: Schema.Literal("message"),
  role: Schema.Literal("user"),
  content: Schema.Union([
    Schema.String,
    Schema.Array(Schema.Struct({ text: Schema.optionalKey(Schema.String) })),
  ]),
});
const decodeUserText = Schema.decodeUnknownOption(UserText);

export const addressesOf = (item: unknown): ReadonlyArray<string> => {
  const search = Option.getOrUndefined(decodeSearchSources(item));
  if (search !== undefined) {
    return (search.action.sources ?? []).flatMap((source) =>
      source.url === undefined ? [] : [source.url],
    );
  }
  const user = Option.getOrUndefined(decodeUserText(item));
  if (user === undefined) return [];
  const text =
    typeof user.content === "string"
      ? user.content
      : user.content.map((part) => part.text ?? "").join("\n");
  return addressesInText(text);
};

export const knownAddresses = (items: ReadonlyArray<unknown>): Set<string> => {
  const known = new Set<string>();
  addKnown(known, items);
  return known;
};

export const addKnown = (known: Set<string>, items: ReadonlyArray<unknown>): void => {
  for (const item of items) {
    for (const address of addressesOf(item)) {
      const href = webUrl(address)?.href;
      if (href !== undefined) known.add(href);
    }
  }
};

export const addAddress = (known: Set<string>, url: string): void => {
  const href = webUrl(url)?.href;
  if (href !== undefined) known.add(href);
};

export const isKnown = (known: ReadonlySet<string>, url: string): boolean => {
  const href = webUrl(url)?.href;
  return href !== undefined && known.has(href);
};
