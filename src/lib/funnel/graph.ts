// Declarative funnel graph. Every screen of /create is a node here; the UI is a
// generic renderer over it. Option labels are transcribed from the reference
// (docs/flow-spec.md). Nodes marked UNOBSERVED are our proposed defaults.

import {
  branchOf,
  choiceValue,
  extrasOf,
  getAt,
  grandkidsCount,
  kidsCount,
  MAX_KIDS,
  peopleOf,
  petsOf,
  pronounsOf,
} from "./answers";
import type {
  AppearanceField,
  Answers,
  Branch,
  Ctx,
  Field,
  FunnelNode,
  Option,
  PhotoSlot,
  Text,
} from "./types";

export const START = "who_for";

/**
 * N per branch. Step 1 is shown "of 19" before the branch is known.
 * One less than the reference flow: we have no email step (the preview is a link).
 */
export const TOTAL_STEPS: Record<Branch, number> = { partner: 17, child: 15, grandchild: 16 };
export const PRE_BRANCH_TOTAL = 19;

const PREFIX: Record<Branch, string> = { partner: "p_", child: "c_", grandchild: "g_" };

// ---------------------------------------------------------------------------
// helpers

const nodes = new Map<string, FunnelNode>();
function add(n: FunnelNode) {
  if (nodes.has(n.id)) throw new Error(`duplicate funnel node ${n.id}`);
  nodes.set(n.id, n);
}
const to = (id: string | null) => () => id;
const opts = (...labels: [string, string, string?][]): Option[] =>
  labels.map(([id, label, icon]) => (icon ? { id, label, icon } : { id, label }));

/** next() for a node inside a dynamic sequence: the following id, else `after`. */
function seqNext(list: (a: Answers) => string[], self: string, after: string) {
  return (a: Answers) => {
    const l = list(a);
    const i = l.indexOf(self);
    return (i >= 0 ? l[i + 1] : undefined) ?? after;
  };
}

function personLabel(person: string, ctx: Ctx): string {
  if (person === "me") return "you";
  if (person === "partner") return "your partner";
  if (person === "child")
    return branchOf(ctx.answers) === "grandchild" ? "your grandchild" : "your child";
  if (person === "grandma") return "Grandma";
  if (person === "grandpa") return "Grandpa";
  const m = /^kid_(\d+)$/.exec(person);
  if (m) return ctx.name(`kids.${m[1]}`) ?? `child ${Number(m[1]) + 1}`;
  return person;
}

// ---------------------------------------------------------------------------
// shared option sets

const AGES = opts(
  ["le_3", "Up to 3"],
  ["4_5", "4 to 5"],
  ["6_7", "6 to 7"],
  ["8_10", "8 to 10"],
  ["11_17", "11 to 17"],
  ["adult", "Adult"],
);

const SETTINGS = opts(
  ["dragons", "Castle with dragons"],
  ["pirates", "Pirates on the high seas"],
  ["forest", "Enchanted forest with animals"],
  ["space", "Outer space with planets"],
);

const KID_OCCASIONS = opts(
  ["christmas", "Christmas"],
  ["birthday", "Birthday"],
  ["proud", "Proud of you"],
  ["say_i_love_you", "To say I love you"],
  ["just_because", "Just because"],
);

const DOG_BREEDS = opts(
  ["mixed", "Mixed breed"],
  ["labrador", "Labrador"],
  ["golden", "Golden Retriever"],
  ["frenchie", "French Bulldog"],
  ["aussie", "Australian Shepherd"],
  ["dachshund", "Dachshund"],
  ["german_shepherd", "German Shepherd"],
  ["chihuahua", "Chihuahua"],
);
const DOG_COATS: Option[] = [
  { id: "black", label: "Black", swatch: "#1c1a19" },
  { id: "brown", label: "Brown", swatch: "#6b4426" },
  { id: "light_brown", label: "Light brown", swatch: "#c08f55" },
  { id: "cream", label: "White or cream", swatch: "#f1e6d6" },
  { id: "gray", label: "Gray", swatch: "#8b8b88" },
  { id: "spotted", label: "Spotted", swatch: "split:#1c1a19,#f4f1ec" },
];
const CAT_BREEDS = opts(
  ["domestic", "Domestic shorthair"],
  ["british", "British Shorthair"],
  ["maine_coon", "Maine Coon"],
  ["ragdoll", "Ragdoll"],
  ["siamese", "Siamese"],
  ["persian", "Persian"],
);
const CAT_COATS: Option[] = [
  { id: "tabby", label: "Tabby", swatch: "#8a6a48" },
  { id: "orange", label: "Orange", swatch: "#c7814a" },
  { id: "black", label: "Black", swatch: "#1c1a19" },
  { id: "white", label: "White", swatch: "#f4f1ec" },
  { id: "gray", label: "Gray", swatch: "#8b8b88" },
  { id: "spotted", label: "Spotted", swatch: "split:#1c1a19,#f4f1ec" },
];

