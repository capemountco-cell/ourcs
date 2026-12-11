// Complete answer sets, as the screen inputs a user would send, in order.
// Used by tests, the API smoke test (scripts/smoke-generation.ts) and, in stage 6,
// the unattended end-to-end order run. Photos are null here (description path);
// the smoke test swaps in uploaded test photos where it needs the photo path.

import type { ScreenInput } from "../src/lib/funnel/apply";

const sel = (value: string, text?: string): ScreenInput =>
  text ? { kind: "select", value, text } : { kind: "select", value };
const look = (values: Record<string, string>): ScreenInput => ({ kind: "appearance", values });

export type Fixture = [node: string, input: ScreenInput][];

export const partner: Fixture = [
  ["who_for", sel("boyfriend_husband")],
  ["p_occasion", sel("christmas")],
  ["p_together", sel("1_5")],
  ["p_met", sel("elsewhere")],
  ["p_met_elsewhere", sel("custom", "At the ice rink")],
  ["p_start", sel("first_sight")],
  ["p_noticed", sel("smile")],
  ["p_laugh", sel("first_date")],
  ["p_laugh_first_date", sel("burned")],
  ["p_sums", sel("laughing")],
  ["p_sums_laughing", sel("game_nights")],
  ["p_feel", sel("grateful")],
  ["p_photos", { kind: "photos", photos: { partner: null, me: null }, consent: true }],
  [
    "p_appearance_partner",
    look({
      skin_tone: "light",
      hair_color: "brown",
      hair_length: "short",
      glasses: "no",
      facial_hair: "beard",
    }),
  ],
  [
    "p_appearance_me",
    look({
      look: "woman",
      skin_tone: "medium",
      hair_color: "black",
      hair_length: "long",
      glasses: "yes",
      facial_hair: "none",
    }),
  ],
  ["p_partner_name", { kind: "text", text: "Matt" }],
  ["p_extras", { kind: "multi", values: ["dog"] }],
  ["p_x_names", { kind: "fields", values: { "names.dog": "Butter" } }],
  ["p_x_dog_breed", sel("labrador")],
  ["p_x_dog_coat", sel("black")],
  ["p_tone", sel("romantic")],
  ["p_must", { kind: "text", text: "Our song: Last Christmas\nOur nicknames: Bear and Bee" }],
  ["p_my_name", { kind: "text", text: "Jess" }],
];

export const child: Fixture = [
  ["who_for", sel("child")],
  ["c_occasion", sel("birthday")],
  ["c_age", sel("6_7")],
  ["c_setting", sel("dragons")],
  ["c_loves", sel("vehicles")],
  ["c_loves_vehicles", sel("fire_trucks")],
  ["c_gender", sel("girl")],
  ["c_photos", { kind: "photos", photos: { child: null, me: null }, consent: true }],
  [
    "c_appearance_child",
    look({ skin_tone: "light", hair_color: "red", hair_length: "long", glasses: "no" }),
  ],
  [
    "c_appearance_me",
    look({
      look: "man",
      skin_tone: "light",
      hair_color: "red",
      hair_length: "short",
      glasses: "no",
      facial_hair: "stubble",
    }),
  ],
  ["c_child_name", { kind: "text", text: "Mia" }],
  ["c_extras", { kind: "multi", values: ["none"] }],
  ["c_tone", sel("funny")],
  ["c_must", { kind: "text", text: "Favorite toy: a stuffed fox called Pumpkin" }],
  ["c_my_name", { kind: "text", text: "Sam" }],
];

/** Five characters: the couple, one child, a dog and a cat. */
export const family: Fixture = [
  ...partner.slice(
    0,
    partner.findIndex(([n]) => n === "p_extras"),
  ),
  ["p_extras", { kind: "multi", values: ["dog", "cat", "kids"] }],
  ["p_x_kids_count", sel("1")],
  [
    "p_x_names",
    {
      kind: "fields",
      values: { "names.kids.0": "Rosie", "names.dog": "Butter", "names.cat": "Jinx" },
    },
  ],
  ["p_x_dog_breed", sel("labrador")],
  ["p_x_dog_coat", sel("black")],
  ["p_x_cat_breed", sel("domestic")],
  ["p_x_cat_coat", sel("tabby")],
  ["p_x_kids_photos", { kind: "photos", photos: { kid_0: null }, consent: true }],
  [
    "p_appearance_kid_0",
    look({
      look: "girl",
      skin_tone: "medium",
      hair_color: "brown",
      hair_length: "long",
      glasses: "no",
    }),
  ],
  ...partner.slice(partner.findIndex(([n]) => n === "p_tone")),
];

export const FIXTURES = { partner, child, family } as const;
