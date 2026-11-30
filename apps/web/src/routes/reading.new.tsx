import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { type GraphNode, linkKey } from "@glose/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import * as Exit from "effect/Exit";
import { CircleAlert } from "lucide-react";
import { type RefObject, useId, useRef, useState } from "react";

import { FromLink } from "../components/FromLink.tsx";
import { NeedsChatGpt, useChatGptReady } from "../components/Session.tsx";
import { Page, Panel, SkeletonPanel } from "../components/ui.tsx";
import { useT } from "../i18n/I18n.tsx";
import { createReadingListAtom, READING_LIST_KEYS } from "../state/readingLists.ts";
import { SESSION_KEYS } from "../state/sessions.ts";
import { graphAtom } from "../state/vault.ts";

export const Route = createFileRoute("/reading/new")({
  component: NewReadingList,
  validateSearch: (search: Record<string, unknown>): { readonly from?: string } =>
    typeof search["from"] === "string" ? { from: search["from"] } : {},
});

function NewReadingList() {
  const t = useT();
  const { from } = Route.useSearch();
  const graph = useAtomValue(graphAtom);
  if (from === undefined) return <AskQuestion from={null} />;
  if (AsyncResult.isInitial(graph)) {
    return (
      <Page title={t.readingList.newTitle} sub={t.readingList.newSub}>
        <SkeletonPanel />
      </Page>
    );
  }
  const node = AsyncResult.getOrElse(
    AsyncResult.map(
      graph,
      (view) => view.nodes.find((other) => linkKey(other.id) === linkKey(from)) ?? null,
    ),
    () => null,
  );
  return <AskQuestion from={node} />;
}

type AskProblem = "needsQuestion" | "createFailed" | null;

function useAskForm(from: GraphNode | null, questionRef: RefObject<HTMLTextAreaElement | null>) {
  const navigate = useNavigate();
  const create = useAtomSet(createReadingListAtom, { mode: "promiseExit" });
  const [question, setQuestion] = useState("");
  const [known, setKnown] = useState(from?.title ?? "");
  const [problem, setProblem] = useState<AskProblem>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (question.trim() === "") {
      setProblem("needsQuestion");
      questionRef.current?.focus();
      return;
    }
    setProblem(null);
    setSaving(true);
    const exit = await create({
      payload: { question, known, from: from?.id ?? null },
      reactivityKeys: [...READING_LIST_KEYS.lists, ...SESSION_KEYS.sessions],
    });
    setSaving(false);
    if (Exit.isFailure(exit)) {
      setProblem("createFailed");
      return;
    }
    await navigate({ to: "/reading/$listId", params: { listId: exit.value.id } });
  };

  return { question, setQuestion, known, setKnown, problem, setProblem, saving, submit };
}

type AskForm = ReturnType<typeof useAskForm>;

function AskQuestion({ from }: { readonly from: GraphNode | null }) {
  const t = useT();
  const ready = useChatGptReady();
  const questionId = useId();
  const questionHintId = useId();
  const questionErrorId = useId();
  const knownId = useId();
  const knownHintId = useId();
  const questionRef = useRef<HTMLTextAreaElement>(null);
  const form = useAskForm(from, questionRef);

  return (
    <Page title={t.readingList.newTitle} sub={<AskSub from={from} />}>
      <div className="reading-new">
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.submit();
          }}
        >
          <Panel title={t.readingList.askTitle} initial="rubric">
            <div className="panel__body stack">
              <QuestionField
                ids={{ field: questionId, hint: questionHintId, error: questionErrorId }}
                questionRef={questionRef}
                form={form}
              />
              <KnownField ids={{ field: knownId, hint: knownHintId }} form={form} />
              {ready ? null : (
                <NeedsChatGpt
                  title={t.readingList.needsChatGpt}
                  body={t.readingList.needsChatGptBody}
                />
              )}
            </div>
            <AskFoot from={from} problem={form.problem} saving={form.saving} />
          </Panel>
        </form>
      </div>
    </Page>
  );
}

function AskSub({ from }: { readonly from: GraphNode | null }) {
  const t = useT();
  if (from === null) return t.readingList.newSub;
  return (
    <>
      {t.readingList.startedFrom} <FromLink node={from} />
    </>
  );
}

function QuestionField({
  ids,
  questionRef,
  form,
}: {
  readonly ids: { readonly field: string; readonly hint: string; readonly error: string };
  readonly questionRef: RefObject<HTMLTextAreaElement | null>;
  readonly form: AskForm;
}) {
  const t = useT();
  const { question, setQuestion, problem, setProblem } = form;
  return (
    <div className="field">
      <label className="field__label" htmlFor={ids.field}>
        {t.readingList.questionLabel}
      </label>
      <textarea
        ref={questionRef}
        id={ids.field}
        className="textarea reading-new__question"
        rows={2}
        value={question}
        aria-invalid={problem === "needsQuestion" ? true : undefined}
        aria-describedby={problem === "needsQuestion" ? `${ids.hint} ${ids.error}` : ids.hint}
        onChange={(event) => {
          setQuestion(event.target.value);
          if (problem === "needsQuestion") setProblem(null);
        }}
        autoFocus
        spellCheck
      />
      <p className="field__hint" id={ids.hint}>
        {t.readingList.questionHint}
      </p>
      {problem === "needsQuestion" ? (
        <p className="field__error" id={ids.error}>
          <CircleAlert className="field__error-icon" aria-hidden="true" />
          {t.readingList.needsQuestion}
        </p>
      ) : null}
    </div>
  );
}

function KnownField({
  ids,
  form,
}: {
  readonly ids: { readonly field: string; readonly hint: string };
  readonly form: AskForm;
}) {
  const t = useT();
  const { known, setKnown } = form;
  return (
    <div className="field">
      <label className="field__label" htmlFor={ids.field}>
        {t.readingList.knownLabel} <span className="field__optional">{t.readingList.optional}</span>
      </label>
      <textarea
        id={ids.field}
        className="textarea"
        rows={3}
        value={known}
        aria-describedby={ids.hint}
        onChange={(event) => setKnown(event.target.value)}
        spellCheck
      />
      <p className="field__hint" id={ids.hint}>
        {t.readingList.knownHint}
      </p>
    </div>
  );
}

function AskFoot({
  from,
  problem,
  saving,
}: {
  readonly from: GraphNode | null;
  readonly problem: AskProblem;
  readonly saving: boolean;
}) {
  const t = useT();
  return (
    <div className="panel__foot">
      <p role="alert" className="form-problem">
        {problem === "createFailed" ? (
          <span className="field__error">
            <CircleAlert className="field__error-icon" aria-hidden="true" />
            {t.readingList.createFailed}
          </span>
        ) : null}
      </p>
      <div className="button-row">
        <button type="submit" className="button button--primary" disabled={saving}>
          {t.readingList.find}
        </button>
        {from === null ? (
          <Link to="/" className="button button--quiet">
            {t.readingList.cancel}
          </Link>
        ) : (
          <Link to="/graph" search={{ node: from.id }} className="button button--quiet">
            {t.readingList.cancel}
          </Link>
        )}
      </div>
    </div>
  );
}