const PARTNER_CHIPS = [
  { id: "song", label: "Our song", insert: "Our song:" },
  { id: "nicknames", label: "Nicknames", insert: "Our nicknames:" },
  { id: "saying", label: "Our saying", insert: "Our saying:" },
  { id: "ritual", label: "Our ritual", insert: "Our ritual:" },
  { id: "dream", label: "Our dream", insert: "Our dream:" },
  { id: "food", label: "Favorite food", insert: "Favorite food:" },
  { id: "christmas", label: "Christmas", insert: "Christmas:" },
];
// UNOBSERVED: kid wording of the same chips.
const KID_CHIPS = [
  { id: "toy", label: "Favorite toy", insert: "Favorite toy:" },
  { id: "nickname", label: "Nickname", insert: "Nickname:" },
  { id: "food", label: "Favorite food", insert: "Favorite food:" },
  { id: "friend", label: "Best friend", insert: "Best friend:" },
  { id: "ritual", label: "Our ritual", insert: "Our ritual:" },
  { id: "christmas", label: "Christmas", insert: "Christmas:" },
];

// Appearance fallback (our addition): asked when a person has no photo.
const SKIN: Option[] = [
  { id: "very_light", label: "Very light", swatch: "#f6dcc8" },
  { id: "light", label: "Light", swatch: "#e9bf9d" },
  { id: "medium", label: "Medium", swatch: "#c99672" },
  { id: "tan", label: "Tan", swatch: "#a8714c" },
  { id: "brown", label: "Brown", swatch: "#7b4c30" },
  { id: "dark", label: "Dark", swatch: "#4a2c1c" },
];
const HAIR: Option[] = [
  { id: "black", label: "Black", swatch: "#1c1a19" },
  { id: "brown", label: "Brown", swatch: "#5a3a22" },
  { id: "blonde", label: "Blonde", swatch: "#d9b46a" },
  { id: "red", label: "Red", swatch: "#a8461f" },
  { id: "gray", label: "Gray", swatch: "#9a9894" },
  { id: "white", label: "White", swatch: "#eeeae4" },
];
function appearanceFields(person: string): AppearanceField[] {
  const adult =
    person === "me" || person === "partner" || person === "grandma" || person === "grandpa";
  const f: AppearanceField[] = [];
  // Only asked where the answers don't already say (partner has pronouns, the child a gender).
  if (person === "me")
    f.push({
      key: "look",
      label: "Draw me as",
      options: opts(["man", "A man"], ["woman", "A woman"]),
    });
  if (person.startsWith("kid_"))
    f.push({ key: "look", label: "Draw as", options: opts(["boy", "A boy"], ["girl", "A girl"]) });
  f.push(
    { key: "skin_tone", label: "Skin tone", options: SKIN },
    { key: "hair_color", label: "Hair color", options: HAIR },
    {
      key: "hair_length",
      label: "Hair length",
      options: opts(
        ["short", "Short"],
        ["medium", "Medium"],
        ["long", "Long"],
        ["none", "Shaved or bald"],
      ),
    },
    { key: "glasses", label: "Glasses", options: opts(["yes", "Glasses"], ["no", "No glasses"]) },
  );
  if (adult)
    f.push({
      key: "facial_hair",
      label: "Facial hair",
      options: opts(
        ["none", "None"],
        ["stubble", "Stubble"],
        ["beard", "Beard"],
        ["mustache", "Mustache"],
      ),
    });
  return f;
}

function addAppearance(
  P: string,
  branch: Branch,
  person: string,
  followupOf: string,
  next: (a: Answers) => string | null,
) {
  add({
    id: `${P}appearance_${person}`,
    branch,
    type: "appearance",
    heading: (ctx) =>
      person === "me"
        ? "How should we draw you?"
        : `How should we draw ${personLabel(person, ctx)}?`,
    sub: "No photo, no problem. A few details are enough.",
    writes: `appearance.${person}`,
    appearance: { person, fields: appearanceFields(person) },
    followupOf,
    next,
  });
}

/** People on the photo step without a photo, as appearance node ids. */
function missingPhotoIds(P: string, people: (a: Answers) => string[]) {
  return (a: Answers) =>
    people(a)
      .filter((p) => getAt(a, `photos.${p}`) === null)
      .map((p) => `${P}appearance_${p}`);
}

// ---------------------------------------------------------------------------
// "Who else is in the movie" + its dynamic follow-up chain (shared by all branches)

