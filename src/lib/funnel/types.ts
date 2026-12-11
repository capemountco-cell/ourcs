// Types for the declarative funnel graph. See docs/flow-spec.md.

export type Branch = "partner" | "child" | "grandchild";

/** A select answer. `text` is set only when value === "custom" ("Write your own answer"). */
export type Choice = { value: string; text?: string };

/** Nested answer document stored in drafts.answers (JSONB). */
export type Answers = Record<string, unknown>;

export type Pronouns = { subj: string; obj: string; poss: string; Subj: string; Poss: string };

export type Ctx = {
  answers: Answers;
  /** Pronouns of the movie's main subject (partner, child or grandchild). */
  p: Pronouns;
  name: (key: string) => string | undefined;
};

export type Text = string | ((ctx: Ctx) => string);

export type Option = {
  id: string;
  label: Text;
  /** lucide-react icon name, for icon-card rows and chips. */
  icon?: string;
  /** CSS colour (or "split:#a,#b") for swatch chips. */
  swatch?: string;
  /** Small second line, e.g. "+ $4.90 per child". */
  note?: string;
  /** Selecting it clears the other options (multi-select only). */
  exclusive?: boolean;
};

export type Field = {
  /** Answer path the field writes, e.g. "names.dog". */
  key: string;
  label: Text;
  maxLength?: number;
};

export type PhotoSlot = { person: string; label: Text };

export type PromptChip = { id: string; label: string; insert: string };

export type AppearanceField = { key: string; label: string; options: Option[] };

export type NodeType =
  | "image_select" // big cards with option illustration
  | "icon_select" // rows with a line icon (or text only)
  | "chip_grid" // 2-column chips (ages, durations, breeds)
  | "swatch_grid" // 2-column chips with colour swatch
  | "multi_check" // checkbox rows + Continue
  | "short_text" // one input + Continue
  | "multi_text" // several labelled inputs + Continue
  | "long_text_chips" // textarea + insertable chips + Continue + Skip
  | "photo_slots" // n photo slots + "Continue without a photo"
  | "appearance" // short appearance set when no photo
  | "tail"; // generation / email / length screens, rendered by their own pages

export type FunnelNode = {
  id: string;
  branch: Branch | "all";
  type: NodeType;
  heading: Text;
  eyebrow?: Text;
  sub?: Text;
  options?: Option[] | ((ctx: Ctx) => Option[]);
  /** Folder under /public/options for option illustrations (image_select only). */
  artGroup?: string;
  /** Show the "Write your own answer" link. */
  writeOwn?: boolean;
  /** Show a "Skip" link (long text). */
  skippable?: boolean;
  /** Answer path this node writes (select, text, multi, appearance, tail). */
  writes?: string;
  fields?: Field[] | ((ctx: Ctx) => Field[]);
  slots?: PhotoSlot[] | ((ctx: Ctx) => PhotoSlot[]);
  chips?: PromptChip[];
  placeholder?: Text;
  appearance?: { person: string; fields: AppearanceField[] };
  /** Show the cropped photo of this person above the heading. */
  photoOf?: string;
  /** Main step number on its branch. Follow-ups inherit their parent's. */
  stepIndex?: number;
  /** Parent main node: shares its step number, the percentage is nudged. */
  followupOf?: string;
  /** Next node id, resolved from answers given so far. null = end of the funnel. */
  next: (answers: Answers) => string | null;
};
