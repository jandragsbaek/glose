import {
  type GraphNode,
  linkKey,
  type ResolvedReference,
  type WritingProject,
  WritingReview,
} from "@glose/contracts";
import * as Schema from "effect/Schema";

import { strictObject } from "../chatgpt/structured.ts";

const NOTE_CHARS = 600;
const MAX_NOTES = 250;

export const REVIEW_INSTRUCTIONS = `You help a person who writes a blog post in their own words, using the Notes in their Graph (a personal knowledge base of Notes made from books they read). Every Note has a Source.

You never write, rewrite, shorten or continue their prose. You give no example sentences and no new wording. You only point at their text, at their Notes, and ask questions.

Read the post. A Reference in it looks like [[Note title]] or [[Note title]]{p. 64}; it cites that Note. A sentence with a Markdown link to a web page, [words](https://…) or <https://…>, has its source: do not list it under claims.

Return three lists:
- claims: sentences that state a fact, number or idea from a Source (research, a statistic, a book's thesis) but have no Reference. Do not flag the writer's own opinions or experiences. At most 6.
- suggestions: Notes from the list that support, extend or argue against a passage that does not cite them yet. Use the exact Note title from the list as noteId. At most 6, the most useful first.
- questions: questions about the argument that the writer should answer before publishing: a gap, an unclear claim, a missing counter-argument, an ending that does not land. At most 4.

For each item, excerpt is a short phrase copied exactly, character for character, from the post (at most 12 words), so the app can find it. For a question about the whole post, excerpt is null.
Each reason and question is one short sentence, at most 25 words, in the language of the post.`;

export const REVIEW_SCHEMA = strictObject({
  claims: {
    type: "array",
    items: strictObject({ excerpt: { type: "string" }, reason: { type: "string" } }),
  },
  suggestions: {
    type: "array",
    items: strictObject({
      excerpt: { type: "string" },
      noteId: { type: "string" },
      reason: { type: "string" },
    }),
  },
  questions: {
    type: "array",
    items: strictObject({
      excerpt: { type: ["string", "null"] },
      question: { type: "string" },
    }),
  },
});

export const decodeReview = Schema.decodeUnknownEffect(Schema.fromJsonString(WritingReview));

export interface ReviewContext {
  readonly project: WritingProject;
  readonly notes: ReadonlyArray<GraphNode>;
  readonly cited: ReadonlySet<string>;
}

export const reviewNotes = (
  nodes: ReadonlyArray<GraphNode>,
  references: ReadonlyArray<ResolvedReference>,
) => {
  const citedSources = new Set(
    references.flatMap((reference) =>
      reference.source === null ? [] : [linkKey(reference.source.id)],
    ),
  );
  return nodes
    .filter((node) => node.kind === "note")
    .sort(
      (a, b) =>
        Number(citedSources.has(linkKey(b.sourceId ?? ""))) -
        Number(citedSources.has(linkKey(a.sourceId ?? ""))),
    )
    .slice(0, MAX_NOTES);
};

export const reviewInput = (project: WritingProject, notes: ReadonlyArray<GraphNode>) =>
  [
    `=== The post: ${project.title} (language: ${project.language}) ===`,
    project.body,
    "",
    "=== Notes in the Graph ===",
    ...notes.map(
      (node) =>
        `--- ${node.id} ---\n${
          node.body.length > NOTE_CHARS ? `${node.body.slice(0, NOTE_CHARS)} […]` : node.body
        }`,
    ),
  ].join("\n");

export const keptReview = (answer: WritingReview, { project, notes, cited }: ReviewContext) => {
  const noteIds = new Map(notes.map((node) => [linkKey(node.id), node.id]));
  const found = (excerpt: string) => excerpt.trim() !== "" && project.body.includes(excerpt);
  return {
    claims: answer.claims.filter((claim) => found(claim.excerpt)),
    suggestions: answer.suggestions.flatMap((suggestion) => {
      const noteId = noteIds.get(linkKey(suggestion.noteId));
      return noteId === undefined || cited.has(linkKey(noteId)) || !found(suggestion.excerpt)
        ? []
        : [{ ...suggestion, noteId }];
    }),
    questions: answer.questions.map((question) => ({
      ...question,
      excerpt: question.excerpt !== null && found(question.excerpt) ? question.excerpt : null,
    })),
  };
};