function addExtras(P: string, branch: Branch, stepIndex: number, after: string) {
  const parent = `${P}extras`;
  const chain = (a: Answers): string[] => {
    const pets = petsOf(a);
    const kids = kidsCount(a);
    const pickedKids = branch !== "grandchild" && extrasOf(a).includes("kids");
    const l: string[] = [];
    if (pickedKids) l.push(`${P}x_kids_count`);
    if (pets.length || pickedKids || kids > 0) l.push(`${P}x_names`);
    if (pets.includes("dog")) l.push(`${P}x_dog_breed`, `${P}x_dog_coat`);
    if (pets.includes("cat")) l.push(`${P}x_cat_breed`, `${P}x_cat_coat`);
    if (kids > 0) {
      l.push(`${P}x_kids_photos`);
      for (let i = 0; i < kids; i++)
        if (getAt(a, `photos.kid_${i}`) === null) l.push(`${P}appearance_kid_${i}`);
    }
    return l;
  };
  const nx = (self: string) => seqNext(chain, self, after);

  add({
    id: parent,
    branch,
    type: "multi_check",
    heading: "Who else has to be in the movie?",
    sub: "Pick as many as you like.",
    writes: "extras",
    // Grandchildren are counted up front, so that branch has no "Kids" pick.
    options: [
      { id: "dog", label: "A dog", icon: "Dog" },
      { id: "cat", label: "A cat", icon: "Cat" },
      ...(branch === "grandchild"
        ? []
        : [{ id: "kids", label: "Kids", icon: "Baby", note: "+ $4.90 per child" }]),
      { id: "none", label: "No one else", icon: "Heart", exclusive: true },
    ],
    stepIndex,
    next: (a) => chain(a)[0] ?? after,
  });
  // UNOBSERVED: how many kids.
  add({
    id: `${P}x_kids_count`,
    branch,
    type: "chip_grid",
    heading: "How many kids?",
    writes: "kids.count",
    options: Array.from({ length: MAX_KIDS }, (_, i) => ({
      id: String(i + 1),
      label: String(i + 1),
    })),
    followupOf: parent,
    next: nx(`${P}x_kids_count`),
  });
  add({
    id: `${P}x_names`,
    branch,
    type: "multi_text",
    heading: "What are their names?",
    fields: ({ answers }) => {
      const f: Field[] = [];
      if (petsOf(answers).includes("dog"))
        f.push({ key: "names.dog", label: "Dog's name", maxLength: 40 });
      if (petsOf(answers).includes("cat"))
        f.push({ key: "names.cat", label: "Cat's name", maxLength: 40 });
      for (let i = 0; i < kidsCount(answers); i++)
        f.push({
          key: `names.kids.${i}`,
          label:
            branch === "grandchild"
              ? `Grandchild ${i + 2}'s name`
              : kidsCount(answers) > 1
                ? `Child ${i + 1}'s name`
                : "Child's name",
          maxLength: 40,
        });
      return f;
    },
    followupOf: parent,
    next: nx(`${P}x_names`),
  });
  add({
    id: `${P}x_dog_breed`,
    branch,
    type: "chip_grid",
    heading: "What breed is the dog?",
    writes: "dog.breed",
    options: DOG_BREEDS,
    writeOwn: true,
    followupOf: parent,
    next: nx(`${P}x_dog_breed`),
  });
  add({
    id: `${P}x_dog_coat`,
    branch,
    type: "swatch_grid",
    heading: "What color is the dog's coat?",
    writes: "dog.coat",
    options: DOG_COATS,
    writeOwn: true,
    followupOf: parent,
    next: nx(`${P}x_dog_coat`),
  });
  add({
    id: `${P}x_cat_breed`,
    branch,
    type: "chip_grid",
    heading: "What breed is the cat?",
    writes: "cat.breed",
    options: CAT_BREEDS,
    writeOwn: true,
    followupOf: parent,
    next: nx(`${P}x_cat_breed`),
  });
  add({
    id: `${P}x_cat_coat`,
    branch,
    type: "swatch_grid",
    heading: "What color is the cat's coat?",
    writes: "cat.coat",
    options: CAT_COATS,
    writeOwn: true,
    followupOf: parent,
    next: nx(`${P}x_cat_coat`),
  });
  // UNOBSERVED: one photo slot per kid.
  add({
    id: `${P}x_kids_photos`,
    branch,
    type: "photo_slots",
    heading:
      branch === "grandchild"
        ? ({ answers }) =>
            kidsCount(answers) > 1
              ? "Add a photo of each of your other grandchildren"
              : "Add a photo of your other grandchild"
        : "Add a photo of each child",
    sub: "A clear photo where they're easy to see.",
    slots: ({ answers, name }) =>
      Array.from({ length: kidsCount(answers) }, (_, i) => ({
        person: `kid_${i}`,
        label:
          name(`kids.${i}`) ?? (branch === "grandchild" ? `Grandchild ${i + 2}` : `Child ${i + 1}`),
      })),
    followupOf: parent,
    next: nx(`${P}x_kids_photos`),
  });
  for (let i = 0; i < MAX_KIDS; i++)
    addAppearance(P, branch, `kid_${i}`, parent, nx(`${P}appearance_kid_${i}`));
}

/** Photo step plus the appearance chain for anyone skipped. */
function addPhotos(
  P: string,
  branch: Branch,
  stepIndex: number,
  slots: (a: Answers) => PhotoSlot[],
  heading: Text,
  after: string,
) {
  const id = `${P}photos`;
  const people = (a: Answers) => slots(a).map((s) => s.person);
  const chain = missingPhotoIds(P, people);
  add({
    id,
    branch,
    type: "photo_slots",
    heading,
    sub: "One clear photo per person works best, ideally with them on their own.",
    slots: ({ answers }) => slots(answers),
    stepIndex,
    next: (a) => chain(a)[0] ?? after,
  });
  for (const person of ["partner", "me", "child", "grandma", "grandpa"]) {
    if (!nodes.has(`${P}appearance_${person}`))
      addAppearance(P, branch, person, id, seqNext(chain, `${P}appearance_${person}`, after));
  }
}

function addTail(P: string, branch: Branch, first: number) {
  const ids = ["gen_characters", "gen_poster", "length"] as const;
  const headings = [
    "We're drawing your characters",
    "Your movie poster",
    "How long should your fairy tale be?",
  ];
  ids.forEach((t, i) =>
    add({
      id: `${P}${t}`,
      branch,
      type: "tail",
      heading: headings[i] ?? t,
      writes: t === "length" ? "length" : `tail.${t}`,
      stepIndex: first + i,
      next: to(i < ids.length - 1 ? `${P}${ids[i + 1]}` : null),
    }),
  );
}

// ---------------------------------------------------------------------------
// Step 1

