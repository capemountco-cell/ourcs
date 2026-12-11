import { createFileRoute, Navigate } from "@tanstack/react-router";

import { FunnelError, FunnelLoading } from "@/components/funnel/Loading";
import { useDraft } from "@/components/funnel/useDraft";
import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/create/")({
  ssr: false,
  head: () => ({
    meta: [{ title: `Make your movie · ${BRAND_NAME}` }, { name: "robots", content: "noindex" }],
  }),
  component: CreateStart,
});

/** Creates or resumes the draft, then opens the first unanswered screen. */
function CreateStart() {
  const draft = useDraft();
  if (draft.isPending) return <FunnelLoading />;
  if (draft.isError)
    return <FunnelError message={draft.error.message} onRetry={() => void draft.refetch()} />;
  const { current, previewToken } = draft.data;
  if (!current) return <Navigate to="/p/$token" params={{ token: previewToken }} replace />;
  return <Navigate to="/create/$node" params={{ node: current }} replace />;
}
