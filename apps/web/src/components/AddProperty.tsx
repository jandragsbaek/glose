import { type GraphNode, isPropertyKey, type PropertyValue } from "@glose/contracts";
import { ChevronDown, CircleAlert, Plus } from "lucide-react";
import { type SubmitEvent, type ReactNode, type RefObject, useId, useRef, useState } from "react";

import {
  ADDABLE,
  type AddableKind,
  kindFor,
  PERSON_KEYS,
  type Save,
  splitItems,
  type VaultKey,
} from "../graph/propertyKeys.ts";
import { useT } from "../i18n/I18n.tsx";

type Messages = ReturnType<typeof useT>;

type Problem = { readonly on: "name" | "value"; readonly text: string } | null;

const readValue = (
  draft: { readonly kind: AddableKind; readonly checked: boolean; readonly text: string },
  p: Messages["graph"]["props"],
): { readonly value: PropertyValue } | { readonly problem: string } => {
  const { kind, checked, text } = draft;
  if (kind === "checkbox") return { value: checked };
  if (kind === "list") return { value: splitItems(text) };
  if (kind === "number") {
    const number = Number(text);
    return text.trim() === "" || !Number.isFinite(number)
      ? { problem: p.numberMissing }
      : { value: number };
  }
  if (kind === "date" && text === "") return { problem: p.dateMissing };
  return { value: text };
};

const inputTypeOf = (kind: AddableKind) => {
  if (kind === "number") return "number";
  return kind === "date" ? "date" : "text";
};

function useNewProperty(
  opener: RefObject<HTMLButtonElement | null>,
  vault: ReadonlyMap<string, VaultKey>,
) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<AddableKind>("text");
  const [kindChosen, setKindChosen] = useState(false);
  const [text, setText] = useState("");
  const [checked, setChecked] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setOpen(false);
    setName("");
    setKind("text");
    setKindChosen(false);
    setText("");
    setChecked(false);
    setProblem(null);
    requestAnimationFrame(() => opener.current?.focus());
  };

  const changeName = (value: string) => {
    setName(value);
    if (!kindChosen) setKind(kindFor(value.trim(), vault));
  };

  const chooseKind = (value: string) => {
    const chosen = ADDABLE.find((option) => option === value);
    if (chosen !== undefined) setKind(chosen);
    setKindChosen(true);
  };

  return {
    open,
    setOpen,
    name,
    kind,
    text,
    setText,
    checked,
    setChecked,
    problem,
    setProblem,
    busy,
    setBusy,
    close,
    changeName,
    chooseKind,
  };
}

function NewPropertyHead({
  id,
  name,
  invalid,
  names,
  kind,
  onName,
  onKind,
}: {
  readonly id: string;
  readonly name: string;
  readonly invalid: boolean;
  readonly names: ReadonlyArray<string>;
  readonly kind: AddableKind;
  readonly onName: (name: string) => void;
  readonly onKind: (kind: string) => void;
}) {
  const t = useT();
  const p = t.graph.props;
  return (
    <div className="properties__new-head">
      <label className="properties__field">
        <span className="properties__label">{p.name}</span>
        <input
          autoFocus
          className="input properties__new-input"
          list={`${id}-names`}
          value={name}
          aria-invalid={invalid}
          onChange={(event) => onName(event.currentTarget.value)}
        />
        <datalist id={`${id}-names`}>
          {names.map((key) => (
            <option key={key} value={key} />
          ))}
        </datalist>
      </label>
      <label className="properties__field properties__field--kind">
        <span className="properties__label">{p.type}</span>
        <span className="select">
          <select
            className="input"
            value={kind}
            onChange={(event) => onKind(event.currentTarget.value)}
          >
            {ADDABLE.map((option) => (
              <option key={option} value={option}>
                {p.kinds[option]}
              </option>
            ))}
          </select>
          <ChevronDown className="select__icon" aria-hidden="true" />
        </span>
      </label>
    </div>
  );
}