add({
  id: START,
  branch: "all",
  type: "image_select",
  eyebrow: "Your story, as an animated movie",
  heading: "Who is this movie for?",
  sub: "About 7 minutes · Free preview",
  writes: "who_for",
  artGroup: "who_for",
  options: opts(
    ["boyfriend_husband", "My boyfriend or husband"],
    ["girlfriend_wife", "My girlfriend or wife"],
    ["child", "My child"],
    ["grandchild", "My grandchild"],
  ),
  stepIndex: 1,
  next: (a) => {
    const b = branchOf(a);
    return b === "partner"
      ? "p_occasion"
      : b === "child"
        ? "c_occasion"
        : b === "grandchild"
          ? "g_from"
          : null;
  },
});

// ---------------------------------------------------------------------------
// Partner branch (N = 18)

{
  const B: Branch = "partner";
  add({
    id: "p_occasion",
    branch: B,
    type: "image_select",
    heading: "What's the occasion?",
    writes: "occasion",
    artGroup: "p_occasion",
    options: opts(
      ["christmas", "Christmas"],
      ["say_i_love_you", "To say I love you"],
      ["birthday", "Birthday"],
      ["anniversary", "Our anniversary"],
      ["wedding_anniversary", "Wedding anniversary"],
      ["just_because", "Just because"],
    ),
    stepIndex: 2,
    next: to("p_together"),
  });
  add({
    id: "p_together",
    branch: B,
    type: "chip_grid",
    heading: "How long have you been together?",
    writes: "together_for",
    options: opts(
      ["lt_1", "Less than a year", "Sprout"],
      ["1_5", "1 to 5 years", "Hourglass"],
      ["6_15", "6 to 15 years", "TreeDeciduous"],
      ["16_30", "16 to 30 years", "House"],
      ["gt_30", "More than 30 years", "Infinity"],
    ),
    stepIndex: 3,
    next: to("p_met"),
  });

  const MET: Record<string, [string, string, Option[]]> = {
    work: [
      "At work",
      "How did you meet your partner at work?",
      opts(
        ["same_team", "On the same team", "BriefcaseBusiness"],
        ["first_day", "On the very first day", "Sprout"],
        ["departments", "In different departments", "Building2"],
        ["work_party", "At a work party", "PartyPopper"],
      ),
    ],
    friends: [
      "Through friends",
      "Where did you first see your partner?",
      opts(
        ["party", "At a party", "PartyPopper"],
        ["friends_place", "At a friend's place", "House"],
        ["dinner", "At a dinner with friends", "ChefHat"],
        ["set_up", "We were set up", "Heart"],
      ),
    ],
    online: [
      "Online or on a dating app",
      "Where did you first meet in person?",
      opts(
        ["walk", "On a walk", "MapPin"],
        ["cafe", "At a café or restaurant", "Coffee"],
        ["our_place", "At one of our places", "House"],
        ["festival", "At a festival or market", "PartyPopper"],
      ),
    ],
    school: [
      "At school or college",
      "Where exactly did you meet?",
      opts(
        ["same_class", "In the same class", "GraduationCap"],
        ["playground", "On the playground", "Users"],
        ["college", "In college", "BookOpen"],
        ["tutoring", "At tutoring", "Lightbulb"],
      ),
    ],
    party: [
      "At a party",
      "What kind of party was it?",
      opts(
        ["birthday", "A birthday", "Cake"],
        ["wedding", "A wedding", "Church"],
        ["night_out", "A house party or a night out", "Music"],
        ["town_festival", "A town festival", "PartyPopper"],
      ),
    ],
    vacation: [
      "On vacation",
      "Where was that vacation?",
      opts(
        ["beach", "At the beach"],
        ["mountains", "In the mountains"],
        ["new_city", "In a new city"],
        ["cruise", "On a cruise"],
      ),
    ],
    elsewhere: [
      "Somewhere else",
      "Where did you first see your partner?",
      opts(
        ["dancing", "Out dancing", "Music"],
        ["festival", "At a festival", "PartyPopper"],
        ["kids", "We've known each other since we were kids", "Smile"],
        ["hobby", "Through a hobby or sports", "Dumbbell"],
        ["chance", "By pure chance", "Clover"],
      ),
    ],
  };
  add({
    id: "p_met",
    branch: B,
    type: "image_select",
    heading: "Where did you meet your partner?",
    writes: "met_where",
    artGroup: "p_met",
    options: Object.entries(MET).map(([id, [label]]) => ({ id, label })),
    stepIndex: 4,
    next: (a) => {
      const v = choiceValue(a, "met_where");
      return v && v in MET ? `p_met_${v}` : "p_start";
    },
  });
  for (const [id, [, heading, options]] of Object.entries(MET)) {
    add({
      id: `p_met_${id}`,
      branch: B,
      type: "icon_select",
      heading,
      writes: "met_detail",
      options,
      writeOwn: true,
      followupOf: "p_met",
      next: to("p_start"),
    });
  }

  add({
    id: "p_start",
    branch: B,
    type: "image_select",
    heading: "How did it all start?",
    writes: "how_started",
    artGroup: "p_start",
    writeOwn: true,
    options: opts(
      ["first_sight", "Love at first sight"],
      ["friends_first", "Friends first, then more"],
      ["fate", "Fate gave us a nudge"],
      ["took_a_while", "It took a while"],
    ),
    stepIndex: 5,
    next: to("p_noticed"),
  });
  add({
    id: "p_noticed",
    branch: B,
    type: "icon_select",
    heading: "What did you notice first about your partner?",
    writes: "noticed_first",
    writeOwn: true,
    options: ({ p }) => [
      { id: "eyes", label: "The eyes", icon: "Heart" },
      { id: "smile", label: "The smile", icon: "Smile" },
      { id: "voice", label: "The voice", icon: "Music" },
      { id: "moves", label: `The way ${p.subj} moves`, icon: "Award" },
    ],
    followupOf: "p_start",
    next: to("p_laugh"),
  });

  // Follow-ups: only "first_date" is observed; the rest are UNOBSERVED proposals.
  const LAUGH: Record<string, [Text, Text, Option[] | ((ctx: Ctx) => Option[])]> = {
    nervous: [
      "One of us was a nervous wreck when we first met",
      "Who was the nervous wreck?",
      ({ p }) =>
        opts(
          ["me", "I was"],
          ["them", `${p.Subj} was`],
          ["both", "We both were"],
          ["debate", "We still argue about it"],
        ),
    ],
    first_date: [
      "Something went wrong on our first date",
      "What went wrong?",
      opts(
        ["burned", "Something got burned", "ChefHat"],
        ["spilled", "Something got spilled", "Coffee"],
        ["late", "Late or in the wrong place", "MapPin"],
        ["accident", "A little accident", "Shield"],
      ),
    ],
    quirk: [
      ({ p }) => `${p.Poss} lovable quirk`,
      ({ p }) => `What's ${p.poss} lovable quirk?`,
      opts(
        ["late", "Always running late"],
        ["sings", "Sings everywhere"],
        ["animals", "Talks to every animal"],
        ["collects", "Collects odd things"],
      ),
    ],
    pet: [
      "Our pet got up to something",
      "What did the pet get up to?",
      opts(
        ["stole_food", "Stole food from the table"],
        ["ran_off", "Ran off on a walk"],
        ["ruined", "Ruined something important"],
        ["photobomb", "Photobombed a big moment"],
      ),
    ],
    misunderstanding: [
      "A big misunderstanding",
      "What was it about?",
      opts(
        ["message", "A message read the wrong way"],
        ["date_mixup", "A mix-up about a date"],
        ["was_it_a_date", "One of us didn't know it was a date"],
        ["gift", "A gift gone wrong"],
      ),
    ],
  };
  add({
    id: "p_laugh",
    branch: B,
    type: "image_select",
    heading: "What do you still laugh about?",
    writes: "still_laugh",
    artGroup: "p_laugh",
    writeOwn: true,
    options: Object.entries(LAUGH).map(([id, [label]]) => ({ id, label })),
    stepIndex: 6,
    next: (a) => {
      const v = choiceValue(a, "still_laugh");
      return v && v in LAUGH ? `p_laugh_${v}` : "p_sums";
    },
  });
  for (const [id, [, heading, options]] of Object.entries(LAUGH)) {
    add({
      id: `p_laugh_${id}`,
      branch: B,
      type: "icon_select",
      heading,
      writes: "still_laugh_detail",
      options,
      writeOwn: true,
      followupOf: "p_laugh",
      next: to("p_sums"),
    });
  }

  // Follow-ups: only "laughing" is observed; the rest are UNOBSERVED proposals.
  const SUMS: Record<string, [string, string, Option[]]> = {
    laughing: [
      "Laughing together",
      "What makes you laugh the most?",
      opts(
        ["game_nights", "Game nights", "Lightbulb"],
        ["old_stories", "Old stories", "BookOpen"],
        ["inside_jokes", "Your own inside jokes", "MessageCircle"],
        ["kids_pets", "Kids or pets", "Smile"],
      ),
    ],
    traveling: [
      "Traveling together",
      "What was your favorite trip?",
      opts(
        ["beach", "A beach trip"],
        ["city", "A city break"],
        ["road_trip", "A road trip"],
        ["snow", "Somewhere snowy"],
      ),
    ],
    cozy: [
      "Cozy nights in",
      "What makes a perfect night in?",
      opts(
        ["movies", "Movie marathons"],
        ["games", "Board games"],
        ["reading", "Reading side by side"],
        ["cocoa", "Blankets and hot cocoa"],
      ),
    ],
    cooking: [
      "Cooking together",
      "What do you love cooking together?",
      opts(
        ["pasta", "Pasta night"],
        ["cookies", "Christmas cookies"],
        ["breakfast", "Sunday breakfast"],
        ["new", "Something new every time"],
      ),
    ],
    there: [
      "Being there for each other",
      "When did you show up for each other most?",
      opts(
        ["tough_time", "Through a tough time"],
        ["move", "A big move"],
        ["new_job", "A new job"],
        ["every_day", "Every single day"],
      ),
    ],
    family: [
      "Our family",
      "Who makes up your family?",
      opts(
        ["kids", "Our kids"],
        ["pets", "Our pets"],
        ["kids_pets", "Kids and pets"],
        ["extended", "Our big extended family"],
      ),
    ],
  };
  add({
    id: "p_sums",
    branch: B,
    type: "image_select",
    heading: "What sums up the two of you today?",
    writes: "sums_up",
    artGroup: "p_sums",
    writeOwn: true,
    options: Object.entries(SUMS).map(([id, [label]]) => ({ id, label })),
    stepIndex: 7,
    next: (a) => {
      const v = choiceValue(a, "sums_up");
      return v && v in SUMS ? `p_sums_${v}` : "p_feel";
    },
  });
  for (const [id, [, heading, options]] of Object.entries(SUMS)) {
    add({
      id: `p_sums_${id}`,
      branch: B,
      type: "icon_select",
      heading,
      writes: "sums_up_detail",
      options,
      writeOwn: true,
      followupOf: "p_sums",
      next: to("p_feel"),
    });
  }

  add({
    id: "p_feel",
    branch: B,
    type: "image_select",
    heading: "What should your partner feel at the end?",
    writes: "feel_end",
    artGroup: "p_feel",
    options: ({ p }) =>
      opts(
        ["love", `How much I love ${p.obj}`],
        ["grateful", "How grateful I am"],
        ["anything", "That together we can do anything"],
        ["best_to_come", "That the best is yet to come"],
      ),
    stepIndex: 8,
    next: to("p_photos"),
  });
  addPhotos(
    "p_",
    B,
    9,
    () => [
      { person: "partner", label: "My partner" },
      { person: "me", label: "Me" },
    ],
    "Show us photos of you two",
    "p_partner_name",
  );
  add({
    id: "p_partner_name",
    branch: B,
    type: "short_text",
    heading: ({ p }) => `What's ${p.poss} name?`,
    writes: "names.partner",
    photoOf: "partner",
    stepIndex: 10,
    next: to("p_extras"),
  });
  addExtras("p_", B, 11, "p_tone");
  add({
    id: "p_tone",
    branch: B,
    type: "image_select",
    heading: "How should your movie feel?",
    writes: "tone",
    artGroup: "p_tone",
    options: opts(["romantic", "Romantic"], ["funny", "Funny"], ["adventurous", "Adventurous"]),
    stepIndex: 12,
    next: to("p_must"),
  });
  add({
    id: "p_must",
    branch: B,
    type: "long_text_chips",
    heading: "What's a must-have in your movie?",
    writes: "must_have",
    skippable: true,
    placeholder: "For example: the song from our first dance, our summer road trips.",
    chips: PARTNER_CHIPS,
    stepIndex: 13,
    next: to("p_my_name"),
  });
  add({
    id: "p_my_name",
    branch: B,
    type: "short_text",
    heading: "And what's your name?",
    writes: "names.me",
    photoOf: "me",
    stepIndex: 14,
    next: to("p_gen_characters"),
  });
  addTail("p_", B, 15);
}

