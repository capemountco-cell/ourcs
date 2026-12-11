import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Loader2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Logo } from "@/components/Logo";
import { SaveLink } from "@/components/SaveLink";
import { api, ApiFailure } from "@/lib/api";
import type { OrderStatus, OrderView } from "@/lib/api-types";
import { BRAND_NAME } from "@/lib/brand";
import { formatPrice } from "@/lib/pricing";

export const Route = createFileRoute("/o/$token")({
  validateSearch: (s: Record<string, unknown>): { paid?: 1 | undefined } =>
    s["paid"] === 1 || s["paid"] === "1" ? { paid: 1 } : {},
  head: () => ({
    meta: [{ title: `Your order · ${BRAND_NAME}` }, { name: "robots", content: "noindex" }],
  }),
  component: OrderPage,
});

// Link-only: this page is where the buyer follows their order, then reviews the script
// (stage 5) and watches the movie (stage 6). Nothing is emailed.
function OrderPage() {
  const { token } = Route.useParams();
  const { paid } = Route.useSearch();
  const [since] = useState(() => Date.now());
  const q = useQuery({
    queryKey: ["order", token],
    queryFn: () => api.order(token),
    // Just back from Stripe: the payment can take a few seconds to confirm.
    refetchInterval: (query) =>
      paid && query.state.data?.status === "pending_payment" && Date.now() - since < 120_000
        ? 3000
        : false,
    retry: (n, e) => !(e instanceof ApiFailure && e.status === 404) && n < 3,
  });
  const [url, setUrl] = useState("");
  useEffect(() => setUrl(window.location.origin + window.location.pathname), []);

  if (q.isPending) return <Shell>{<Spinner />}</Shell>;
  if (q.isError)
    return (
      <Shell>
        <h1 className="font-display text-2xl font-semibold">We couldn't open this order</h1>
        <p className="mt-2 text-ink-soft">
          {q.error instanceof ApiFailure ? q.error.message : "Please check the link and try again."}
        </p>
      </Shell>
    );

  const o = q.data;
  return (
    <Shell>
      <Headline o={o} waiting={!!paid} />
      {o.poster ? (
        <img
          src={o.poster}
          alt={`Movie poster: ${o.title}`}
          className="mx-auto mt-6 w-48 rounded-md shadow-[0_18px_30px_-12px_rgba(10,20,40,0.5)]"
        />
      ) : null}

      {o.status !== "pending_payment" && o.status !== "refunded" && o.status !== "failed" ? (
        <Timeline status={o.status} />
      ) : null}

      <section className="mt-8 rounded-2xl bg-paper p-4 text-left ring-1 ring-line">
        <h2 className="font-semibold">Your order</h2>
        <dl className="mt-2 space-y-1 text-sm">
          {o.items.map((i, n) => (
            <div key={n} className="flex justify-between gap-3">
              <dt>
                {i.label}
                {i.qty > 1 ? ` × ${i.qty}` : ""}
              </dt>
              <dd className="tabular-nums">{formatPrice(i.unitCents * i.qty)}</dd>
            </div>
          ))}
          <div className="flex justify-between border-t border-line pt-2 font-semibold">
            <dt>{o.status === "pending_payment" ? "Total" : "Paid"}</dt>
            <dd className="tabular-nums">{formatPrice(o.totalCents)}</dd>
          </div>
        </dl>
      </section>

      {o.status === "pending_payment" ? null : (
        <SaveLink
          url={url}
          title="Keep this link: your script and movie will appear here"
          note="We don't send emails. Bookmark this page or save the link somewhere safe. Anyone with it can see your order."
        />
      )}
      <p className="mt-6">
        <Link
          to="/p/$token"
          params={{ token: o.previewToken }}
          className="underline underline-offset-4"
        >
          Back to your preview
        </Link>
      </p>
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-dvh bg-cream px-5 py-8 text-center text-ink">
      <div className="mx-auto w-full max-w-md">
        <Logo className="mx-auto mb-6 w-20 text-evergreen" />
        {children}
      </div>
    </main>
  );
}

const Spinner = () => (
  <Loader2 className="mx-auto size-8 animate-spin text-evergreen" aria-label="Loading" />
);

function Headline({ o, waiting }: { o: OrderView; waiting: boolean }) {
  if (o.status === "pending_payment")
    return waiting ? (
      <>
        <Spinner />
        <h1 className="mt-4 font-display text-2xl font-semibold">Confirming your payment…</h1>
        <p className="mt-2 text-ink-soft">This usually takes a few seconds.</p>
      </>
    ) : (
      <>
        <h1 className="font-display text-2xl font-semibold">Your order isn't paid yet</h1>
        <p className="mt-2 text-ink-soft">You can finish it from your preview.</p>
      </>
    );
  if (o.status === "refunded")
    return (
      <>
        <h1 className="font-display text-2xl font-semibold">This order was refunded</h1>
        <p className="mt-2 text-ink-soft">The money is on its way back to you.</p>
      </>
    );
  if (o.status === "failed")
    return (
      <>
        <h1 className="font-display text-2xl font-semibold">
          Something went wrong with this order
        </h1>
        <p className="mt-2 text-ink-soft">
          We've been alerted and will fix it or refund you in full.
        </p>
      </>
    );
  return (
    <>
      <h1 className="font-display text-3xl font-semibold">Thank you!</h1>
      <p className="mt-2 text-ink-soft">
        Your order for <strong className="text-ink">{o.title}</strong> is confirmed.
      </p>
    </>
  );
}

const STEPS: { label: string; note: string; done: OrderStatus[] }[] = [
  {
    label: "Order confirmed",
    note: "Payment received.",
    done: ["paid", "writing_script", "review_script", "animating", "delivered"],
  },
  {
    label: "We write your script",
    note: "Usually within a few hours.",
    done: ["review_script", "animating", "delivered"],
  },
  {
    label: "You approve the script",
    note: "Read it, ask for changes, then approve. It appears on this page.",
    done: ["animating", "delivered"],
  },
  {
    label: "Your movie arrives",
    note: "Within 24 hours of your approval, right here.",
    done: ["delivered"],
  },
];

function Timeline({ status }: { status: OrderStatus }) {
  const current = STEPS.findIndex((s) => !s.done.includes(status));
  return (
    <ol className="mt-8 space-y-4 text-left">
      {STEPS.map((s, i) => {
        const done = s.done.includes(status);
        return (
          <li key={s.label} className="flex gap-3">
            <span
              className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold ${done ? "bg-evergreen text-cream" : i === current ? "border-2 border-evergreen text-evergreen" : "border-2 border-line text-ink-soft"}`}
            >
              {done ? <Check className="size-4" aria-hidden /> : i + 1}
            </span>
            <span>
              <span
                className={`block font-semibold ${done || i === current ? "" : "text-ink-soft"}`}
              >
                {s.label}
              </span>
              <span className="block text-sm text-ink-soft">{s.note}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
