import { useAtomValue } from "@effect/atom-react";
import { linkKey } from "@glose/contracts";
import { Link } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { type ReactNode, useId } from "react";

import { type AiScope, type Block, type Inline, parseNoteText } from "../graph/noteText.ts";
import { useT } from "../i18n/I18n.tsx";
import { graphAtom } from "../state/vault.ts";
import { CodeBlock } from "./CodeBlock.tsx";

export type WikilinkPart = Extract<Inline, { readonly kind: "link" }>;

export function NoteText({
  markdown,
  aiText,
  renderLink,
}: {
  readonly markdown: string;
  readonly aiText: boolean;
  readonly renderLink: (part: WikilinkPart) => ReactNode;
}) {
  const inline = (parts: ReadonlyArray<Inline>) =>
    parts.map((part) => inlinePart(part, renderLink));
  const render = (block: Block): ReactNode => {
    if (block.kind === "paragraph") return <p key={block.at}>{inline(block.inlines)}</p>;
    if (block.kind === "list") {
      return (
        <ul key={block.at}>
          {block.items.map((item) => (
            <li key={item.at}>{inline(item.inlines)}</li>
          ))}
        </ul>
      );
    }
    if (block.kind === "heading") {
      const Tag = headingTag(block.level);
      return (
        <Tag key={block.at} className="graph__heading">
          {inline(block.inlines)}
        </Tag>
      );
    }
    if (block.kind === "code") {
      return <CodeBlock key={block.at} lang={block.lang} text={block.text} />;
    }
    return (
      <AiText key={block.at} scope={block.scope} count={block.blocks.length}>
        {block.heading === null ? null : render(block.heading)}
        {block.blocks.map(render)}
      </AiText>
    );
  };
  return <div className="graph__text">{parseNoteText(markdown, aiText).map(render)}</div>;
}

const inlinePart = (part: Inline, renderLink: (part: WikilinkPart) => ReactNode): ReactNode => {
  if (part.kind === "text") return part.text;
  if (part.kind === "note") {
    return (
      <sup key={part.at} className="note-ref">
        {part.label}
      </sup>
    );
  }
  if (part.kind === "code") {
    return (
      <code key={part.at} className="note-code">
        {part.text}
      </code>
    );
  }
  return renderLink(part);
};

const headingTag = (level: number) => {
  if (level === 1) return "h4";
  return level === 2 ? "h5" : "h6";
};

export function AiText({
  scope,
  count = 1,
  marked = true,
  note,
  action,
  children,
}: {
  readonly scope: AiScope | "card" | "title";
  readonly count?: number;
  readonly marked?: boolean;
  readonly note?: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  const t = useT();
  const glossId = useId();
  const gloss = (
    <p className="ai-text__gloss" id={glossId}>
      {scope === "paragraphs" ? t.aiText.paragraphs(count) : t.aiText[scope]}
      {note === undefined ? null : ` · ${note}`}
    </p>
  );
  const head =
    action === undefined ? (
      gloss
    ) : (
      <div className="ai-text__head">
        {gloss}
        {action}
      </div>
    );
  return (
    <div
      className={marked ? "ai-text" : undefined}
      data-scope={marked ? scope : undefined}
      role={marked ? "group" : undefined}
      aria-labelledby={marked ? glossId : undefined}
    >
      {marked ? head : null}
      {children}
    </div>
  );
}

export function MissingLink({ name, label }: { readonly name: string; readonly label: string }) {
  const t = useT();
  const view = AsyncResult.getOrElse(useAtomValue(graphAtom), () => null);
  const passage = view?.passages?.find((other) => linkKey(other.id) === linkKey(name));
  if (passage !== undefined) {
    return (
      <Link
        to="/sources/$sourceId"
        params={{ sourceId: passage.source }}
        search={{ passages: 1 }}
        className="graph__wikilink"
        title={t.passages.openPassage}
      >
        {label}
      </Link>
    );
  }
  return (
    <span className="graph__wikilink graph__wikilink--missing" title={t.graph.missingLink(name)}>
      {label}
    </span>
  );
}