function NewPropertyForm({
  id,
  draft,
  names,
  onSubmit,
}: {
  readonly id: string;
  readonly draft: ReturnType<typeof useNewProperty>;
  readonly names: ReadonlyArray<string>;
  readonly onSubmit: (event: SubmitEvent) => Promise<void>;
}) {
  const t = useT();
  const p = t.graph.props;
  return (
    <form
      className="properties__new"
      noValidate
      onSubmit={(event) => void onSubmit(event)}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          draft.close();
        }
      }}
    >
      <NewPropertyHead
        id={id}
        name={draft.name}
        invalid={draft.problem?.on === "name"}
        names={names}
        kind={draft.kind}
        onName={draft.changeName}
        onKind={draft.chooseKind}
      />
      <NewValue
        kind={draft.kind}
        text={draft.text}
        checked={draft.checked}
        invalid={draft.problem?.on === "value"}
        messages={t}
        onText={draft.setText}
        onChecked={draft.setChecked}
      />
      {draft.problem === null ? null : (
        <p className="field__error" role="alert">
          <CircleAlert className="field__error-icon" aria-hidden="true" />
          {draft.problem.text}
        </p>
      )}
      <p className="properties__new-foot">
        <button type="submit" className="button button--small" disabled={draft.busy}>
          {p.addButton}
        </button>
        <button type="button" className="button button--quiet button--small" onClick={draft.close}>
          {p.cancel}
        </button>
      </p>
    </form>
  );
}

export function AddProperty({
  node,
  vault,
  onSave,
}: {
  readonly node: GraphNode;
  readonly vault: ReadonlyMap<string, VaultKey>;
  readonly onSave: Save;
}) {
  const t = useT();
  const p = t.graph.props;
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const draft = useNewProperty(opener, vault);
  const { setProblem, close } = draft;

  const taken = new Set(node.properties.map((property) => property.key));
  const offered = node.kind === "person" ? PERSON_KEYS : [];
  const names = [...new Set([...offered, ...[...vault.keys()].sort()])].filter(
    (key) => !taken.has(key),
  );

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const key = draft.name.trim();
    if (key === "") {
      setProblem({ on: "name", text: p.nameMissing });
      return;
    }
    if (!isPropertyKey(key)) {
      setProblem({ on: "name", text: p.nameBad });
      return;
    }
    if (taken.has(key)) {
      setProblem({ on: "name", text: p.nameTaken(key) });
      return;
    }
    const read = readValue(draft, p);
    if ("problem" in read) {
      setProblem({ on: "value", text: read.problem });
      return;
    }
    setProblem(null);
    draft.setBusy(true);
    const saved = await onSave(key, read.value);
    draft.setBusy(false);
    if (saved) close();
  };

  if (!draft.open) {
    return (
      <button
        ref={opener}
        type="button"
        className="properties__add"
        onClick={() => draft.setOpen(true)}
      >
        <Plus className="properties__icon" aria-hidden="true" />
        {p.add}
      </button>
    );
  }

  return <NewPropertyForm id={id} draft={draft} names={names} onSubmit={submit} />;
}

function NewValue({
  kind,
  text,
  checked,
  invalid,
  messages,
  onText,
  onChecked,
}: {
  readonly kind: AddableKind;
  readonly text: string;
  readonly checked: boolean;
  readonly invalid: boolean;
  readonly messages: Messages;
  readonly onText: (text: string) => void;
  readonly onChecked: (checked: boolean) => void;
}): ReactNode {
  const p = messages.graph.props;
  if (kind === "checkbox") {
    return (
      <label className="properties__field properties__field--check">
        <input
          type="checkbox"
          className="properties__check"
          checked={checked}
          onChange={(event) => onChecked(event.currentTarget.checked)}
        />
        <span className="properties__label">{p.yes}</span>
      </label>
    );
  }
  return (
    <label className="properties__field">
      <span className="properties__label">{p.value}</span>
      <input
        className="input properties__new-input"
        type={inputTypeOf(kind)}
        value={text}
        aria-invalid={invalid}
        onChange={(event) => onText(event.currentTarget.value)}
      />
      {kind === "list" ? <span className="field__hint">{p.listHint}</span> : null}
    </label>
  );
}
