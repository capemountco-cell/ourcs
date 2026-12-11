import { useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api";
import type { DraftState } from "@/lib/api-types";

export const DRAFT_KEY = ["draft"] as const;

/** The anonymous draft (created on first visit, resumed from the stored draft key). */
export function useDraft() {
  return useQuery({
    queryKey: DRAFT_KEY,
    queryFn: () => api.init(),
    staleTime: Infinity,
    retry: 1,
  });
}

/**
 * Saves run one after another so answers reach the server in order, even when the
 * UI has already moved on optimistically.
 */
let chain: Promise<unknown> = Promise.resolve();

export function enqueueSave<T>(job: () => Promise<T>, onSaved?: (r: T) => void): Promise<T> {
  const run = chain.catch(() => undefined).then(job);
  chain = run;
  return run.then((r) => {
    onSaved?.(r);
    return r;
  });
}

/** Resolves once every queued answer has reached the server (or failed). */
export const whenSaved = () =>
  chain.then(
    () => undefined,
    () => undefined,
  );

export function useSaveQueue() {
  return enqueueSave;
}

export function setDraft(qc: ReturnType<typeof useQueryClient>, s: DraftState) {
  qc.setQueryData(DRAFT_KEY, s);
}
