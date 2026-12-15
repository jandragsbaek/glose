import {
  bibliographyEntry,
  citedSources,
  type CitationStyle,
  noteCitation,
  opensAsLink,
  type ResolvedReference,
  shortCitation,
  sourcesHeading,
  type WritingProjectFields,
} from "@glose/contracts";
import type { ReactNode } from "react";

import {
  citationParts,
  type ProofBlock,
  type ProofInline,
  type ProofLink,
  proofBlocks,
} from "../domain/writing.ts";
import { useT } from "../i18n/I18n.tsx";

export function Citation({ text }: { readonly text: string }) {
  return (
    <>
      {citationParts(text).map((part) =>
        part.italic ? (
          <i key={`i:${part.text}`}>{part.text}</i>
        ) : (
          <span key={`t:${part.text}`}>{part.text}</span>
        ),
      )}
    </>
  );
}

interface ProofView {
  readonly inline: boolean;
  readonly style: CitationStyle;
  readonly referenceForm: WritingProjectFields["referenceForm"];
}

const citationOf = (reference: ResolvedReference) =>
  reference.source === null ? reference.target : noteCitation(reference.source, reference.page);

const renderText = (part: Extract<ProofInline, { kind: "text" }>): ReactNode => {
  const text = part.em ? <em>{part.text}</em> : part.text;
  return part.strong ? <strong key={part.at}>{text}</strong> : <span key={part.at}>{text}</span>;
};

const renderInline = (
  view: ProofView,
  part: ProofInline,
  previous: ProofInline | undefined,
): ReactNode => {
  if (part.kind === "text") return renderText(part);
  const { reference } = part;
  const flagged = reference.problems.length > 0;
  if (view.inline) {
    return (
      <span key={part.at} className={flagged ? "proof__cite proof__cite--flagged" : "proof__cite"}>
        {" ("}
        {reference.source === null
          ? reference.target
          : shortCitation(reference.source, reference.page, view.style)}
        {")"}
      </span>
    );
  }
  const joined = previous?.kind === "reference";
  return (
    <sup key={part.at} className={flagged ? "proof__ref proof__ref--flagged" : "proof__ref"}>
      {joined ? <span className="ref-sep">,</span> : null}
      {reference.number}
    </sup>
  );
};

const renderLink = (link: ProofLink, words: ReadonlyArray<ReactNode>): ReactNode =>
  opensAsLink(link.address) ? (
    <a
      key={`a:${link.at}`}
      className="proof__link"
      // oxlint-disable-next-line jandragsbaek/no-explanatory-comments -- opensAsLink accepts only http, https and mailto.
      // nosemgrep: react-href-var
      href={link.address}
      target="_blank"
      rel="noopener noreferrer"
      title={link.address}
    >
      {words}
    </a>
  ) : (
    <span key={`a:${link.at}`}>{words}</span>
  );

const renderInlines = (view: ProofView, all: ReadonlyArray<ProofInline>): ReactNode => {
  const out: Array<ReactNode> = [];
  for (let index = 0; index < all.length; index++) {
    const part = all[index];
    const link = part?.kind === "text" ? part.link : null;
    if (part === undefined || link === null) {
      if (part !== undefined) out.push(renderInline(view, part, all[index - 1]));
      continue;
    }
    const words: Array<ReactNode> = [];
    let next: ProofInline | undefined = part;
    while (next?.kind === "text" && next.link === link) {
      words.push(renderInline(view, next, all[index - 1]));
      index += 1;
      next = all[index];
    }
    index -= 1;
    out.push(renderLink(link, words));
  }
  return out;
};

const renderSideNotes = (view: ProofView, block: ProofBlock): ReactNode =>
  !view.inline && view.referenceForm === "side-notes" && block.references.length > 0 ? (
    <aside className="proof__side-notes">
      {block.references.map((reference) => (
        <p key={reference.start}>
          <sup>{reference.number}</sup> <Citation text={citationOf(reference)} />
        </p>
      ))}
    </aside>
  ) : null;

const renderBlock = (view: ProofView, block: ProofBlock): ReactNode => {
  const sideNotes = renderSideNotes(view, block);
  if (block.kind === "heading") {
    const Tag = block.level <= 2 ? "h2" : "h3";
    return <Tag key={block.at}>{renderInlines(view, block.inlines)}</Tag>;
  }
  if (block.kind === "list") {
    const Tag = block.ordered ? "ol" : "ul";
    return (
      <div key={block.at}>
        <Tag>
          {block.items.map((item) => (
            <li key={item[0]?.at ?? block.at}>{renderInlines(view, item)}</li>
          ))}
        </Tag>
        {sideNotes}
      </div>
    );
  }
  if (block.kind === "quote") {
    return (
      <div key={block.at}>
        <blockquote>{renderInlines(view, block.inlines)}</blockquote>
        {sideNotes}
      </div>
    );
  }
  return (
    <div key={block.at}>
      <p>{renderInlines(view, block.inlines)}</p>
      {sideNotes}
    </div>
  );
};

function ProofSources({
  view,
  heading,
  references,
}: {
  readonly view: ProofView;
  readonly heading: string;
  readonly references: ReadonlyArray<ResolvedReference>;
}) {
  if (references.length === 0) return null;
  if (view.inline) {
    return (
      <section className="proof__sources">
        <h2>{heading}</h2>
        <ul>
          {citedSources(references).map((source) => (
            <li key={source.id}>
              <Citation text={bibliographyEntry(source, view.style)} />
            </li>
          ))}
        </ul>
      </section>
    );
  }
  if (view.referenceForm !== "footnotes") return null;
  return (
    <ol className="proof__notes">
      {references.map((reference) => (
        <li key={reference.start}>
          <Citation text={citationOf(reference)} />
        </li>
      ))}
    </ol>
  );
}

export function Proof({
  fields,
  references,
  date,
}: {
  readonly fields: WritingProjectFields;
  readonly references: ReadonlyArray<ResolvedReference>;
  readonly date: Date;
}) {
  const t = useT();
  const blocks = proofBlocks(fields.body, references);
  const view: ProofView = {
    inline: fields.type === "assignment" || fields.referenceForm === "links",
    style: fields.type === "assignment" ? fields.citationStyle : "chicago",
    referenceForm: fields.referenceForm,
  };
  const heading =
    fields.type === "assignment" ? t.writing.bibliography : sourcesHeading(fields.language);

  return (
    <div className="proof" lang={fields.language}>
      <h1 className="proof__title">{fields.title}</h1>
      <p className="leaf__meta">{t.writing.proofMeta(date)}</p>
      <div className="proof__body">{blocks.map((block) => renderBlock(view, block))}</div>
      <ProofSources view={view} heading={heading} references={references} />
    </div>
  );
}
