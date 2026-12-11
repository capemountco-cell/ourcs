import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ExternalLink, Loader2, RotateCcw } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { adminApi, adminKey, ApiFailure } from "@/lib/api";
import type { AdminJob, AdminOrderRow } from "@/lib/api-types";
import { formatPrice } from "@/lib/pricing";

export const Route = createFileRoute("/aaravos")({
  head: () => ({ meta: [{ title: "Admin" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: AdminPage,
});

// Owner only: every call carries the admin key (XMAS_ADMIN_KEY on the server), kept in
// localStorage on this device. Nothing here is reachable without it.
function AdminPage() {
  const [key, setKey] = useState<string | null>(null);
  // A sign-in link (/aaravos#key=...) signs this device in once; the hash never reaches a server
  // and is wiped from the address bar straight away.
  const [linkKey, setLinkKey] = useState<string | null>(null);
  useEffect(() => {
    const m = /^#key=(.+)$/.exec(window.location.hash);
    if (m?.[1]) {
      window.history.replaceState(null, "", window.location.pathname);
      setLinkKey(decodeURIComponent(m[1]));
    }
    setKey(adminKey.get());
  }, []);
  if (!key) return <Login initial={linkKey} onKey={(k) => (adminKey.set(k), setKey(k))} />;
  return <Dashboard onLogout={() => (adminKey.clear(), setKey(null))} />;
}

/** Checks the key with the server before keeping it, so a wrong key says so. */
async function verifyKey(raw: string): Promise<string | null> {
  const k = raw.replace(/\s+/g, "");
  if (!k) return "Enter the admin key.";
  adminKey.set(k);
  try {
    await adminApi.settings();
    return null;
  } catch (e) {
    adminKey.clear();
    return e instanceof ApiFailure && e.status === 401
      ? "That key isn't right. Paste it again, with nothing before or after it."
      : "Couldn't reach the server. Check your connection and try again.";
  }
}

function Login({ initial, onKey }: { initial: string | null; onKey: (k: string) => void }) {
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (raw: string) => {
    setBusy(true);
    setErr(null);
    const problem = await verifyKey(raw);
    setBusy(false);
    if (problem) setErr(problem);
    else onKey(raw.replace(/\s+/g, ""));
  };
  useEffect(() => {
    if (initial) void submit(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);
  return (
    <main className="grid min-h-dvh place-items-center bg-cream p-6 text-ink">
      <form
        className="w-full max-w-sm min-w-0 rounded-2xl bg-paper p-6 ring-1 ring-line"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(v);
        }}
      >
        <h1 className="font-display text-2xl font-semibold">Admin</h1>
        <label className="mt-4 block text-sm font-semibold">
          Admin key
          {/* 16px text stops iPhone zooming in; no autofill so an old saved password can't slip in. */}
          <input
            type="password"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={v}
            onChange={(e) => setV(e.target.value)}
            className="mt-1 w-full min-w-0 rounded-xl border-2 border-line bg-cream px-3 py-2 text-base font-normal"
          />
        </label>
        {err ? (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {err}
          </p>
        ) : null}
        <button
          disabled={busy}
          className="mt-4 flex min-h-tap w-full items-center justify-center gap-2 rounded-xl bg-evergreen font-semibold text-cream disabled:opacity-70"
        >
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {busy ? "Checking…" : "Open"}
        </button>
      </form>
    </main>
  );
}

const STATUS_TONE: Record<string, string> = {
  delivered: "bg-evergreen text-cream",
  failed: "bg-red-700 text-white",
  refunded: "bg-ink-soft text-cream",
  review_script: "bg-gold text-navy",
  animating: "bg-navy text-cream",
};

function Pill({ s }: { s: string }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_TONE[s] ?? "bg-cream-deep text-ink"}`}
    >
      {s.replace("_", " ")}
    </span>
  );
}

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [tab, setTab] = useState<"orders" | "reviews">("orders");
  const [open, setOpen] = useState<string | null>(null);
  const orders = useQuery({
    queryKey: ["admin", "orders"],
    queryFn: adminApi.orders,
    refetchInterval: 30_000,
  });
  useEffect(() => {
    if (orders.error instanceof ApiFailure && orders.error.status === 401) onLogout();
  }, [orders.error, onLogout]);

  return (
    <main className="min-h-dvh bg-cream p-4 text-ink sm:p-8">
      <header className="mx-auto flex max-w-6xl items-center gap-4">
        <h1 className="font-display text-2xl font-semibold">Admin</h1>
        <nav className="flex gap-1">
          {(["orders", "reviews"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold capitalize ${tab === t ? "bg-navy text-cream" : "hover:bg-cream-deep"}`}
            >
              {t}
            </button>
          ))}
        </nav>
        <button onClick={onLogout} className="ml-auto text-sm underline">
          Lock
        </button>
      </header>
      <div className="mx-auto mt-6 max-w-6xl">
        {tab === "reviews" ? (
          <Reviews />
        ) : orders.isPending ? (
          <Loader2 className="size-6 animate-spin" />
        ) : orders.isError ? (
          <p className="text-red-700">{orders.error.message}</p>
        ) : (
          <>
            <TestingMode />
            <Totals rows={orders.data} />
            <div className="mt-4 overflow-x-auto rounded-2xl bg-paper ring-1 ring-line">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-ink-soft uppercase">
                  <tr>
                    <th className="p-3">Created</th>
                    <th className="p-3">Movie</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Paid</th>
                    <th className="p-3 text-right">Cost</th>
                    <th className="p-3" />
                  </tr>
                </thead>
                <tbody>
                  {orders.data.map((o) => (
                    <OrderRow
                      key={o.id}
                      o={o}
                      open={open === o.id}
                      toggle={() => setOpen(open === o.id ? null : o.id)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

function Totals({ rows }: { rows: AdminOrderRow[] }) {
  const paid = rows.filter((r) => r.paid_at && !r.comped && r.status !== "refunded");
  const revenue = paid.reduce((s, r) => s + r.amount_cents, 0);
  const cost = rows.reduce((s, r) => s + r.costUsd, 0);
  const stat = (label: string, v: ReactNode) => (
    <div className="rounded-2xl bg-paper p-4 ring-1 ring-line">
      <div className="text-xs text-ink-soft uppercase">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{v}</div>
    </div>
  );
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {stat("Paid orders", paid.length)}
      {stat("Revenue", formatPrice(revenue))}
      {stat("API cost (all)", `$${cost.toFixed(2)}`)}
      {stat(
        "Replicate credit needed",
        `$${rows.reduce((t, r) => t + (r.replicateNeededUsd ?? 0), 0).toFixed(2)}`,
      )}
      {stat(
        "Needs attention",
        rows.filter((r) => r.failedJobs || r.late || r.waitingOn.length || r.status === "failed")
          .length,
      )}
    </div>
  );
}

function OrderRow({ o, open, toggle }: { o: AdminOrderRow; open: boolean; toggle: () => void }) {
  return (
    <>
      <tr className="border-t border-line align-top">
        <td className="p-3 whitespace-nowrap">{new Date(o.created_at).toLocaleString()}</td>
        <td className="p-3">
          <div className="font-semibold">{o.title || "(untitled)"}</div>
          <div className="text-xs text-ink-soft">
            {o.length} · {o.addons.join(", ") || "no add-ons"}
            {o.email ? ` · ${o.email}` : ""}
          </div>
        </td>
        <td className="p-3">
          <div className="flex flex-wrap gap-1">
            <Pill s={o.status} />
            {o.comped ? <Pill s="comped" /> : null}
            {o.late ? (
              <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                late
              </span>
            ) : null}
            {o.waitingOn.map((p) => (
              <span
                key={p}
                className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900"
              >
                waiting on {p} credit
              </span>
            ))}
            {o.failedJobs ? (
              <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                {o.failedJobs} failed
              </span>
            ) : null}
          </div>
        </td>
        <td className="p-3 text-right tabular-nums">{formatPrice(o.amount_cents)}</td>
        <td className="p-3 text-right tabular-nums">
          ${o.costUsd.toFixed(2)}
          {o.replicateNeededUsd ? (
            <div className="text-xs text-amber-900">
              needs ~${o.replicateNeededUsd.toFixed(2)} Replicate
            </div>
          ) : null}
        </td>
        <td className="p-3 text-right whitespace-nowrap">
          <a
            href={`/o/${o.order_token}`}
            target="_blank"
            rel="noreferrer"
            className="mr-3 underline"
          >
            Order page
          </a>
          {o.stripeUrl ? (
            <a
              href={o.stripeUrl}
              target="_blank"
              rel="noreferrer"
              className="mr-3 inline-flex items-center gap-1 underline"
            >
              Stripe / refund <ExternalLink className="size-3" />
            </a>
          ) : null}
          <button onClick={toggle} className="font-semibold text-evergreen">
            {open ? "Hide" : "Jobs"}
          </button>
        </td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={6} className="bg-cream p-3">
            <OrderDetail id={o.id} delivered={o.status === "delivered"} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

function OrderDetail({ id, delivered }: { id: string; delivered: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["admin", "order", id],
    queryFn: () => adminApi.order(id),
    refetchInterval: 15_000,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const act = async (k: string, f: () => Promise<unknown>, done: string) => {
    setBusy(k);
    setMsg("");
    try {
      await f();
      setMsg(done);
      await qc.invalidateQueries({ queryKey: ["admin"] });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  };
  if (q.isPending) return <Loader2 className="size-5 animate-spin" />;
  if (q.isError) return <p className="text-red-700">{q.error.message}</p>;
  const byStep = new Map<string, AdminJob[]>();
  for (const j of q.data.jobs) {
    const k = `${j.phase}:${j.step}`;
    byStep.set(k, [...(byStep.get(k) ?? []), j]);
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <div className="space-y-2">
        {[...byStep.entries()].map(([k, jobs]) => (
          <details
            key={k}
            className="rounded-xl bg-paper p-2 ring-1 ring-line"
            open={jobs.some((j) => j.status === "failed")}
          >
            <summary className="cursor-pointer text-sm font-semibold">
              {k.replace(":", " · ")}{" "}
              <span className="font-normal text-ink-soft">
                {jobs.filter((j) => j.status === "succeeded").length}/{jobs.length} done
                {jobs.some((j) => j.status === "failed") ? " · failures" : ""}
                {jobs.some((j) => j.status === "running") ? " · running" : ""}
              </span>
            </summary>
            <ul className="mt-2 space-y-1 text-xs">
              {jobs.map((j) => (
                <li key={j.id} className="flex items-start gap-2">
                  <Pill s={j.status} />
                  <span className="font-mono">{j.subject || "—"}</span>
                  <span className="text-ink-soft">×{j.attempts}</span>
                  {j.error ? <span className="text-red-700">{j.error}</span> : null}
                  {j.phase === "order" && j.status !== "running" ? (
                    <button
                      disabled={!!busy}
                      onClick={() =>
                        void act(
                          j.id,
                          () => adminApi.rerun(j.id),
                          `Rerunning ${j.step} ${j.subject}`,
                        )
                      }
                      className="ml-auto inline-flex items-center gap-1 text-evergreen"
                      title="Rerun this step"
                    >
                      <RotateCcw className="size-3" /> rerun
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
      <div className="space-y-3">
        <div className="rounded-xl bg-paper p-3 ring-1 ring-line">
          <div className="text-sm font-semibold">Cost ${q.data.costs.totalUsd.toFixed(2)}</div>
          <ul className="mt-1 text-xs">
            {Object.entries(q.data.costs.byModel)
              .sort((a, b) => b[1] - a[1])
              .map(([m, v]) => (
                <li key={m} className="flex justify-between gap-2">
                  <span className="truncate">{m}</span>
                  <span className="tabular-nums">${v.toFixed(3)}</span>
                </li>
              ))}
          </ul>
        </div>
        {delivered ? (
          <button
            disabled={!!busy}
            onClick={() =>
              void act(
                "sample",
                () => adminApi.setSample(id),
                "This movie is now the landing-page sample.",
              )
            }
            className="min-h-tap w-full rounded-xl bg-navy text-sm font-semibold text-cream"
          >
            Use as landing-page sample
          </button>
        ) : null}
        {msg ? <p className="text-sm">{msg}</p> : null}
      </div>
    </div>
  );
}

function Reviews() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "reviews"], queryFn: adminApi.reviews });
  if (q.isPending) return <Loader2 className="size-6 animate-spin" />;
  if (q.isError) return <p className="text-red-700">{q.error.message}</p>;
  if (!q.data.length) return <p className="text-ink-soft">No reviews yet.</p>;
  return (
    <ul className="space-y-3">
      {q.data.map((r) => (
        <li key={r.id} className="rounded-2xl bg-paper p-4 ring-1 ring-line">
          <div className="flex flex-wrap items-center gap-2">
            <Pill s={r.status} />
            <span className="font-semibold">{"★".repeat(r.rating)}</span>
            <span>
              {r.author_name}
              {r.relation_label ? ` · ${r.relation_label}` : ""}
            </span>
            <span className="text-xs text-ink-soft">
              {new Date(r.created_at).toLocaleDateString()}
            </span>
            {r.status === "pending" ? (
              <span className="ml-auto flex gap-2">
                {(["approve", "reject"] as const).map((a) => (
                  <button
                    key={a}
                    onClick={() =>
                      void adminApi
                        .moderate(r.id, a)
                        .then(() => qc.invalidateQueries({ queryKey: ["admin", "reviews"] }))
                    }
                    className={`rounded-lg px-3 py-1 text-sm font-semibold capitalize ${a === "approve" ? "bg-evergreen text-cream" : "bg-cream-deep"}`}
                  >
                    {a}
                  </button>
                ))}
              </span>
            ) : null}
          </div>
          {r.title ? <p className="mt-2 font-semibold">{r.title}</p> : null}
          <p className="mt-1 text-sm whitespace-pre-line">{r.body}</p>
        </li>
      ))}
    </ul>
  );
}

/** Testing mode: the next N checkouts from this signed-in browser skip Stripe. */
function TestingMode() {
  const settings = useQuery({ queryKey: ["admin", "settings"], queryFn: adminApi.settings });
  const [busy, setBusy] = useState(false);
  const set = async (n: number) => {
    setBusy(true);
    try {
      await adminApi.setFreeOrders(n);
      await settings.refetch();
    } finally {
      setBusy(false);
    }
  };
  const left = settings.data?.freeOrdersLeft ?? 0;
  return (
    <section
      className={`mb-4 flex flex-wrap items-center gap-3 rounded-2xl p-4 ring-1 ${left ? "bg-gold/20 ring-gold" : "bg-paper ring-line"}`}
    >
      <div className="min-w-0 flex-1">
        <div className="font-semibold">
          Testing mode: {left ? `on, ${left} free ${left === 1 ? "order" : "orders"} left` : "off"}
        </div>
        <p className="text-sm text-ink-soft">
          While on, checkout skips payment, but only in a browser signed in here. Customers always
          pay. It turns itself off when the free orders run out.
        </p>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void set(3)}
        className="min-h-11 rounded-xl bg-evergreen px-4 font-semibold text-cream disabled:opacity-60"
      >
        {left ? "Reset to 3 free" : "Turn on (3 free)"}
      </button>
      {left ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void set(0)}
          className="min-h-11 rounded-xl px-4 font-semibold ring-1 ring-line disabled:opacity-60"
        >
          Turn off
        </button>
      ) : null}
    </section>
  );
}
