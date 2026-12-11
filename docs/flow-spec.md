# Flow spec (transcribed from `/reference`)

Source: 89 screenshots (82 flow screens in `01`–`07`, 7 sample assets in `08`), viewed in order.
This is the UX contract the funnel graph (`lib/funnel/graph.ts`) and the pages are built from.

- Option labels are transcribed **exactly** as the reference shows them. They are functional labels. All marketing and heading copy outside option labels gets rewritten in our own voice during build. Headings are recorded here only so the beats are clear.
- `{he}`, `{him}`, `{his}` mark pronoun slots that the step‑1 choice fills (boyfriend/husband gives he/him/his, girlfriend/wife gives she/her/her).
- **Writes** names the key in `drafts.answers` (JSONB). A select writes `{ value: optionId }`. "Write your own answer" writes `{ value: "custom", text }`.
- Paths marked **UNOBSERVED** are not in the screenshots. Each one carries a proposed default and is repeated under [Open questions](#open-questions).

---

## 0. Global behaviour

### Funnel chrome (every `/create` screen)

- Top row: back chevron (hidden on step 1), `Step X of N`, `NN % done`.
- Below it, a full-width progress bar.
- Footer links on every funnel screen: Legal notice, Privacy Policy.
- One question per screen. Single-select **auto-advances** on tap, and the selected card gets an accent border plus a thicker bottom edge for a moment before advancing. Text, multi-select and photo screens use a **Continue** button.
- **Write your own answer**: an underlined link under the options on most select screens. Tapping it reveals an inline textarea (placeholder "In a few words…", accent border) and swaps the link for a Continue button. The other options stay tappable.

### Progress rule (verified against every observed screenshot)

```
N        = 20 on step 1 (branch unknown); then partner 18, child 16, grandchild 17
main     = round(step / N * 100)
followup = round((step + k / (m + 1)) / N * 100)   // k = 1..m within one follow-up chain of length m
```

Checks: partner step 4 = 22 %, its single follow-up = 25 %. Step 11 = 61 %, and its 5-node chain (pet names, dog breed, dog coat, cat breed, cat coat) gives 62/63/64/65/66 %. Child step 5 = 31 %, follow-up = 34 %. Step 1 of 20 = 5 %. All match.
`m` is dynamic: it depends on which pets and kids were picked at step 11.

### Step map per branch (question steps, then a shared 4-step generation tail)

| Branch     | N   | Question steps | Tail (characters, poster, email, length) |
| ---------- | --- | -------------- | ---------------------------------------- |
| partner    | 18  | 1–14           | 15, 16, 17, 18                           |
| child      | 16  | 1–12           | 13, 14, 15, 16                           |
| grandchild | 17  | 1–13           | 14, 15, 16, 17                           |

---

## 1. Landing `/` (`01-landing`, 15 screens)

| #              | Section            | Observed content and behaviour                                                                                                                                                                                                                                 | Our build                                                                                                                                                                                          |
| -------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01             | Cookie consent     | Modal over the page: photo header, title, explanation (necessary cookies plus optional ad measurement with partners incl. US), privacy policy link, **Accept** (primary), **Decline** (secondary).                                                             | Non-essential cookies **declined by default**. Analytics and ad pixels load only after consent. "Cookie settings" in the footer reopens the modal. Consent stored in a cookie plus `consents` row. |
| 02             | Header + menu      | Logo left, hamburger right. Dropdown: Sample movie / How it works / Pricing (anchor links). Sticky.                                                                                                                                                            | Same three anchors. `{{BRAND_NAME}}` wordmark.                                                                                                                                                     |
| 06             | Hero               | H1 (two-tone, "…movie. Starring you."), hero still (couple watching themselves on TV), CTA **Make my movie →**, "**Free preview.** No credit card needed.", "**Order by December 21.** Ready for Christmas morning.", then a horizontal strip of scene stills. | Same beats with our own copy. Deadline line rendered from `ORDER_DEADLINE`. Film grain and snowfall here only.                                                                                     |
| 03             | Sample movie       | Poster still with a big play button, heading "See what your movie looks like.", CTA.                                                                                                                                                                           | Video player with our own sample. Placeholder until we have one.                                                                                                                                   |
| 04–05          | Photo to character | Heading "We turn your photo into movie characters." Collage: rendered scene card, overlapped by the tilted real photo it came from. 3–4 pairs (older couple baking, grandparents in a sleigh, young couple skating, pets).                                     | Before/after collage component. Our own consented images.                                                                                                                                          |
| 07–09          | How it works       | Black film-strip frame with perforations. 4 frames: 1 "You tell us how it all began." 2 "Your photos become your characters." 3 "You see your movie poster right away." 4 "Your movie arrives within 24 hours after you approve the script."                   | Same 4 beats.                                                                                                                                                                                      |
| 10–12          | Reviews            | Heading "Keep the tissues close." Horizontal carousel of cards: scene image, 5 stars, bold title, body, "**Name X.** Movie for his wife".                                                                                                                      | Rendered from `reviews` (approved only). **Whole section hidden when empty.** No seeded reviews.                                                                                                   |
| 10–12 (bottom) | Dedication         | "It ends with your dedication." section (cut off in the screenshots).                                                                                                                                                                                          | Explain the letter/dedication end card, with an example frame.                                                                                                                                     |
| 13             | Pricing            | "Pay once. No subscription." Three rows, each a film strip whose length scales with duration: **90 seconds $49.90**, **2 minutes $59.90**, **3 minutes $69.90**.                                                                                               | From `lib/pricing.ts`.                                                                                                                                                                             |
| 13–15          | Add-ons            | "Make the gift complete": Your own song in the end credits **$24.90** (thumbnail with play button = audio sample) / Your picture book as a PDF **$14.90** / Your letter at the end **$9.90** / Bedtime audio story for kids' movies **$12.90**.                | From `lib/pricing.ts`. Song sample playable.                                                                                                                                                       |
| 15             | Guarantee          | Rosette "14 days", "Don't love it? Get your money back.", "Up to 14 days after delivery. Order by December 21, 11:59 p.m. PT. Ready for Christmas morning.", CTA, payment badges: Apple Pay, Google Pay, PayPal, Visa, Mastercard, Amex.                       | Same.                                                                                                                                                                                              |
| 15             | Footer             | Help and contact, Legal notice, Privacy Policy, Terms, (one more link hidden behind the URL bar, likely a withdrawal/cancellation policy), Cookie settings.                                                                                                    | Help, Legal notice, Privacy, Terms, Cookie settings.                                                                                                                                               |

---

## 2. Step 1 `/create` (`02-funnel-step1`)

| Field             | Value                                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| id                | `who_for`                                                                                                |
| progress          | Step 1 of 20, 5 %                                                                                        |
| eyebrow / heading | "Your story as an animated movie" / "Who is this movie for?"                                             |
| sub               | "Fill it out in 7 min. \| Free preview"                                                                  |
| type              | image-card single select (portrait avatar thumbnails)                                                    |
| writes            | `who_for`, derives `branch` (`partner` \| `child` \| `grandchild`) and `pronoun` (`he` \| `she` \| null) |

| option id           | label                   | art slot               | next                                       |
| ------------------- | ----------------------- | ---------------------- | ------------------------------------------ |
| `boyfriend_husband` | My boyfriend or husband | man avatar             | `p_occasion` (branch partner, pronoun he)  |
| `girlfriend_wife`   | My girlfriend or wife   | woman avatar           | `p_occasion` (branch partner, pronoun she) |
| `child`             | My child                | child with plush       | `c_occasion`                               |
| `grandchild`        | My grandchild           | grandparent with child | `g_from`                                   |

No "Write your own answer" on this screen.

---

## 3. Partner branch (`03-funnel-partner`, 33 screens), N = 18

### P2 `p_occasion`: Step 2, 11 %

"What's the occasion?" · image cards · writes `occasion` · next `p_together`

| id                    | label               |
| --------------------- | ------------------- |
| `christmas`           | Christmas           |
| `say_i_love_you`      | To say I love you   |
| `birthday`            | Birthday            |
| `anniversary`         | Our anniversary     |
| `wedding_anniversary` | Wedding anniversary |
| `just_because`        | Just because        |

Art slot for each: the couple acting out the occasion (gift by the tree, heart, cake, toast, wedding dress, flowers).

### P3 `p_together`: Step 3, 17 %

"How long have you been together?" · 2-column chip grid with line icons, last chip full width · writes `together_for` · next `p_met`

| id      | label              | icon      |
| ------- | ------------------ | --------- |
| `lt_1`  | Less than a year   | sprout    |
| `1_5`   | 1 to 5 years       | hourglass |
| `6_15`  | 6 to 15 years      | tree      |
| `16_30` | 16 to 30 years     | house     |
| `gt_30` | More than 30 years | infinity  |

### P4 `p_met`: Step 4, 22 %

"Where did you meet your partner?" · image cards · writes `met_where` · next = the follow-up for the chosen answer (each answer has one)

| id          | label                     | follow-up         |
| ----------- | ------------------------- | ----------------- |
| `work`      | At work                   | `p_met_work`      |
| `friends`   | Through friends           | `p_met_friends`   |
| `online`    | Online or on a dating app | `p_met_online`    |
| `school`    | At school or college      | `p_met_school`    |
| `party`     | At a party                | `p_met_party`     |
| `vacation`  | On vacation               | `p_met_vacation`  |
| `elsewhere` | Somewhere else            | `p_met_elsewhere` |

### P4 follow-ups: Step 4, 25 % (`followupOf: p_met`, m = 1) · icon list + Write your own answer · writes `met_detail` · next `p_start`

| node              | heading                                | options (icon)                                                                                                                                                      |
| ----------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `p_met_work`      | How did you meet your partner at work? | On the same team (briefcase) / On the very first day (sprout) / In different departments (house) / At a work party (confetti)                                       |
| `p_met_friends`   | Where did you first see your partner?  | At a party (confetti) / At a friend's place (house) / At a dinner with friends (chef hat) / We were set up (heart)                                                  |
| `p_met_online`    | Where did you first meet in person?    | On a walk (pin) / At a café or restaurant (cup) / At one of our places (house) / At a festival or market (confetti)                                                 |
| `p_met_school`    | Where exactly did you meet?            | In the same class (mortarboard) / On the playground (people) / In college (book) / At tutoring (bulb)                                                               |
| `p_met_party`     | What kind of party was it?             | A birthday (cake) / A wedding (chapel) / A house party or a night out (music) / A town festival (confetti)                                                          |
| `p_met_vacation`  | Where was that vacation?               | At the beach / In the mountains / In a new city / On a cruise (no icons)                                                                                            |
| `p_met_elsewhere` | Where did you first see your partner?  | Out dancing (music) / At a festival (confetti) / We've known each other since we were kids (smile) / Through a hobby or sports (dumbbell) / By pure chance (clover) |

Screenshot 13 shows the Write-your-own textarea open on `p_met_elsewhere`.

### P5 `p_start`: Step 5, 28 %

"How did it all start?" · image cards + Write your own answer (seen open with text) · writes `how_started` · next `p_noticed`

| id              | label                    |
| --------------- | ------------------------ |
| `first_sight`   | Love at first sight      |
| `friends_first` | Friends first, then more |
| `fate`          | Fate gave us a nudge     |
| `took_a_while`  | It took a while          |

### P5 follow-up `p_noticed`: Step 5, 31 % (`followupOf: p_start`, m = 1)

"What did you notice first about your partner?" · icon list + write own · writes `noticed_first` · next `p_laugh`

| id      | label (icon)                |
| ------- | --------------------------- |
| `eyes`  | The eyes (heart)            |
| `smile` | The smile (smile)           |
| `voice` | The voice (music)           |
| `moves` | The way {he} moves (ribbon) |

The progress numbers mark this as a follow-up of `p_start`. Only one screen was captured, so we **assume it follows every `p_start` answer** (it reads sensibly after all four).

### P6 `p_laugh`: Step 6, 33 %

"What do you still laugh about?" · image cards + write own · writes `still_laugh`

| id                 | label                                           | follow-up       |
| ------------------ | ----------------------------------------------- | --------------- |
| `nervous`          | One of us was a nervous wreck when we first met | UNOBSERVED      |
| `first_date`       | Something went wrong on our first date          | `p_laugh_wrong` |
| `quirk`            | {His} lovable quirk                             | UNOBSERVED      |
| `pet`              | Our pet got up to something                     | UNOBSERVED      |
| `misunderstanding` | A big misunderstanding                          | UNOBSERVED      |

`p_laugh_wrong`: Step 6, 36 % · "What went wrong?" · writes `still_laugh_detail` · Something got burned (chef hat) / Something got spilled (cup) / Late or in the wrong place (pin) / A little accident (shield) + write own.
Proposed follow-ups for the unobserved answers are under Open questions (Q3). Next after P6 (with or without follow-up): `p_sums`.

### P7 `p_sums`: Step 7, 39 %

"What sums up the two of you today?" · image cards + write own · writes `sums_up`

| id          | label                      | follow-up      |
| ----------- | -------------------------- | -------------- |
| `laughing`  | Laughing together          | `p_sums_laugh` |
| `traveling` | Traveling together         | UNOBSERVED     |
| `cozy`      | Cozy nights in             | UNOBSERVED     |
| `cooking`   | Cooking together           | UNOBSERVED     |
| `there`     | Being there for each other | UNOBSERVED     |
| `family`    | Our family                 | UNOBSERVED     |

`p_sums_laugh`: Step 7, 42 % · "What makes you laugh the most?" · writes `sums_up_detail` · Game nights (bulb) / Old stories (book) / Your own inside jokes (speech bubble) / Kids or pets (smile) + write own. Next: `p_feel`.

### P8 `p_feel`: Step 8, 44 %

"What should your partner feel at the end?" · image cards · writes `feel_end` · next `p_photos`

| id             | label                            |
| -------------- | -------------------------------- |
| `love`         | How much I love {him}            |
| `grateful`     | How grateful I am                |
| `anything`     | That together we can do anything |
| `best_to_come` | That the best is yet to come     |

### P9 `p_photos`: Step 9, 50 %

"Show us photos of you two" · sub "Pick a photo for each person where they're easy to see, ideally on their own." · **two-slot photo upload** (dashed portrait tiles with "+", captions **My partner** / **Me**, link "Choose photo" under each).

- Primary **Continue with these photos**. Secondary **Continue without a photo**, with "You can send photos after you order" underneath.
- Writes `photos.partner`, `photos.me` (storage paths) and `photo_consent` (our addition: the required checkbox "I have the right to use these photos").
- Next `p_partner_name`. If either photo was skipped, the appearance questions for that person get inserted (see §6).

### P10 `p_partner_name`: Step 10, 56 %

Cropped partner photo (rounded portrait) above "What's {his} name?" · short text + Continue · writes `names.partner` · next `p_extras`.

### P11 `p_extras`: Step 11, 61 %

"Who else has to be in the movie?" · sub "You can pick more than one." · **multi-select with checkbox rows** (line icon on the left, checkbox on the right) + Continue · writes `extras[]`

| id     | label       | note                          |
| ------ | ----------- | ----------------------------- |
| `dog`  | A dog       |                               |
| `cat`  | A cat       |                               |
| `kids` | Kids        | "+ $4.90 per child"           |
| `none` | No one else | exclusive (clears the others) |

Follow-up chain (`followupOf: p_extras`), built dynamically from the selection, in this order:

1. `x_names`: "What are their names?" One labelled text field per selected extra ("Dog's name", "Cat's name"). Kids **UNOBSERVED**: proposed "How many kids?" stepper plus one name field each. Writes `names.dog`, `names.cat`, `names.kids[]`.
2. `x_dog_breed`: "What breed is the dog?" · 2-column chips + write own · writes `dog.breed`: Mixed breed / Labrador / Golden Retriever / French Bulldog / Australian Shepherd / Dachshund / German Shepherd / Chihuahua
3. `x_dog_coat`: "What color is the dog's coat?" · swatch chips + write own · writes `dog.coat`: Black / Brown / Light brown / White or cream / Gray / Spotted (half-split swatch)
4. `x_cat_breed`: "What breed is the cat?" · writes `cat.breed`: Domestic shorthair / British Shorthair / Maine Coon / Ragdoll / Siamese / Persian
5. `x_cat_coat`: "What color is the cat's coat?" · swatches · writes `cat.coat`: Tabby / Orange / Black / White / Gray / Spotted
6. Kids photo or appearance: **UNOBSERVED** (proposed: one photo slot per kid, then the appearance fallback).

Observed with dog + cat: 62, 63, 64, 65, 66 %, which matches m = 5. Only one dog and one cat are supported (one checkbox each). Next after the chain: `p_tone`.

### P12 `p_tone`: Step 12, 67 %

"How should your movie feel?" · image cards · writes `tone` · next `p_must`
`romantic` Romantic / `funny` Funny / `adventurous` Adventurous

### P13 `p_must`: Step 13, 72 %

"What's a must-have in your movie?" · **long text with insertable prompt chips** + Continue + **Skip** link · writes `must_have`

- Placeholder: "For example: our first dance song, road trips every summer."
- Chips (each `+ Label`): Our song / Nicknames / Our saying / Our ritual / Our dream / Favorite food / Christmas
- Tapping a chip appends a new line `Label:` to the textarea and removes that chip. Observed: "Our song" inserts `Our song:`, "Nicknames" inserts `Our nicknames:`. Insert text per chip: `Our song:`, `Our nicknames:`, `Our saying:`, `Our ritual:`, `Our dream:`, `Favorite food:`, `Christmas:`.

### P14 `p_my_name`: Step 14, 78 %

Cropped "me" photo above "And what's your name?" · short text + Continue · writes `names.me` · next is the tail (§7), step 15.

---

## 4. Child branch (`04-funnel-child`, 12 screens), N = 16

### C2 `c_occasion`: Step 2, 13 %

"What's the occasion?" · writes `occasion` · next `c_age`
Two variants were captured, probably an A/B test:

- **List** (01): image cards: Christmas / Birthday / Proud of you / Just because
- **Grid** (02): 2-column cards (image + icon + label): Christmas / Birthday / Proud of you / To say I love you / Just because (full width)

We ship one. Proposed: the 5-option list (it includes "To say I love you"), rendered with our image cards.

### C3 `c_age`: Step 3, 19 %

"How old is your child?" · 2-column chips, no icons · writes `child.age` · next `c_setting`
`le_3` Up to 3 / `4_5` 4 to 5 / `6_7` 6 to 7 / `8_10` 8 to 10 / `11_17` 11 to 17 / `adult` Adult

### C4 `c_setting`: Step 4, 25 %

"Where does your child's adventure take place?" · image cards · writes `setting` · next `c_loves`
`dragons` Castle with dragons / `pirates` Pirates on the high seas / `forest` Enchanted forest with animals / `space` Outer space with planets

### C5 `c_loves`: Step 5, 31 %

"What does your child love most right now?" · image cards + write own · writes `loves` · each answer has its own follow-up (34 %, text-only list + write own, writes `loves_detail`):

| id         | label                   | follow-up heading                               | options                                                                      |
| ---------- | ----------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------- |
| `animals`  | Animals                 | Which animal does your child love most?         | Dinosaurs / Horses / Dogs / Cats / Unicorns                                  |
| `vehicles` | Cars, trucks and trains | Which vehicle does your child love most?        | Excavators / Fire trucks / Tractors / Trains / Police cars                   |
| `knights`  | Knights and princesses  | What would your child most like to be?          | A knight / A prince or princess / A dragon's best friend / A wizard or fairy |
| `space`    | Outer space             | What does your child love most about space?     | Rockets / Planets / Stars / Aliens                                           |
| `drawing`  | Drawing and crafts      | What does your child love to draw or make most? | Animals / Houses and castles / The family / Rainbows and flowers             |
| `music`    | Music and dancing       | How does your child love to make music?         | Singing / Dancing / Drumming / Playing an instrument                         |

### C6–C12: shared kid tail (**UNOBSERVED**, inferred from the prompt and the step count)

That leaves 7 steps. Proposed:

| step | id             | screen                                                                                                                             |
| ---- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 6    | `k_gender`     | "Is your child a boy or a girl?" (Boy / Girl / write own). Sets pronouns for later copy. This is our guess for the one extra step. |
| 7    | `k_photos`     | Two-slot photo upload: **My child** / **Me** (same component as P9)                                                                |
| 8    | `k_child_name` | "What's {his} name?" with cropped photo                                                                                            |
| 9    | `k_extras`     | Who else (dog, cat, kids "+ $4.90 per child", no one else) plus the same follow-up chain                                           |
| 10   | `k_tone`       | How should your movie feel? Romantic / Funny / Adventurous. Proposed kid labels: Heartwarming / Funny / Adventurous (Q6)           |
| 11   | `k_must`       | Must-have with chips. Proposed kid chips: Favorite toy / Nickname / Favorite food / Best friend / Our ritual / Christmas           |
| 12   | `k_my_name`    | "And what's your name?" with cropped photo                                                                                         |

---

## 5. Grandchild branch (`05-funnel-grandchild`, 4 screens), N = 17

| step | id                  | heading                                                                                                                                                                                                                             | options                                                                      | writes                                                                 |
| ---- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 2    | `g_from` (12 %)     | Who is the movie from?                                                                                                                                                                                                              | From Grandma and Grandpa / From Grandma / From Grandpa (grandparent avatars) | `from` (decides whether 1 or 2 grandparent characters and photo slots) |
| 3    | `g_occasion` (18 %) | What's the occasion?                                                                                                                                                                                                                | Christmas / Birthday / Proud of you / Just because                           | `occasion`                                                             |
| 4    | `g_age` (24 %)      | How old is your grandchild?                                                                                                                                                                                                         | same 6 chips as `c_age`                                                      | `child.age`                                                            |
| 5    | `g_setting` (29 %)  | Where does your grandchild's adventure take place?                                                                                                                                                                                  | same 4 as `c_setting`                                                        | `setting`                                                              |
| 6–13 |                     | **UNOBSERVED**: proposed `loves` + follow-up (same as C5), then the kid tail C6–C12 with "grandchild" wording. With `from = both` the photo step gets 3 slots (grandchild, Grandma, Grandpa), and "your name" becomes "your names". |                                                                              |                                                                        |

That adds up to 13 question steps, which is consistent with N = 17.

---

## 6. Appearance fallback (our addition, prompt §characters)

When a person's photo is skipped, or OpenAI refuses the photo, we insert a short appearance set as follow-ups of the photo step (same step number, nudged %):
`skin_tone` (swatches), `hair_color` (swatches), `hair_length` (chips), `glasses` (yes/no), `build` (chips), and for adults `facial_hair` (chips). Writes `appearance.{person}`.

---

## 7. Generation tail (`06-generation`, partner numbering)

### T1 `gen_characters`: Step 15, 83 % (route `/create/characters`)

- Heading "We're drawing your characters", with a still image (a person on a sofa looking at a phone by a snowy window).
- Progress rows, one bar each: **Reading your story**, **Drawing {name}** for every person and then every pet (Matt, Jess, Butter, Jinx). The items run one after another, and each bar shows a real % from job state.
- **Continue without waiting** link: seen when all but the last item were done (Jinx at 22 %). We show it after 20 s, or once story + first character are done. It moves on to email capture, and the characters arrive later.
- On completion: **Meet {A}, {B}, {C} and {D}**, sub "This is how you look in the movie". 3-column grid of full-body characters on white, each with name and an outlined **Adjust** pill. **Continue** button.
- **Adjust** opens an inline panel under the grid:
  - title "Draw {name} more accurately"
  - bold "Upload up to three more photos of {name}." and "Ideally from the front, with the face clearly visible. You can do this once per character, and the photos aren't saved."
  - dashed "+ Choose photos" tile (up to 3)
  - black **Redraw {name}** button and a **Cancel** link
  - Pets get the panel too (Adjust is shown on Butter). For pets we offer photos plus breed/coat edits.
- Writes `characters[*]` (DB rows, not answers) and `redraws_used[name]`.

### T2 `gen_poster`: Step 16, 89 %

- "Your movie poster". Red stage curtain (closed) with bars **Your characters take the stage**, **Painting the poster**, **Adding the title**.
- Reveal: the curtains part to show the poster, title "{Name} & {Name}" and a tagline ("Based on a true story" in the sample). **Continue**.

### T3 `email`: Step 17, 94 %

- Heading "Your fairy tale is ready to begin." with a poster thumbnail top right. Label "Where should we send your preview?" Email field with envelope icon.
- **Disposable domain** card: "That's a disposable address. It deletes itself after a short time, and then your preview and movie won't arrive." with the link **Address is right, continue** as the override.
- Disclosure card: "We'll email you the preview and remind you at most three times if you haven't ordered yet, plus once before the Christmas order deadline. More in our Privacy Policy."
- Primary CTA, with loading label "Getting your preview ready…".
- Writes `email`, `email_disposable_override`.

### T4 `length`: Step 18, 100 %

"How long should your fairy tale be?" · cards with price top right and a film strip (2, 3 or 5 frames) · auto-advance · writes `length`.
`90s` 90 seconds $49.90 / `120s` 2 minutes $59.90 / `180s` 3 minutes $69.90. Then redirect to `/p/[token]`.

---

## 8. Preview page `/p/[token]` (`07-preview-checkout` 03–09)

Top to bottom:

1. **Deadline banner** (full width, calendar icon): "Order by December 21, 11:59 p.m. PT. Ready for Christmas morning."
2. **Poster in a DVD/case mockup.**
3. CTA (scrolls to the order block).
4. "Your fairy-tale movie" checklist: **90 seconds to 3 minutes**, narrated, with original music · **Your characters** star in every scene · **Within 24 hours** after you approve the script. Don't love it? **Full refund**.
5. Boxed note with check: **Poster and characters are ready**. "Your movie comes to life after you order. Before we animate, you approve the script and first scenes."
6. **Hero scene still** (the characters together in a scene).
7. **How your fairy tale begins**: a 2-paragraph synopsis that uses names, how they met and what they laugh about.
8. **Five-chapter outline**, numbered rows. Each row: chapter title, plus a quote assembled from the user's answers (`label` or `label: follow-up label`):
   1. Once upon a time, {A} and {B} (no quote)
   2. {how_started label} with quote "{noticed_first}" (sample: Love at first sight, "The smile")
   3. What you still laugh about, "{still_laugh}: {still_laugh_detail}"
   4. What makes you two you, "{sums_up}: {sums_up_detail}"
   5. What's still to come, "{feel_end}"
      Kid branches: a mapping over setting / loves / loves_detail / occasion, which we define with the story step.
9. **See what your movie looks like**: sample movie with a "Watch with sound" pill.
10. **What customers wrote after their movie arrived**: review cards (name, date, "Movie for his wife", 5 stars, ✓ Verified purchase, title, body, image). From `reviews`, **hidden when empty**.
11. **Your order** block:
    - Length toggle, 3 segmented cards (90 seconds $49.90 / 2 minutes $59.90 / 3 minutes $69.90), pre-selected from T4.
    - Includes: 5 chapters, narrated, with original music · HD movie for your TV and phone · Movie poster with your names · Delivered by email. Nothing to ship. · Printable stocking card with a QR code
    - **Make the gift complete** (checkbox cards with thumbnail):
      - All three together, "Song, PDF book and letter", pill "You save $9.80", **+ $39.90**
      - Your own song in the end credits, "All about you two, plus the MP3", **+ $24.90**
      - Your picture book, "12 pages as a PDF", **+ $14.90**
      - Your letter at the end, "Read aloud by the narrator after the last chapter", **+ $9.90**
      - Bedtime audio story **+ $12.90**: kid branches only (not shown on the partner preview, consistent with the prompt)
    - Bundle logic: ticking the bundle ticks and locks the three, and ticking all three by hand swaps them to the bundle. Savings = 24.90 + 14.90 + 9.90 − 39.90 = **9.80**.
    - Extra kids: + $4.90 × count (line item).
    - **Total** (live, recomputed server-side at checkout). **Buy with Apple Pay** (black), "or" divider, PayPal (yellow), then the other methods (card).

---

## 9. Sample assets (`08-sample-assets`), target look

- Inputs: two plain stock-style portrait photos (partner, me).
- Characters: full body, standing, front-facing three-quarter, **plain white background with a soft contact shadow**, winter holiday outfits (shearling coat with scarf, parka with knit sweater, boots). Stylised 3D animated faces that keep the likeness (hair, facial hair, smile).
- Pets: sitting, front-facing, on white (tabby cat, black Labrador with collar).
- Poster: portrait, snowy village at dusk with lights, all characters on a sledge, big glossy 3D title "Matt & Jess", script tagline "Based on a true story".

---

## 10. Answer schema (what the graph writes)

```ts
type Answers = {
  who_for: "boyfriend_husband" | "girlfriend_wife" | "child" | "grandchild";
  branch: "partner" | "child" | "grandchild";
  pronoun: "he" | "she" | null;
  from?: "both" | "grandma" | "grandpa";
  occasion: Choice;
  together_for?: Choice;
  met_where?: Choice;
  met_detail?: Choice;
  how_started?: Choice;
  noticed_first?: Choice;
  still_laugh?: Choice;
  still_laugh_detail?: Choice;
  sums_up?: Choice;
  sums_up_detail?: Choice;
  feel_end?: Choice;
  child?: { age: Choice; gender?: Choice };
  setting?: Choice;
  loves?: Choice;
  loves_detail?: Choice;
  photos: Record<PersonKey, string | null>;
  photo_consent: boolean;
  appearance?: Record<PersonKey, Appearance>;
  names: {
    partner?: string;
    me?: string;
    child?: string;
    grandma?: string;
    grandpa?: string;
    dog?: string;
    cat?: string;
    kids?: string[];
  };
  extras: ("dog" | "cat" | "kids" | "none")[];
  dog?: { breed: Choice; coat: Choice };
  cat?: { breed: Choice; coat: Choice };
  tone: Choice;
  must_have?: string;
  email?: string;
  email_disposable_override?: boolean;
  length?: "90s" | "120s" | "180s";
};
type Choice = { value: string; text?: string }; // text set when value === 'custom'
```

## 11. Graph shape (`lib/funnel/graph.ts`)

```ts
type Node = {
  id: string;
  branch: Branch | "all";
  type:
    | "image_select"
    | "icon_select"
    | "chip_grid"
    | "swatch_grid"
    | "multi_check"
    | "short_text"
    | "multi_text"
    | "long_text_chips"
    | "photo_slots"
    | "tail";
  heading: (ctx) => string; // pronoun- and name-aware
  sub?: (ctx) => string;
  options?: Option[]; // { id, label(ctx), icon?, art?, swatch?, note?, exclusive? }
  writeOwn?: boolean; // shows "Write your own answer"
  skippable?: boolean;
  writes: string; // answer path
  stepIndex: number; // main-step number on its branch
  followupOf?: string; // shares the parent's step number, % nudged by k/(m+1)
  next: (answers) => string; // resolver
};
```

The UI is one generic `<FunnelScreen node>` renderer. `progress(nodeId, answers)` works out N, the step and m from the resolved path, so dynamic chains (pets, kids, appearance) get correct percentages.

---

## Open questions

Paths the screenshots don't show, each with a proposed default:

1. **Stack (blocking).** This repo is a **Lovable TanStack Start + Vite + Tailwind v4** project, not Next.js. Its `AGENTS.md` says the DB schema (`supabase/migrations`) is changed through Lovable, and model calls go through Lovable's AI gateway. The build prompt asks for Next.js, direct OpenAI/Replicate, Inngest and a separate ffmpeg worker. Options:
   a. Keep Lovable/TanStack Start: routes become `src/routes/create.tsx` and so on, migrations go through Lovable, Inngest and the worker live alongside.
   b. A new Next.js app in this repo (or a new repo), disconnected from Lovable.
2. `p_noticed` follows **every** `p_start` answer (assumed).
3. Follow-ups for the unobserved `p_laugh` answers (nervous, quirk, pet, misunderstanding) and `p_sums` answers (traveling, cozy, cooking, there, family). Proposed: write 4 options each in the same style, e.g. traveling gives "Where was your favorite trip?" (A beach trip / A city break / A road trip / Somewhere snowy). Or no follow-up for those.
4. Child step 6 is our guess: a **gender/pronoun** question. Alternatively a "what should they feel at the end" step.
5. Kids in "Who else": count stepper + names, and one photo slot each?
6. Tone labels for kid branches: keep Romantic / Funny / Adventurous, or Heartwarming / Funny / Adventurous?
7. Child occasion: the 5-option list (with "To say I love you") or the 4-option one?
8. **Timeline:** today is Dec 11 and the default `ORDER_DEADLINE` is Dec 21. Seven review-gated stages before real orders can flow is very tight for this season.

---

## 12. Stage 3 notes: real generation

**Models** (checked against the live API on 2026-12-11; the docs site was unreachable from the build
environment, so parameters were verified by test calls). All in `src/lib/ai/models.ts`, overridable by env:

| Use                                                 | Default                                       | Env                                            |
| --------------------------------------------------- | --------------------------------------------- | ---------------------------------------------- |
| Story outline, photo description (refusal fallback) | `gpt-5.5` (Responses API, strict JSON schema) | `OPENAI_TEXT_MODEL`                            |
| Characters, redraws                                 | `gpt-image-2.6-flare`, quality `medium`       | `OPENAI_IMAGE_MODEL`, `OPENAI_IMAGE_QUALITY`   |
| Poster                                              | same model, quality `high`                    | `OPENAI_POSTER_MODEL`, `OPENAI_POSTER_QUALITY` |

- `gpt-image-1.5` (the stage 2 placeholder) is not available to this key; `gpt-image-1` was shut down.
- gpt-image-2.x edits take several `image[]` parts and reject `input_fidelity` (400
  `invalid_input_fidelity_model`), so it is never sent. `background: "opaque"` is sent on every call:
  without it, photo edits sometimes came back transparent.
- Prices used for the cost report (USD per 1M tokens): gpt-5.5 in 5 / out 30; gpt-image-2.6 text in 5,
  image in 8, image out 30. Re-check when models change.

**Jobs.** `xmas_jobs` rows per draft: `story`, one `characters` per cast member, `poster` (after all
characters and the story have finished). Each status poll claims runnable jobs with a conditional update
and runs them in `EdgeRuntime.waitUntil`; 4 image jobs at once per draft; 3 attempts; a run quiet for
5 minutes is reclaimed. Progress bars are time estimates capped at 95 % until the job succeeds.

**Measured** (smoke tests, `scripts/smoke-generation.ts`): characters ~10–15 s each (parallel), story
~13 s, poster ~13–20 s; whole tail 36–45 s. Cost per draft: $0.20 (3 characters from descriptions),
$0.28 (3 characters from photos plus one redraw), about $0.03–0.05 per character and $0.08 per poster.

**Photos.** Source photos are deleted once the characters are approved (Continue on the Meet screen,
or Continue without waiting) and no character job is still running. Adjust photos are deleted as soon
as the redraw finishes (or finally fails). A redraw re-queues the poster if one exists.

**Refusal fallback.** If the image model refuses a photo, gpt-5.5 describes the visible appearance in one
neutral sentence and the character is drawn from that, with a notice under the character. Tested with
the `XMAS_SIMULATE_PHOTO_REFUSAL=1` secret (set only for the test, then removed).

**Known gaps.** Extra kids have no age question, so the model guesses their age. Editing answers after
generation has started does not redraw anything.

---

## 13. Change: no email step (2026-12-11)

Owner's decision: we don't collect email for the preview. The preview is simply a link (`/p/[token]`),
shown straight after the length step, with a "Keep this link" box (copy and share). The draft key in
localStorage still resumes the funnel on the same device.

- Tail is now characters → poster → length → preview. N drops by one: partner 17, child 15,
  grandchild 16, and 19 before the branch is known. Percentages follow the same formula.
- Removed: the email screen, `POST /email`, the disposable-domain list and its update script.
  The `email*` and `reminder*` columns on `xmas_drafts` stay unused for now.
- Reminder emails (stage 7) are dropped with it. Email for orders is still open (see the stage 4 notes).

## 14. Brand, domain, link-only orders (2026-12-11)

- Brand **Our Christmas Story**, domain `https://ourchristmasstory.org` (`src/lib/brand.ts`).
  The hand-lettered wordmark is `public/brand/logo.png`, an alpha mask drawn by `<Logo>` in the
  current text colour. Icons are gold on navy: the full wordmark for `apple-touch-icon.png` and
  `brand/icon-*.png`, the crown alone for `favicon.ico` (the script is unreadable at 16–32px).
- **Orders are link-only, like the preview.** We send no email of our own (no receipt, "script ready"
  or "movie delivered" mail). After checkout the buyer lands on their order page, which shows the
  status and later the script review and the movie; the page repeats the "keep this link" box. Stripe
  may still send its own receipt if receipts are on in the Stripe dashboard; that is Stripe's setting.
- Stripe return URLs are built server-side from an allowlist (the domain plus the Lovable preview
  host), never from the request.
- **Example people are fictional.** `public/examples/` holds four generated "phone photos" of
  made-up people (Matt, Jess, Mia, Sam) and what our real pipeline drew from them (characters and two
  posters). Wherever they appear they are labelled as examples, never as customers, and never paired
  with a quote or a rating.

## 15. Stage 4 notes: preview, pricing, checkout (2026-12-11)

- **Pricing** is one function, `quote()` in `src/lib/pricing.ts`, shared by the page and the server.
  The server charges only what it computes: unknown add-ons are dropped, the bedtime story only on kid
  movies, the three bundle parts fold into the bundle, extra kids come from the answers (not the
  browser). The order row stores the line items and the total.
- **Preview** `GET /preview?token=`: poster, cast, synopsis, 5 chapters with quotes from the answers,
  approved reviews only (section hidden when there are none), deadline, existing order. The page polls
  while the poster or a character is still drawing; Pay stays disabled until they're done.
- **Checkout** `POST /checkout`: hosted Stripe Checkout in payment mode (Apple Pay, Google Pay, PayPal
  and cards as enabled in the Stripe dashboard). A changed basket expires the previous session.
  Return URLs come from an allowlist (domain, this project's Lovable hosts, localhost).
- **Payment** is confirmed by the webhook (`/stripe/webhook`, signature checked, metadata `app=xmas`
  because the Stripe account is shared) and, as a fallback, by `GET /order` asking Stripe directly when
  the buyer returns before the webhook. Paid only if amount and currency match the order. Full refunds
  (`charge.refunded`) mark the order refunded; partial refunds don't.
- **Order page** `/o/[token]`: confirmation, a 4-step timeline, the paid items, and the keep-this-link box.
- **Stripe mode**: `STRIPE_SECRET_KEY` is a live key. `XMAS_STRIPE_SECRET_KEY` /
  `XMAS_STRIPE_WEBHOOK_SECRET` (optional secrets) switch the app to test mode; the webhook accepts a
  signature from either secret.
- Not done yet: the hero scene still and the sample movie (stage 6); the bundle/add-on deliverables
  (stage 7); the script job that starts on payment (stage 5).

## 16. Stages 5–7: script, production, delivery, admin, landing (2026-12-11)

- **Pump.** Order jobs live in `xmas_jobs` with `order_id` and are run by `edge/xmas-api/pipeline.ts`.
  pg_cron (`xmas_tick`, every minute) calls `POST /tick`, which starts paid orders and pumps open ones,
  so orders move with nobody watching. Hourly, `/tick` also runs the retention sweep (`retention.ts`).
- **Script (stage 5).** On payment: `script v1` (gpt-5.5, structured, 15/20/30 shots of 6 s across the
  preview's 5 chapters), then stills for the first shot of each chapter. Status `writing_script` →
  `review_script`. The buyer reads chapters, narration and stills on `/o/[token]`, may request changes
  per chapter (2 rounds; moderated; only the changed chapters are rewritten and redrawn), writes the
  letter if bought (moderated, 1 500 chars) and approves.
- **Production (stage 6).** On approval: a still per shot (gpt-image, character sheets as references),
  image-to-video per shot on Replicate (`bytedance/seedance-1-pro`, 2 to 10 s per shot, 1080p by default;
  `REPLICATE_I2V_RESOLUTION` overrides), narration per shot (gpt-4o-mini-tts, voice `fable`), score
  (`elevenlabs/music`, instrumental), and the add-ons: song (`minimax/music-1.5`, lyrics written first),
  letter read aloud, bedtime story (text + TTS). Replicate completes by webhook
  (`/replicate/webhook`, HMAC-signed URL) with polling as a fallback. A 429/402 from Replicate requeues the
  job without spending an attempt, so production resumes once Replicate accepts again.
- **Render.** `worker/render.ts` claims the `assemble` job once everything else has succeeded and gets a
  manifest of signed URLs: title card on the hero still → shots (held for long narration, chapter titles
  and fades) → letter card → end credits (starring, from, brand); narration at its offsets, score ducked
  under it, song under the credits; 1080p H.264 at full quality (about 8 Mbit/s; the storage limit is 1 GB per file), plus a 720p copy.
  It also makes the stocking card PDF (poster + QR to `/s/[share_token]`), the picture book PDF (12
  pages of stills and narration) and the bedtime MP3, uploads to signed upload URLs and reports done;
  the order becomes `delivered`. Runs on GitHub Actions (`.github/workflows/render.yml`, every 15 min,
  OIDC-authenticated: no stored secret; schedules run from the default branch only) or locally with
  `XMAS_WORKER_KEY`.
- **Delivery.** `/o/[token]` shows the player, downloads (fresh signed links each visit), the share link and
  a review form (delivered orders only, moderated, pending until approved in admin). `/s/[token]` plays
  the movie only.
- **Admin** `/aaravos`: owner key (`XMAS_ADMIN_KEY`) typed in and kept on the device. Orders with status,
  cost (all OpenAI/Replicate calls are logged in `xmas_costs`), lateness (>20 h since approval), failed
  jobs, Stripe payment link (refunds there), per-step jobs with rerun, review moderation, "use as
  landing-page sample", and comped test orders (`POST /admin/test-order`).
- **Landing** `/`: cookie consent (non-essential off by default; `consent.allows()` gates any future
  pixel), sticky header, hero with snowfall and film grain, sample movie (set from admin; placeholder
  until then), photo → character examples (labelled as AI examples), how it works, reviews (hidden while
  empty), dedication, pricing, add-ons, 14-day money-back, payment badges, footer with help, legal
  notice, privacy (retention), terms and cookie settings.
- **Retention.** Uploads: deleted on character approval / after a redraw, swept after 7 days. Unordered
  previews: deleted 30 days after the last change. Delivered orders: media deleted 12 months after
  delivery; the order row stays.
