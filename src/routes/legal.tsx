import { createFileRoute } from "@tanstack/react-router";

import { Prose } from "@/components/site/Prose";
import { BRAND_NAME, SITE_URL } from "@/lib/brand";

export const Route = createFileRoute("/legal")({
  head: () => ({ meta: [{ title: `Legal notice · ${BRAND_NAME}` }] }),
  component: Page,
});

// The operator's details are filled in before launch.
function Page() {
  return (
    <Prose title="Legal notice">
      <p>
        {BRAND_NAME} is operated from {SITE_URL.replace(/^https?:\/\//, "")}. The operating
        company's name, address and contact details are published here before launch.
      </p>
      <p>
        Movies, characters and images on this site are generated with AI. Examples shown on our
        pages use AI-generated people, not real customers.
      </p>
    </Prose>
  );
}
