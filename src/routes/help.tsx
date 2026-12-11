import { createFileRoute, Link } from "@tanstack/react-router";

import { Prose } from "@/components/site/Prose";
import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/help")({
  head: () => ({ meta: [{ title: `Help · ${BRAND_NAME}` }] }),
  component: Page,
});

const QA: [string, string][] = [
  [
    "Do I need to pay to see a preview?",
    "No. You answer the questions, add photos, and see your characters, your poster and the story outline for free. You only pay if you want the movie.",
  ],
  [
    "What photos work best?",
    "A clear, well-lit photo of each person's face, looking at the camera, with no sunglasses. One good photo is enough. You can also describe someone instead.",
  ],
  [
    "How long does it take?",
    "The preview takes a few minutes. After you pay, your script is usually ready within a few hours. Once you approve it, the movie arrives within 24 hours.",
  ],
  [
    "Where do I find my order?",
    "On your order page. We don't send emails, so keep the link you saw after paying (bookmark it or save it somewhere safe). Your preview page also links to it.",
  ],
  [
    "Can I change the story?",
    "Yes. Before animation you read the script and can ask for changes to any chapter, up to two rounds.",
  ],
  ["What if I'm not happy?", "Tell us within 14 days of delivery and we'll refund you in full."],
  [
    "What happens to my photos?",
    "They're deleted as soon as you approve your characters. See the privacy page for details.",
  ],
];

function Page() {
  return (
    <Prose title="Help">
      {QA.map(([q, a]) => (
        <section key={q}>
          <h2>{q}</h2>
          <p>{a}</p>
        </section>
      ))}
      <h2>Still need help?</h2>
      <p>
        Write to us at <a href="mailto:help@ourchristmasstory.org">help@ourchristmasstory.org</a>{" "}
        with your order link and we'll get back to you. You can also read our{" "}
        <Link to="/privacy">privacy policy</Link> and <Link to="/terms">terms</Link>.
      </p>
    </Prose>
  );
}
