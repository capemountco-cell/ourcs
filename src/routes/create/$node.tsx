import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { FunnelShell } from "@/components/funnel/FunnelShell";
import { FunnelError, FunnelLoading } from "@/components/funnel/Loading";
import { QuestionScreen } from "@/components/funnel/QuestionScreen";
import {
  CharactersScreen,
  EmailScreen,
  LengthScreen,
  PosterScreen,
} from "@/components/funnel/TailScreens";
import { DRAFT_KEY, useDraft, useSaveQueue } from "@/components/funnel/useDraft";
import { api, ApiFailure } from "@/lib/api";
import type { DraftState } from "@/lib/api-types";
import { BRAND_NAME } from "@/lib/brand";
import { AnswerError, applyAnswer, type ScreenInput } from "@/lib/funnel/apply";
import { getNode, previousOf, progressOf, resolvePath } from "@/lib/funnel/graph";

export const Route = createFileRoute("/create/$node")({
  ssr: false,
  head: () => ({
    meta: [{ title: `Make your movie · ${BRAND_NAME}` }, { name: "robots", content: "noindex" }],
  }),
  component: FunnelPage,
});

const TAIL = {
  gen_characters: CharactersScreen,
  gen_poster: PosterScreen,
  email: EmailScreen,
  length: LengthScreen,
};

function FunnelPage() {
  const { node: nodeId } = Route.useParams();
  const draft = useDraft();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const save = useSaveQueue();
  const [flash, setFlash] = useState<{ node: string; message: string } | null>(null);

  if (draft.isPending) return <FunnelLoading />;
  if (draft.isError)
    return <FunnelError message={draft.error.message} onRetry={() => void draft.refetch()} />;

  const state = draft.data;
  const node = getNode(nodeId);
  const { path, current } = resolvePath(state.answers);
  if (!node || !path.includes(nodeId)) {
    if (!current) return <Navigate to="/p/$token" params={{ token: state.previewToken }} replace />;
    return <Navigate to="/create/$node" params={{ node: current }} replace />;
  }

  const go = (id: string) => void navigate({ to: "/create/$node", params: { node: id } });
  const goPreview = (token: string) => void navigate({ to: "/p/$token", params: { token } });
  const prev = previousOf(nodeId, state.answers);
  const progress = progressOf(nodeId, state.answers);
  const shell = (children: React.ReactNode) => (
    <FunnelShell {...progress} onBack={prev ? () => go(prev) : null}>
      {children}
    </FunnelShell>
  );

  if (node.type === "tail") {
    const suffix = (Object.keys(TAIL) as (keyof typeof TAIL)[]).find((k) =>
      nodeId.endsWith(`_${k}`),
    );
    if (!suffix) throw new Error(`funnel: unknown tail node ${nodeId}`);
    const Screen = TAIL[suffix];
    const prefix = nodeId.slice(0, -suffix.length);
    return shell(
      <Screen key={nodeId} state={state} prefix={prefix} go={go} goPreview={goPreview} />,
    );
  }

  const onSubmit = async (input: ScreenInput) => {
    // Photos must be checked against storage by the server, so wait for it.
    if (input.kind === "photos") {
      const s = await api.answer(nodeId, input).catch(rethrow);
      qc.setQueryData(DRAFT_KEY, s);
      const next = node.next(s.answers);
      if (next) go(next);
      return;
    }
    // Everything else: validate locally, move on at once, save in order behind the scenes.
    let answers;
    try {
      answers = applyAnswer(state.answers, nodeId, input);
    } catch (e) {
      throw new Error(
        e instanceof AnswerError ? "Please check your answer." : "Something went wrong.",
      );
    }
    const before = state;
    const optimistic: DraftState = { ...state, answers, current: resolvePath(answers).current };
    qc.setQueryData(DRAFT_KEY, optimistic);
    const next = node.next(answers);
    if (next) go(next);
    save(
      () => api.answer(nodeId, input),
      (s) => {
        // Keep the newest optimistic answers if more screens were answered meanwhile.
        qc.setQueryData<DraftState>(DRAFT_KEY, (cur) => (cur === optimistic ? s : cur));
      },
    ).catch((e: unknown) => {
      qc.setQueryData(DRAFT_KEY, before);
      setFlash({
        node: nodeId,
        message: e instanceof ApiFailure ? e.message : "That answer didn't save. Please try again.",
      });
      go(nodeId);
    });
  };

  return shell(
    <>
      {flash?.node === nodeId ? (
        <p role="alert" className="mb-4 rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
          {flash.message}
        </p>
      ) : null}
      <QuestionScreen
        key={nodeId}
        node={node}
        answers={state.answers}
        photos={state.photos}
        onSubmit={async (input) => {
          setFlash(null);
          await onSubmit(input);
        }}
      />
    </>,
  );
}

function rethrow(e: unknown): never {
  throw new Error(e instanceof ApiFailure ? e.message : "Something went wrong.");
}