// ---------------------------------------------------------------------------
// Child and grandchild branches

const LOVES: Record<string, [string, string, Option[]]> = {
  animals: [
    "Animals",
    "Which animal does your child love most?",
    opts(
      ["dinosaurs", "Dinosaurs"],
      ["horses", "Horses"],
      ["dogs", "Dogs"],
      ["cats", "Cats"],
      ["unicorns", "Unicorns"],
    ),
  ],
  vehicles: [
    "Cars, trucks and trains",
    "Which vehicle does your child love most?",
    opts(
      ["excavators", "Excavators"],
      ["fire_trucks", "Fire trucks"],
      ["tractors", "Tractors"],
      ["trains", "Trains"],
      ["police_cars", "Police cars"],
    ),
  ],
  knights: [
    "Knights and princesses",
    "What would your child most like to be?",
    opts(
      ["knight", "A knight"],
      ["royal", "A prince or princess"],
      ["dragon_friend", "A dragon's best friend"],
      ["wizard", "A wizard or fairy"],
    ),
  ],
  space: [
    "Outer space",
    "What does your child love most about space?",
    opts(["rockets", "Rockets"], ["planets", "Planets"], ["stars", "Stars"], ["aliens", "Aliens"]),
  ],
  drawing: [
    "Drawing and crafts",
    "What does your child love to draw or make most?",
    opts(
      ["animals", "Animals"],
      ["houses", "Houses and castles"],
      ["family", "The family"],
      ["rainbows", "Rainbows and flowers"],
    ),
  ],
  music: [
    "Music and dancing",
    "How does your child love to make music?",
    opts(
      ["singing", "Singing"],
      ["dancing", "Dancing"],
      ["drumming", "Drumming"],
      ["instrument", "Playing an instrument"],
    ),
  ],
};

