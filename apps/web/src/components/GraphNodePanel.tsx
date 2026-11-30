import { useAtomValue } from "@effect/atom-react";
import {
  type GraphNode,
  type GraphView,
  type Source,
  isTimestamp,
  linkKey,
  timestampSeconds,
} from "@glose/contracts";
import { Link } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Play, X } from "lucide-react";
import type { ReactNode } from "react";

import { type GraphIndex, holdsAiText } from "../graph/graphIndex.ts";
import { useT } from "../i18n/I18n.tsx";
import { cardsAtom } from "../state/cards.ts";
import { NodeLink, NodeList } from "./GraphLists.tsx";
import { authorOf, personOfSource } from "../domain/person.ts";
import { NoteGrowth } from "./NoteGrowth.tsx";
import { PersonProposal } from "./PersonProposal.tsx";
import { AiText, MissingLink, NoteText, type WikilinkPart } from "./NoteText.tsx";
import { Properties } from "./Properties.tsx";
import type { Linking } from "./RewriteNote.tsx";
import { CallNumber, Panel } from "./ui.tsx";

export function NodePanel({
  node,
  index,
  onShow,
  onClose,
}: {
  readonly node: GraphNode;
  readonly index: GraphIndex;
  readonly onShow: (id: string) => void;
  readonly onClose: () => void;
}) {
  const t = useT();
  const isSource = node.kind === "source";
  const isPerson = node.kind === "person";
  const source = index.sources.get(isSource ? node.id : (node.sourceId ?? ""));
  const people = Array.from(index.byId.values()).filter((other) => other.kind === "person");
  const author = isSource && source !== undefined ? personOfSource(source, people) : null;
  const linked = index.linked.get(node.id) ?? [];
  const fromSource = linked.filter((other) => other.sourceId === node.id);
  const others = isSource ? linked.filter((other) => other.sourceId !== node.id) : linked;
  return (
    <Panel
      title={{ source: t.graph.source, person: t.people.kind, note: t.graph.note }[node.kind]}
      initial={isSource || isPerson ? "accent" : "rubric"}
      meta={
        <button
          type="button"
          className="graph__close"
          aria-label={t.graph.close}
          title={t.graph.close}
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      }
    >
      <div className="panel__body graph__node">
        {node.aiTitle ? (
          <AiText scope="title">
            <h3 className="graph__title">{node.title}</h3>
          </AiText>
        ) : (
          <h3 className="graph__title">{node.title}</h3>
        )}
        <NodeSource node={node} source={source} author={author} onShow={onShow} />
        <Properties node={node} index={index} onShow={onShow} />
        <NodeActions node={node} index={index} />
        <NoteText
          markdown={node.body}
          aiText={node.aiText && !node.aiTitle}
          renderLink={wikilinks(index, onShow)}
        />
      </div>
      {isSource && fromSource.length > 0 ? (
        <div className="panel__body">
          <h4 className="subhead">{t.graph.notesFromSource}</h4>
          <NodeList nodes={fromSource} onShow={onShow} />
        </div>
      ) : null}
      <div className="panel__body">
        <h4 className="subhead">{t.graph.linkCount(others.length)}</h4>
        {others.length === 0 ? (
          <p className="empty">{t.graph.noLinks}</p>
        ) : (
          <NodeList nodes={others} onShow={onShow} />
        )}
      </div>
    </Panel>
  );
}

function NodeSource({
  node,
  source,
  author,
  onShow,
}: {
  readonly node: GraphNode;
  readonly source: Source | undefined;
  readonly author: GraphNode | null;
  readonly onShow: (id: string) => void;
}) {
  const t = useT();
  if (node.kind === "source") {
    return source === undefined ? null : (
      <>
        <p className="graph__source">
          <CallNumber source={source} />
          {author === null ? (
            <span>{[source.givenName, source.familyName].filter(Boolean).join(" ")}</span>
          ) : (
            <Link
              to="/people/$personName"
              params={{ personName: author.id }}
              search={{}}
              className="graph__link"
            >
              {author.title}
            </Link>
          )}
        </p>
        {author === null ? <PersonProposal author={authorOf(source)} /> : null}
      </>
    );
  }
  if (node.kind === "person") return null;
  if (source === undefined) {
    return <p className="graph__source graph__source--none">{t.graph.noSource}</p>;
  }
  return (
    <p className="graph__source">
      <CallNumber source={source} page={node.page} />
      <NodeLink id={source.id} className="graph__link" onShow={onShow}>
        {source.title}
      </NodeLink>
      {source.kind === "video" && node.page !== null && isTimestamp(node.page) ? (
        <Link
          to="/sources/$sourceId"
          params={{ sourceId: source.id }}
          search={{ t: timestampSeconds(node.page) ?? 0 }}
          className="graph__watch"
        >
          <Play className="graph__watch-icon" aria-hidden="true" />
          {t.watch.watchFrom(node.page)}
        </Link>
      ) : null}
    </p>
  );
}

