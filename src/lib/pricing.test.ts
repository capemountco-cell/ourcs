import { describe, expect, it } from "vitest";

import {
  BUNDLE_SAVING_CENTS,
  deadlineLabel,
  normalizeAddons,
  orderDeadline,
  quote,
} from "./pricing";

describe("pricing", () => {
  it("bundle saving is 9.80", () => expect(BUNDLE_SAVING_CENTS).toBe(980));

  it("folds the three parts into the bundle and drops junk", () => {
    expect(normalizeAddons(["letter", "song", "picture_book", "nope", "song"], false)).toEqual([
      "bundle",
    ]);
    expect(normalizeAddons(["bundle", "letter"], false)).toEqual(["bundle"]);
    expect(normalizeAddons(["bedtime_story", "letter"], false)).toEqual(["letter"]);
    expect(normalizeAddons(["bedtime_story", "letter"], true)).toEqual(["letter", "bedtime_story"]);
    expect(normalizeAddons("song", true)).toEqual([]);
  });

  it("totals", () => {
    expect(quote({ length: "90s", addons: [], extraKids: 0, kids: false }).totalCents).toBe(4990);
    const q = quote({
      length: "180s",
      addons: ["song", "picture_book", "letter", "bedtime_story"],
      extraKids: 2,
      kids: true,
    });
    expect(q.addons).toEqual(["bundle", "bedtime_story"]);
    expect(q.deliverables).toEqual(["song", "picture_book", "letter", "bedtime_story"]);
    expect(q.totalCents).toBe(6990 + 3990 + 1290 + 2 * 490);
    expect(q.items.at(-1)).toMatchObject({ id: "extra_kids", qty: 2, unitCents: 490 });
  });

  it("rejects an unknown length", () => {
    expect(() =>
      quote({ length: "60s" as never, addons: [], extraKids: 0, kids: false }),
    ).toThrow();
  });

  it("deadline defaults to Dec 21 23:59 PT", () => {
    const d = orderDeadline(undefined);
    expect(deadlineLabel(d)).toBe("December 21, 11:59 p.m. PT");
  });
});