function addKidBranch(B: "child" | "grandchild") {
  const P = PREFIX[B];
  const word = B === "grandchild" ? "grandchild" : "child";
  const s0 = B === "grandchild" ? 1 : 0; // grandchild has the extra "from" step
  const kidWord = (t: string) => t.replace("your child", `your ${word}`);
  // Several grandchildren: the questions are about all of them, or about the oldest.
  const many = (a: Answers) => B === "grandchild" && grandkidsCount(a) > 1;
  const kidsWord = (t: string) =>
    t
      .replace("does your child", "do your grandchildren")
      .replace("your child", "your grandchildren");

  if (B === "grandchild") {
    add({
      id: "g_from",
      branch: B,
      type: "image_select",
      heading: "Who is the movie from?",
      writes: "from",
      artGroup: "g_from",
      options: opts(
        ["both", "From Grandma and Grandpa"],
        ["grandma", "From Grandma"],
        ["grandpa", "From Grandpa"],
      ),
      stepIndex: 2,
      next: to("g_count"),
    });
    // UNOBSERVED: how many grandchildren star. The oldest is the main character.
    add({
      id: "g_count",
      branch: B,
      type: "chip_grid",
      heading: "How many grandchildren are in the movie?",
      sub: "The first is included. Each extra grandchild is + $4.90.",
      writes: "grandkids.count",
      options: Array.from({ length: MAX_KIDS }, (_, i) => ({
        id: String(i + 1),
        label: String(i + 1),
      })),
      followupOf: "g_from",
      next: to("g_occasion"),
    });
  }
  add({
    id: `${P}occasion`,
    branch: B,
    type: "image_select",
    heading: "What's the occasion?",
    writes: "occasion",
    artGroup: "kid_occasion",
    options: KID_OCCASIONS,
    stepIndex: 2 + s0,
    next: to(`${P}age`),
  });
  add({
    id: `${P}age`,
    branch: B,
    type: "chip_grid",
    heading: ({ answers }) =>
      many(answers) ? "How old is your oldest grandchild?" : `How old is your ${word}?`,
    writes: "child.age",
    options: AGES,
    stepIndex: 3 + s0,
    next: to(`${P}setting`),
  });
  add({
    id: `${P}setting`,
    branch: B,
    type: "image_select",
    heading: ({ answers }) =>
      many(answers)
        ? "Where does their adventure take place?"
        : `Where does your ${word}'s adventure take place?`,
    writes: "setting",
    artGroup: "kid_setting",
    options: SETTINGS,
    stepIndex: 4 + s0,
    next: to(`${P}loves`),
  });
  add({
    id: `${P}loves`,
    branch: B,
    type: "image_select",
    heading: ({ answers }) =>
      many(answers)
        ? "What do your grandchildren love most right now?"
        : `What does your ${word} love most right now?`,
    writes: "loves",
    artGroup: "kid_loves",
    writeOwn: true,
    options: Object.entries(LOVES).map(([id, [label]]) => ({ id, label })),
    stepIndex: 5 + s0,
    next: (a) => {
      const v = choiceValue(a, "loves");
      return v && v in LOVES ? `${P}loves_${v}` : `${P}gender`;
    },
  });
  for (const [id, [, heading, options]] of Object.entries(LOVES)) {
    add({
      id: `${P}loves_${id}`,
      branch: B,
      type: "icon_select",
      heading: ({ answers }) => (many(answers) ? kidsWord(heading) : kidWord(heading)),
      writes: "loves_detail",
      options,
      writeOwn: true,
      followupOf: `${P}loves`,
      next: to(`${P}gender`),
    });
  }
  // UNOBSERVED: the one step the count leaves; sets pronouns for later copy.
  add({
    id: `${P}gender`,
    branch: B,
    type: "icon_select",
    heading: ({ answers }) =>
      many(answers)
        ? "Is your oldest grandchild a boy or a girl?"
        : `Is your ${word} a boy or a girl?`,
    writes: "child.gender",
    writeOwn: true,
    options: opts(["boy", "A boy"], ["girl", "A girl"]),
    stepIndex: 6 + s0,
    next: to(`${P}photos`),
  });
  const slots = (a: Answers): PhotoSlot[] => {
    const people = peopleOf(a).filter((x) => !x.startsWith("kid_"));
    const label: Record<string, string> = {
      child: many(a) ? "My oldest grandchild" : `My ${word}`,
      me: "Me",
      grandma: "Grandma",
      grandpa: "Grandpa",
    };
    if (B === "grandchild" && people.length === 2) label[people[1] ?? ""] = "Me";
    return people.map((person) => ({ person, label: label[person] ?? person }));
  };
  addPhotos(
    P,
    B,
    7 + s0,
    slots,
    B === "grandchild"
      ? ({ answers }) =>
          many(answers)
            ? "First, photos of your oldest grandchild and you"
            : "Show us photos of everyone"
      : "Show us photos of you two",
    `${P}child_name`,
  );
  add({
    id: `${P}child_name`,
    branch: B,
    type: "short_text",
    heading: ({ p }) => `What's ${p.poss} name?`,
    writes: "names.child",
    photoOf: "child",
    stepIndex: 8 + s0,
    next: to(`${P}extras`),
  });
  addExtras(P, B, 9 + s0, `${P}tone`);
  add({
    id: `${P}tone`,
    branch: B,
    type: "image_select",
    heading: "How should your movie feel?",
    writes: "tone",
    artGroup: "kid_tone",
    options: opts(
      ["heartwarming", "Heartwarming"],
      ["funny", "Funny"],
      ["adventurous", "Adventurous"],
    ),
    stepIndex: 10 + s0,
    next: to(`${P}must`),
  });
  add({
    id: `${P}must`,
    branch: B,
    type: "long_text_chips",
    heading: "What's a must-have in your movie?",
    writes: "must_have",
    skippable: true,
    placeholder: "For example: the teddy that goes everywhere, pancakes on Sundays.",
    chips: KID_CHIPS,
    stepIndex: 11 + s0,
    next: to(`${P}my_name`),
  });
  if (B === "grandchild") {
    add({
      id: "g_my_name",
      branch: B,
      type: "multi_text",
      heading: ({ answers }) =>
        choiceValue(answers, "from") === "both"
          ? "And what are your names?"
          : "And what's your name?",
      sub: "Just as your grandchild says it, like Nana or Grandpa Joe.",
      fields: ({ answers }) => {
        const from = choiceValue(answers, "from");
        const f: Field[] = [];
        if (from !== "grandpa") f.push({ key: "names.grandma", label: "Grandma", maxLength: 40 });
        if (from !== "grandma") f.push({ key: "names.grandpa", label: "Grandpa", maxLength: 40 });
        return f;
      },
      stepIndex: 12 + s0,
      next: to("g_gen_characters"),
    });
  } else {
    add({
      id: "c_my_name",
      branch: B,
      type: "short_text",
      heading: "And what's your name?",
      writes: "names.me",
      photoOf: "me",
      stepIndex: 12,
      next: to("c_gen_characters"),
    });
  }
  addTail(P, B, 13 + s0);
}
addKidBranch("child");
addKidBranch("grandchild");