function NodeActions({ node, index }: { readonly node: GraphNode; readonly index: GraphIndex }) {
  const t = useT();
  if (node.kind === "source") {
    return (
      <p className="button-row graph__actions">
        <Link to="/sources/$sourceId" params={{ sourceId: node.id }} className="button">
          {t.graph.openSource}
        </Link>
        <StartList id={node.id} />
      </p>
    );
  }
  if (node.kind === "person") {
    return (
      <>
        <p className="graph__actions">
          <Link
            to="/people/$personName"
            params={{ personName: node.id }}
            search={{}}
            className="button"
          >
            {t.people.openPerson(node.title)}
          </Link>
        </p>
        <p className="button-row graph__actions">
          <Link
            to="/notes/$noteId"
            params={{ noteId: node.id }}
            className={holdsAiText(node) ? "button button--primary" : "button"}
          >
            {holdsAiText(node) ? t.graph.rewrite : t.graph.edit}
          </Link>
          <StartList id={node.id} />
        </p>
      </>
    );
  }
  return (
    <>
      <NoteCards noteId={node.id} aiText={holdsAiText(node)} />
      <p className="button-row graph__actions">
        <Link
          to="/notes/$noteId"
          params={{ noteId: node.id }}
          search={{ extend: true }}
          className="button"
        >
          {t.notePage.extend}
        </Link>
        <StartList id={node.id} />
      </p>
      <NoteGrowth node={node} index={index} />
    </>
  );
}

function StartList({ id }: { readonly id: string }) {
  const t = useT();
  return (
    <Link to="/reading/new" search={{ from: id }} className="button">
      {t.notePage.startList}
    </Link>
  );
}

function NoteCards({ noteId, aiText }: { readonly noteId: string; readonly aiText: boolean }) {
  const t = useT();
  const cards = useAtomValue(cardsAtom);
  const count = AsyncResult.getOrElse(
    AsyncResult.map(
      cards,
      (all) =>
        all.filter((card) => card.from !== null && linkKey(card.from) === linkKey(noteId)).length,
    ),
    () => null,
  );
  return (
    <p className="button-row graph__actions">
      <Link
        to="/notes/$noteId"
        params={{ noteId }}
        className={aiText ? "button button--primary" : "button"}
      >
        {aiText ? t.graph.rewrite : t.graph.edit}
      </Link>
      <Link to="/notes/$noteId/cards" params={{ noteId }} className="button">
        {t.graph.makeCards}
      </Link>
      {count === null ? null : <span className="status">{t.graph.cardCount(count)}</span>}
    </p>
  );
}

export const wikilinks = (index: GraphIndex, onShow: (id: string) => void) => {
  const wikilink = (part: WikilinkPart): ReactNode => {
    const target = index.byKey.get(linkKey(part.target));
    return target === undefined ? (
      <MissingLink key={part.at} name={part.target} label={part.label} />
    ) : (
      <NodeLink key={part.at} id={target.id} className="graph__wikilink" onShow={onShow}>
        {part.label}
      </NodeLink>
    );
  };
  return wikilink;
};

export function linkingOf(node: GraphNode, view: GraphView, index: GraphIndex): Linking {
  const from = view.links
    .filter((link) => link.to === node.id && link.from !== node.id)
    .map((link) => index.byId.get(link.from));
  return {
    notes: from.filter((other) => other?.kind === "note").length,
    sources: from.filter((other) => other?.kind === "source").length,
  };
}
