import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

import { Logo } from "@/components/Logo";
import { api, ApiFailure } from "@/lib/api";
import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/s/$token")({
  head: () => ({
    meta: [
      { title: `A Christmas movie for you · ${BRAND_NAME}` },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SharePage,
});

// What the stocking card's QR code opens: the movie and nothing else of the order.
function SharePage() {
  const { token } = Route.useParams();
  const q = useQuery({
    queryKey: ["share", token],
    queryFn: () => api.share(token),
    retry: (n, e) => !(e instanceof ApiFailure && e.status === 404) && n < 3,
  });
  const [small, setSmall] = useState(false);
  useEffect(() => setSmall(window.matchMedia("(max-width: 640px)").matches), []);

  return (
    <main className="min-h-dvh bg-navy px-5 py-8 text-center text-cream">
      <div className="mx-auto w-full max-w-4xl">
        <Logo className="mx-auto mb-6 w-20 text-gold" />
        {q.isPending ? (
          <Loader2 className="mx-auto size-8 animate-spin text-gold" aria-label="Loading" />
        ) : q.isError ? (
          <>
            <h1 className="font-display text-2xl font-semibold">This movie isn't here</h1>
            <p className="mt-2 text-cream/75">
              {q.error instanceof ApiFailure ? q.error.message : "Please check the link."}
            </p>
          </>
        ) : (
          <>
            <h1 className="font-display text-3xl font-semibold sm:text-4xl">{q.data.title}</h1>
            {q.data.tagline ? (
              <p className="mt-2 font-display text-lg text-cream/80 italic">{q.data.tagline}</p>
            ) : null}
            {q.data.video || q.data.videoMobile ? (
              <video
                controls
                playsInline
                preload="metadata"
                poster={q.data.poster ?? undefined}
                src={
                  (small ? q.data.videoMobile : q.data.video) ??
                  q.data.video ??
                  q.data.videoMobile ??
                  undefined
                }
                className="mt-6 aspect-video w-full rounded-2xl bg-black shadow-2xl"
              >
                <track kind="captions" />
              </video>
            ) : null}
            <p className="mt-10 text-cream/80">Want to make one for someone you love?</p>
            <Link
              to="/"
              className="mt-3 inline-flex min-h-tap items-center rounded-2xl bg-gold px-6 font-semibold text-navy"
            >
              Make my movie
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
