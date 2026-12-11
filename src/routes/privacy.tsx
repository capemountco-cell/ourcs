import { createFileRoute } from "@tanstack/react-router";

import { Prose } from "@/components/site/Prose";
import { BRAND_NAME, SITE_URL } from "@/lib/brand";

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [{ title: `Privacy · ${BRAND_NAME}` }] }),
  component: Page,
});

function Page() {
  return (
    <Prose title="Privacy" updated="December 2026">
      <p>
        {BRAND_NAME} ({SITE_URL.replace(/^https?:\/\//, "")}) makes personalised animated movies.
        This page explains what we collect to do that, what we do with it and how long we keep it.
      </p>
      <h2>What we collect</h2>
      <ul>
        <li>Your answers to our questions (names, relationships, memories you choose to share).</li>
        <li>Photos you upload of the people and pets in your movie, and any letter you write.</li>
        <li>
          If you order: your email address and payment details, which are handled by Stripe. We
          never see or store your card number.
        </li>
        <li>
          Technical data needed to run the site: a random key in your browser that links you to your
          draft, and a hashed form of your IP address for rate limiting.
        </li>
      </ul>
      <h2>How we use it</h2>
      <p>
        Only to make and deliver your movie and its extras. To do that we send your answers and
        photos to our AI providers: OpenAI for writing, drawing, narration and content safety
        checks, and Replicate for animation and music. They process the data on our behalf and are
        not allowed to use it for anything else. We don't sell your data or use it to train models,
        and we don't send marketing emails.
      </p>
      <p>
        Only upload photos you have the right to use. We check free-text answers and letters with an
        automated safety filter.
      </p>
      <h2>How long we keep it</h2>
      <ul>
        <li>Uploaded photos are deleted as soon as you approve your characters.</li>
        <li>Photos uploaded to adjust a character are deleted right after the redraw.</li>
        <li>Any photo still stored 7 days after you started is deleted.</li>
        <li>
          Previews you don't order, with all their answers and pictures, are deleted 30 days after
          your last change.
        </li>
        <li>
          Your movie and its files stay available on your order page for 12 months after delivery,
          so you can download them, and are then deleted. We keep the order record (date, items,
          amount) for accounting.
        </li>
      </ul>
      <h2>Who can see your movie</h2>
      <p>
        Your order page and share link use long random addresses that can't be guessed. Anyone you
        give a link to can open it. The share link shows the movie only. Your movie only appears on
        our own site if you give us permission.
      </p>
      <h2>Cookies</h2>
      <p>
        We use essential browser storage to keep your draft and order working. Analytics or
        advertising cookies are only used if you allow them; you can change your choice under
        “Cookie settings” at the bottom of any page.
      </p>
      <h2>Your rights</h2>
      <p>
        You can ask us for a copy of your data, or to delete it sooner, at any time. Write to us
        from the help page and include your order link.
      </p>
    </Prose>
  );
}
