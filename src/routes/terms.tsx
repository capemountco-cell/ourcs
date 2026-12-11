import { createFileRoute } from "@tanstack/react-router";

import { Prose } from "@/components/site/Prose";
import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/terms")({
  head: () => ({ meta: [{ title: `Terms · ${BRAND_NAME}` }] }),
  component: Page,
});

function Page() {
  return (
    <Prose title="Terms" updated="December 2026">
      <h2>The service</h2>
      <p>
        {BRAND_NAME} makes a personalised, AI-generated animated movie from your answers and photos.
        You see your characters, poster and story outline free of charge before you pay. After
        payment we write a script for you to approve (with up to two rounds of changes), then
        animate and deliver the movie on your order page, normally within 24 hours of your approval.
      </p>
      <h2>Your content</h2>
      <p>
        By uploading photos you confirm you have the right to use them and the permission of the
        people shown (or their parent or guardian). Don't upload anything unlawful, hateful or
        sexual, or photos of people who haven't agreed. We may refuse or stop an order that breaks
        these rules.
      </p>
      <h2>Prices and payment</h2>
      <p>
        Prices are shown in US dollars and charged once, through Stripe, when you order. There is no
        subscription.
      </p>
      <h2>14-day money-back guarantee</h2>
      <p>
        If you're not happy with your movie, tell us within 14 days of delivery and we'll refund you
        in full.
      </p>
      <h2>Delivery dates</h2>
      <p>
        Orders placed before the deadline shown on the site are delivered before Christmas, provided
        you approve your script in time. AI generation can occasionally take longer; if we can't
        deliver, we refund you.
      </p>
      <h2>Using your movie</h2>
      <p>
        The movie and its extras are yours for personal, non-commercial use: watch, download and
        share them with family and friends. AI-generated output may contain small imperfections.
      </p>
    </Prose>
  );
}