// ---------------------------------------------------------------------------
// public API

export const graph: ReadonlyMap<string, FunnelNode> = nodes;

export function getNode(id: string): FunnelNode | undefined {
  return nodes.get(id);
}

export function makeCtx(answers: Answers): Ctx {
  return {
    answers,
    p: pronounsOf(answers),
    name: (key) => {
      const v = getAt(answers, `names.${key}`);
      return typeof v === "string" && v.trim() ? v.trim() : undefined;
    },
  };
}

export const resolveText = (t: Text | undefined, ctx: Ctx) =>
  typeof t === "function" ? t(ctx) : (t ?? "");
export const optionsOf = (n: FunnelNode, ctx: Ctx): Option[] =>
  typeof n.options === "function" ? n.options(ctx) : (n.options ?? []);
export const fieldsOf = (n: FunnelNode, ctx: Ctx): Field[] =>
  typeof n.fields === "function" ? n.fields(ctx) : (n.fields ?? []);
export const slotsOf = (n: FunnelNode, ctx: Ctx): PhotoSlot[] =>
  typeof n.slots === "function" ? n.slots(ctx) : (n.slots ?? []);

/** Path of the illustration for an image-card option (generated by scripts/generate-option-art.ts). */
export const optionArt = (n: FunnelNode, o: Option) =>
  n.artGroup ? `/options/${n.artGroup}/${o.id}.webp` : undefined;

