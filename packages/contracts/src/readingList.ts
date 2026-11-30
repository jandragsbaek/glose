import * as Schema from "effect/Schema";

export const READING_LISTS_FOLDER = "Reading lists";

export const ReadingPlace = Schema.Literals(["start", "core", "deeper"]);
export type ReadingPlace = typeof ReadingPlace.Type;

export const READING_PLACES: ReadonlyArray<ReadingPlace> = ["start", "core", "deeper"];

export const Reading = Schema.Struct({
  source: Schema.String,
  place: ReadingPlace,
  minutes: Schema.Int,
});
export type Reading = typeof Reading.Type;

export const ReadingList = Schema.Struct({
  id: Schema.String,
  question: Schema.String,
  known: Schema.String,
  readings: Schema.Array(Reading),
  from: Schema.NullOr(Schema.String),
  modified: Schema.Number,
});
export type ReadingList = typeof ReadingList.Type;

const Words = Schema.Trim.pipe(Schema.check(Schema.isNonEmpty()));

export const CreateReadingList = Schema.Struct({
  question: Words,
  known: Schema.Trim,
  from: Schema.optionalKey(Schema.NullOr(Schema.String)),
});
export type CreateReadingList = typeof CreateReadingList.Type;

export const ReadingListRef = Schema.Struct({ id: Schema.String });

export const ReadingPageDecision = Schema.Struct({ list: Schema.String, page: Schema.String });

export const FindMorePages = Schema.Struct({ list: Schema.String, text: Schema.Trim });

export class ReadingListNotFound extends Schema.TaggedError<ReadingListNotFound>()(
  "ReadingListNotFound",
  { id: Schema.String },
) {}

const WORDS_A_MINUTE = 220;

export const readingMinutes = (text: string): number => {
  const words = text.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  return Math.max(1, Math.ceil(words / WORDS_A_MINUTE));
};

const placeRank = (place: ReadingPlace) => READING_PLACES.indexOf(place);

export const inRouteOrder = (readings: ReadonlyArray<Reading>): ReadonlyArray<Reading> =>
  readings
    .map((reading, index) => ({ reading, index }))
    .sort((a, b) => {
      const byPlace = placeRank(a.reading.place) - placeRank(b.reading.place);
      return byPlace === 0 ? a.index - b.index : byPlace;
    })
    .map(({ reading }) => reading);
