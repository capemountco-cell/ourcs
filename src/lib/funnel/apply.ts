// Validate one screen's input against the graph and merge it into the answers.
// Runs on the server for every save; the client never writes answers directly.

import { setAt } from "./answers";
import {
  fieldsOf,
  followupChain,
  getNode,
  isReachable,
  makeCtx,
  optionsOf,
  slotsOf,
} from "./graph";
import type { Answers, FunnelNode } from "./types";

/** Answer paths a node writes. */
function pathsOf(n: FunnelNode, answers: Answers): string[] {
  const ctx = makeCtx(answers);
  if (n.type === "multi_text") return fieldsOf(n, ctx).map((f) => f.key);
  if (n.type === "photo_slots") return slotsOf(n, ctx).map((s) => `photos.${s.person}`);
  return n.writes ? [n.writes] : [];
}

/**
 * After a parent's answer changed, drop answers written by follow-ups that left
 * its chain (follow-ups of one parent can share an answer path) (e.g. met_detail from "At work" after switching to "On vacation").
 */
function pruneFollowups(nodeId: string, before: Answers, after: Answers): Answers {
  const oldChain = followupChain(nodeId, before);
  const newChain = followupChain(nodeId, after);
  let out = after;
  for (const id of oldChain) {
    if (newChain.includes(id)) continue;
    const n = getNode(id);
    for (const path of n ? pathsOf(n, before) : []) out = setAt(out, path, undefined);
  }
  return out;
}

export const MAX_CUSTOM = 300;
export const MAX_LONG = 1500;
export const MAX_NAME = 40;

export type ScreenInput =
  | { kind: "select"; value: string; text?: string }
  | { kind: "multi"; values: string[] }
  | { kind: "text"; text: string }
  | { kind: "fields"; values: Record<string, string> }
  | { kind: "photos"; photos: Record<string, string | null>; consent: boolean }
  | { kind: "appearance"; values: Record<string, string> }
  | { kind: "done" };

export class AnswerError extends Error {}

const clean = (s: unknown, max: number) => {
  if (typeof s !== "string") throw new AnswerError("expected text");
  // eslint-disable-next-line no-control-regex -- strip control chars from user text
  const t = s.replace(/[\u0000-\u001f\u007f]/g, (c) => (c === "\n" ? c : " ")).trim();
  if (t.length > max) throw new AnswerError(`too long (max ${max})`);
  return t;
};

/**
 * Returns the new answers. `isOwnPhoto` must confirm a storage path belongs to
 * this draft (checked by the caller against storage).
 */
export function applyAnswer(
  answers: Answers,
  nodeId: string,
  input: ScreenInput,
  isOwnPhoto: (path: string) => boolean = () => false,
): Answers {
  return pruneFollowups(nodeId, answers, applyRaw(answers, nodeId, input, isOwnPhoto));
}

function applyRaw(
  answers: Answers,
  nodeId: string,
  input: ScreenInput,
  isOwnPhoto: (path: string) => boolean,
): Answers {
  const n = getNode(nodeId);
  if (!n) throw new AnswerError("unknown screen");
  if (!isReachable(nodeId, answers)) throw new AnswerError("screen not reachable yet");
  const ctx = makeCtx(answers);

  switch (n.type) {
    case "image_select":
    case "icon_select":
    case "chip_grid":
    case "swatch_grid": {
      if (input.kind !== "select") throw new AnswerError("expected a choice");
      if (input.value === "custom") {
        if (!n.writeOwn) throw new AnswerError("own answer not allowed here");
        const text = clean(input.text, MAX_CUSTOM);
        if (!text) throw new AnswerError("write a few words");
        return setAt(answers, n.writes ?? "", { value: "custom", text });
      }
      if (!optionsOf(n, ctx).some((o) => o.id === input.value))
        throw new AnswerError("unknown option");
      let next = setAt(answers, n.writes ?? "", { value: input.value });
      if (nodeId === "who_for") {
        const b =
          input.value === "child"
            ? "child"
            : input.value === "grandchild"
              ? "grandchild"
              : "partner";
        next = setAt(next, "branch", b);
      }
      return next;
    }
    case "multi_check": {
      if (input.kind !== "multi") throw new AnswerError("expected choices");
      const options = optionsOf(n, ctx);
      const ids = [...new Set(input.values)];
      if (!ids.length) throw new AnswerError("pick at least one");
      if (!ids.every((v) => options.some((o) => o.id === v)))
        throw new AnswerError("unknown option");
      const exclusive = options.find((o) => o.exclusive && ids.includes(o.id));
      return setAt(answers, n.writes ?? "", exclusive ? [exclusive.id] : ids);
    }
    case "short_text": {
      if (input.kind !== "text") throw new AnswerError("expected text");
      const t = clean(input.text, MAX_NAME);
      if (!t) throw new AnswerError("required");
      return setAt(answers, n.writes ?? "", t);
    }
    case "long_text_chips": {
      if (input.kind !== "text") throw new AnswerError("expected text");
      const t = clean(input.text, MAX_LONG);
      if (!t && !n.skippable) throw new AnswerError("required");
      return setAt(answers, n.writes ?? "", t);
    }
    case "multi_text": {
      if (input.kind !== "fields") throw new AnswerError("expected fields");
      let next = answers;
      for (const f of fieldsOf(n, ctx)) {
        const t = clean(input.values[f.key] ?? "", f.maxLength ?? MAX_NAME);
        if (!t) throw new AnswerError(`${f.key} required`);
        next = setAt(next, f.key, t);
      }
      return next;
    }
    case "photo_slots": {
      if (input.kind !== "photos") throw new AnswerError("expected photos");
      let next = answers;
      let any = false;
      for (const s of slotsOf(n, ctx)) {
        const p = input.photos[s.person] ?? null;
        if (p !== null) {
          if (!isOwnPhoto(p)) throw new AnswerError("photo not found");
          any = true;
        }
        next = setAt(next, `photos.${s.person}`, p);
      }
      if (any && !input.consent) throw new AnswerError("photo consent required");
      return any
        ? setAt(next, "photo_consent", { given: true, at: new Date().toISOString() })
        : next;
    }
    case "appearance": {
      if (input.kind !== "appearance") throw new AnswerError("expected appearance");
      const out: Record<string, string> = {};
      for (const f of n.appearance?.fields ?? []) {
        const v = input.values[f.key];
        if (!v || !f.options.some((o) => o.id === v)) throw new AnswerError(`${f.key} required`);
        out[f.key] = v;
      }
      return setAt(answers, n.writes ?? "", out);
    }
    case "tail": {
      // email and length have their own endpoints; this only marks progress screens done.
      if (input.kind !== "done" || !n.writes?.startsWith("tail."))
        throw new AnswerError("use the dedicated endpoint");
      return setAt(answers, n.writes, true);
    }
  }
}