/** Has this node been answered? Tail nodes are answered when their page marks them done. */
export function isAnswered(n: FunnelNode, answers: Answers): boolean {
  const ctx = makeCtx(answers);
  switch (n.type) {
    case "multi_check": {
      const v = getAt(answers, n.writes ?? "");
      return Array.isArray(v) && v.length > 0;
    }
    case "multi_text":
      return fieldsOf(n, ctx).every((f) => typeof getAt(answers, f.key) === "string");
    case "photo_slots":
      return slotsOf(n, ctx).every((s) => getAt(answers, `photos.${s.person}`) !== undefined);
    case "appearance": {
      const v = getAt(answers, n.writes ?? "");
      return (
        !!v &&
        typeof v === "object" &&
        (n.appearance?.fields ?? []).every(
          (f) => typeof (v as Record<string, unknown>)[f.key] === "string",
        )
      );
    }
    default:
      return getAt(answers, n.writes ?? "") !== undefined;
  }
}

/** Walk from the start through answered nodes. `current` is the first unanswered node (null when done). */
export function resolvePath(answers: Answers): { path: string[]; current: string | null } {
  const path: string[] = [];
  let id: string | null = START;
  for (let guard = 0; id && guard < 200; guard++) {
    const n = nodes.get(id);
    if (!n) throw new Error(`funnel: unknown node ${id}`);
    path.push(id);
    if (!isAnswered(n, answers)) return { path, current: id };
    id = n.next(answers);
  }
  return { path, current: null };
}

/** Previous screen of `id` on the resolved path (for the back arrow). */
export function previousOf(id: string, answers: Answers): string | null {
  const { path } = resolvePath(answers);
  const i = path.indexOf(id);
  return i > 0 ? (path[i - 1] ?? null) : null;
}

/** Can the user open `id` now? Only nodes on the resolved path are reachable. */
export function isReachable(id: string, answers: Answers): boolean {
  return resolvePath(answers).path.includes(id);
}

/** Follow-up chain hanging off a main node, given the answers so far. */
export function followupChain(parentId: string, answers: Answers): string[] {
  const parent = nodes.get(parentId);
  if (!parent) return [];
  const chain: string[] = [];
  let id = parent.next(answers);
  while (id) {
    const n = nodes.get(id);
    if (!n || n.followupOf !== parentId) break;
    chain.push(id);
    id = n.next(answers);
    if (chain.length > 50) break;
  }
  return chain;
}

/**
 * "Step X of N" and "% done". Main step: round(step / N * 100).
 * Follow-up k of a chain of m: round((step + k / (m + 1)) / N * 100).
 */
export function progressOf(
  id: string,
  answers: Answers,
): { step: number; total: number; percent: number } {
  const n = nodes.get(id);
  if (!n) throw new Error(`funnel: unknown node ${id}`);
  const branch = n.branch === "all" ? null : n.branch;
  const total = branch ? TOTAL_STEPS[branch] : PRE_BRANCH_TOTAL;
  if (n.followupOf) {
    const parent = nodes.get(n.followupOf);
    const step = parent?.stepIndex ?? 1;
    const chain = followupChain(n.followupOf, answers);
    const k = Math.max(1, chain.indexOf(id) + 1);
    const m = Math.max(chain.length, k);
    return { step, total, percent: Math.round(((step + k / (m + 1)) / total) * 100) };
  }
  const step = n.stepIndex ?? 1;
  return { step, total, percent: Math.round((step / total) * 100) };
}
