import { describe, expect, it } from "vitest";

import { issueCopy, issueOf, type PhotoFindings } from "./photo-check";

const good: PhotoFindings = {
  real_photo: true,
  people_count: 1,
  face_visible: true,
  face_obscured: false,
  face_large_enough: true,
  too_dark_or_blurry: false,
};

describe("photo check", () => {
  it("passes one clear face", () => {
    expect(issueOf(good)).toBeNull();
  });

  it("reports the most serious issue first", () => {
    expect(issueOf({ ...good, real_photo: false, people_count: 3 })).toBe("not_photo");
    expect(issueOf({ ...good, face_visible: false, people_count: 0 })).toBe("no_face");
    expect(issueOf({ ...good, people_count: 2, face_obscured: true })).toBe("several_people");
    expect(issueOf({ ...good, face_obscured: true, face_large_enough: false })).toBe(
      "face_hidden",
    );
    expect(issueOf({ ...good, face_large_enough: false })).toBe("face_small");
    expect(issueOf({ ...good, too_dark_or_blurry: true })).toBe("dark_blurry");
  });

  it("words the warning for the slot", () => {
    expect(issueCopy("several_people", "Grandma").title).toBe(
      "Grandma's photo has more than one person in it",
    );
    expect(issueCopy("face_small", "Me").title).toBe("The face in your photo is quite small");
    expect(issueCopy("dark_blurry", "My grandchild").title).toBe(
      "Your grandchild's photo is hard to see",
    );
    expect(issueCopy("no_face", "James").title).toBe("We can't see a face in James' photo");
  });
});
