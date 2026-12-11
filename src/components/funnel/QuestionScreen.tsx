import { Check, ImagePlus, Loader2, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { api, uploadPhoto } from "@/lib/api";
import { getAt } from "@/lib/funnel/answers";
import type { ScreenInput } from "@/lib/funnel/apply";
import { fieldsOf, makeCtx, optionArt, optionsOf, resolveText, slotsOf } from "@/lib/funnel/graph";
import type { Answers, Choice, Ctx, FunnelNode, Option } from "@/lib/funnel/types";

import { OptionArt, OptionIcon, Swatch } from "./art";
import { CheckBadge, CheckWarning, PhotoTips, type SlotCheck } from "./PhotoCheck";
import { Heading, PrimaryButton, TextLink } from "./FunnelShell";

type Props = {
  node: FunnelNode;
  answers: Answers;
  photos: Record<string, string>;
  /** Resolves when saved (or immediately when optimistic). Rejects with a user-facing message. */
  onSubmit: (input: ScreenInput) => Promise<void>;
};

export function QuestionScreen({ node, answers, photos, onSubmit }: Props) {
  const ctx = useMemo(() => makeCtx(answers), [answers]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (input: ScreenInput) => {
    setError(null);
    setBusy(true);
    try {
      await onSubmit(input);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const photoOf = node.photoOf ? photos[node.photoOf] : undefined;
  const body = (() => {
    switch (node.type) {
      case "image_select":
      case "icon_select":
      case "chip_grid":
      case "swatch_grid":
        return <SelectQuestion node={node} ctx={ctx} busy={busy} onSubmit={submit} />;
      case "multi_check":
        return <MultiCheck node={node} ctx={ctx} busy={busy} onSubmit={submit} />;
      case "short_text":
        return <ShortText node={node} ctx={ctx} busy={busy} onSubmit={submit} />;
      case "multi_text":
        return <MultiText node={node} ctx={ctx} busy={busy} onSubmit={submit} />;
      case "long_text_chips":
        return <LongTextChips node={node} ctx={ctx} busy={busy} onSubmit={submit} />;
      case "photo_slots":
        return <PhotoSlots node={node} ctx={ctx} photos={photos} busy={busy} onSubmit={submit} />;
      case "appearance":
        return <Appearance node={node} ctx={ctx} busy={busy} onSubmit={submit} />;
      default:
        return null;
    }
  })();

  return (
    <div>
      {photoOf ? (
        <img src={photoOf} alt="" className="mb-5 h-40 w-30 rounded-2xl object-cover shadow-sm" />
      ) : null}
      <Heading
        eyebrow={resolveText(node.eyebrow, ctx) || undefined}
        title={resolveText(node.heading, ctx)}
        sub={resolveText(node.sub, ctx) || undefined}
      />
      {body}
      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

type QProps = {
  node: FunnelNode;
  ctx: Ctx;
  busy: boolean;
  onSubmit: (i: ScreenInput) => Promise<void>;
};

const current = (node: FunnelNode, ctx: Ctx) =>
  getAt(ctx.answers, node.writes ?? "") as Choice | undefined;

// ---------------------------------------------------------------------------- single select

function SelectQuestion({ node, ctx, busy, onSubmit }: QProps) {
  const options = optionsOf(node, ctx);
  const prev = current(node, ctx);
  const [picked, setPicked] = useState<string | null>(null);
  const [ownOpen, setOwnOpen] = useState(prev?.value === "custom");
  const [own, setOwn] = useState(prev?.value === "custom" ? (prev.text ?? "") : "");
  const grid = node.type === "chip_grid" || node.type === "swatch_grid";

  const pick = (o: Option) => {
    if (busy || picked) return;
    setPicked(o.id);
    // Let the selection register visually, then advance.
    window.setTimeout(
      () => void onSubmit({ kind: "select", value: o.id }).finally(() => setPicked(null)),
      200,
    );
  };

  return (
    <div>
      <div className={grid ? "grid grid-cols-2 gap-3" : "flex flex-col gap-3"}>
        {options.map((o, i) => {
          const selected = picked ? picked === o.id : prev?.value === o.id;
          const spanFull = grid && options.length % 2 === 1 && i === options.length - 1;
          return (
            <AnswerCard
              key={o.id}
              selected={selected}
              picked={picked === o.id}
              onClick={() => pick(o)}
              className={spanFull ? "col-span-2" : undefined}
              compact={grid}
            >
              {node.type === "image_select" ? (
                <span className="-my-1 -ml-2 size-20 shrink-0 overflow-hidden rounded-xl">
                  <OptionArt src={optionArt(node, o)} label={resolveText(o.label, ctx)} />
                </span>
              ) : null}
              {o.icon ? (
                <OptionIcon name={o.icon} className="size-5 shrink-0 text-evergreen" />
              ) : null}
              {o.swatch ? <Swatch value={o.swatch} /> : null}
              <span className="text-left">{resolveText(o.label, ctx)}</span>
            </AnswerCard>
          );
        })}
      </div>
      {node.writeOwn ? (
        ownOpen ? (
          <div className="mt-4 space-y-4">
            <textarea
              autoFocus
              value={own}
              onChange={(e) => setOwn(e.target.value)}
              maxLength={300}
              rows={3}
              placeholder="In a few words…"
              className="w-full rounded-2xl border-2 border-gold-deep bg-paper px-4 py-3 text-lg outline-none placeholder:text-ink-soft/70"
            />
            <PrimaryButton
              loading={busy}
              disabled={!own.trim()}
              onClick={() => void onSubmit({ kind: "select", value: "custom", text: own.trim() })}
            >
              Continue
            </PrimaryButton>
          </div>
        ) : (
          <div className="mt-5">
            <TextLink onClick={() => setOwnOpen(true)}>Write your own answer</TextLink>
          </div>
        )
      ) : null}
    </div>
  );
}

function AnswerCard({
  children,
  selected,
  picked,
  onClick,
  className,
  compact,
}: {
  children: ReactNode;
  selected: boolean;
  picked?: boolean;
  onClick: () => void;
  className?: string | undefined;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={[
        "flex min-h-tap w-full items-center gap-3 rounded-2xl border-2 bg-paper text-left font-medium transition",
        compact ? "px-4 py-3 text-base" : "px-4 py-3 text-lg",
        selected
          ? "border-evergreen shadow-[0_3px_0_var(--brand-evergreen)]"
          : "border-ink/80 hover:border-evergreen active:bg-cream-deep",
        picked ? "answer-picked" : "",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-deep",
        className ?? "",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------- multi select

function MultiCheck({ node, ctx, busy, onSubmit }: QProps) {
  const options = optionsOf(node, ctx);
  const prev = getAt(ctx.answers, node.writes ?? "");
  const [sel, setSel] = useState<string[]>(Array.isArray(prev) ? (prev as string[]) : []);
  const toggle = (o: Option) =>
    setSel((s) => {
      if (s.includes(o.id)) return s.filter((x) => x !== o.id);
      if (o.exclusive) return [o.id];
      return [...s.filter((x) => !options.find((p) => p.id === x)?.exclusive), o.id];
    });
  return (
    <div className="space-y-3">
      {options.map((o) => {
        const on = sel.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            role="checkbox"
            aria-checked={on}
            onClick={() => toggle(o)}
            className={`flex min-h-tap w-full items-center gap-3 rounded-2xl border-2 bg-paper px-4 py-3 text-left text-lg font-medium transition ${on ? "border-evergreen" : "border-ink/80"}`}
          >
            <OptionIcon name={o.icon} className="size-5 shrink-0 text-evergreen" />
            <span className="flex-1">
              {resolveText(o.label, ctx)}
              {o.note ? (
                <span className="block text-base font-normal text-ink-soft">{o.note}</span>
              ) : null}
            </span>
            <span
              className={`grid size-7 place-items-center rounded-lg border-2 ${on ? "border-evergreen bg-evergreen text-cream" : "border-ink/70"}`}
            >
              {on ? <Check className="size-4" strokeWidth={3} /> : null}
            </span>
          </button>
        );
      })}
      <div className="pt-2">
        <PrimaryButton
          loading={busy}
          disabled={!sel.length}
          onClick={() => void onSubmit({ kind: "multi", values: sel })}
        >
          Continue
        </PrimaryButton>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------- text

const inputClass =
  "w-full rounded-2xl border-2 border-ink/80 bg-paper px-4 py-3.5 text-lg outline-none focus:border-evergreen placeholder:text-ink-soft/70";

function ShortText({ node, ctx, busy, onSubmit }: QProps) {
  const prev = getAt(ctx.answers, node.writes ?? "");
  const [v, setV] = useState(typeof prev === "string" ? prev : "");
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) void onSubmit({ kind: "text", text: v.trim() });
      }}
    >
      <input
        autoFocus
        value={v}
        onChange={(e) => setV(e.target.value)}
        maxLength={40}
        autoComplete="given-name"
        className={inputClass}
        aria-label={resolveText(node.heading, ctx)}
      />
      <PrimaryButton type="submit" loading={busy} disabled={!v.trim()}>
        Continue
      </PrimaryButton>
    </form>
  );
}

function MultiText({ node, ctx, busy, onSubmit }: QProps) {
  const fields = fieldsOf(node, ctx);
  const [vals, setVals] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, String(getAt(ctx.answers, f.key) ?? "")])),
  );
  const ok = fields.every((f) => vals[f.key]?.trim());
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok)
          void onSubmit({
            kind: "fields",
            values: Object.fromEntries(fields.map((f) => [f.key, vals[f.key]?.trim() ?? ""])),
          });
      }}
    >
      {fields.map((f, i) => (
        <label key={f.key} className="block">
          <span className="mb-1.5 block font-semibold">{resolveText(f.label, ctx)}</span>
          <input
            autoFocus={i === 0}
            value={vals[f.key] ?? ""}
            maxLength={f.maxLength ?? 40}
            onChange={(e) => setVals((s) => ({ ...s, [f.key]: e.target.value }))}
            className={inputClass}
          />
        </label>
      ))}
      <PrimaryButton type="submit" loading={busy} disabled={!ok}>
        Continue
      </PrimaryButton>
    </form>
  );
}

function LongTextChips({ node, ctx, busy, onSubmit }: QProps) {
  const prev = getAt(ctx.answers, node.writes ?? "");
  const [v, setV] = useState(typeof prev === "string" ? prev : "");
  const ref = useRef<HTMLTextAreaElement>(null);
  const chips = (node.chips ?? []).filter(
    (c) => !v.split("\n").some((l) => l.trim().startsWith(c.insert)),
  );
  const insert = (text: string) => {
    const next = v.trim() ? `${v.replace(/\s+$/, "")}\n${text} ` : `${text} `;
    setV(next);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (el) {
        el.focus();
        el.setSelectionRange(next.length, next.length);
      }
    });
  };
  return (
    <div className="space-y-4">
      <textarea
        ref={ref}
        value={v}
        onChange={(e) => setV(e.target.value)}
        rows={5}
        maxLength={1500}
        placeholder={resolveText(node.placeholder, ctx)}
        className={`${inputClass} resize-none leading-relaxed`}
      />
      {chips.length ? (
        <div className="flex flex-wrap gap-2">
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => insert(c.insert)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-ink/80 bg-paper px-4 font-medium hover:border-evergreen"
            >
              <Plus className="size-4" aria-hidden />
              {c.label}
            </button>
          ))}
        </div>
      ) : null}
      <PrimaryButton
        loading={busy}
        disabled={!v.trim()}
        onClick={() => void onSubmit({ kind: "text", text: v.trim() })}
      >
        Continue
      </PrimaryButton>
      {node.skippable ? (
        <TextLink onClick={() => void onSubmit({ kind: "text", text: "" })}>Skip</TextLink>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------- photos

function PhotoSlots({
  node,
  ctx,
  photos,
  busy,
  onSubmit,
}: QProps & { photos: Record<string, string> }) {
  const slots = slotsOf(node, ctx);
  const [paths, setPaths] = useState<Record<string, string | null>>(() =>
    Object.fromEntries(
      slots.map((s) => [
        s.person,
        (getAt(ctx.answers, `photos.${s.person}`) as string | null | undefined) ?? null,
      ]),
    ),
  );
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const [consent, setConsent] = useState(getAt(ctx.answers, "photo_consent") != null);
  const [err, setErr] = useState<string | null>(null);
  // Photo check: advice only, never blocks Continue.
  const [checks, setChecks] = useState<Record<string, SlotCheck>>({});
  const [accepted, setAccepted] = useState<Record<string, boolean>>({});
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => () => Object.values(previews).forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const choose = async (person: string, file: File | undefined) => {
    if (!file) return;
    setErr(null);
    setPreviews((p) => ({ ...p, [person]: URL.createObjectURL(file) }));
    setUploading((u) => ({ ...u, [person]: true }));
    try {
      const path = await uploadPhoto(file, person, "source");
      setPaths((p) => ({ ...p, [person]: path }));
      setAccepted((a) => ({ ...a, [person]: false }));
      setChecks((c) => ({ ...c, [person]: { state: "checking" } }));
      void api
        .photoCheck(path)
        .catch(() => ({ checked: false, issue: null }))
        .then((r) =>
          setChecks((c) => {
            // A newer photo for this person may have replaced the one checked.
            if (c[person]?.state !== "checking") return c;
            if (!r.checked) {
              const { [person]: _, ...rest } = c;
              return rest;
            }
            return { ...c, [person]: { state: "done", issue: r.issue } };
          }),
        );
    } catch (e) {
      setPreviews((p) => {
        const { [person]: _, ...rest } = p;
        return rest;
      });
      setErr(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading((u) => ({ ...u, [person]: false }));
    }
  };

  const any = Object.values(paths).some(Boolean);
  const pending = Object.values(uploading).some(Boolean);
  const cols = slots.length >= 3 ? "grid-cols-3" : "grid-cols-2";
  const warnings = slots.flatMap((s) => {
    const c = checks[s.person];
    return paths[s.person] && c?.state === "done" && c.issue && !accepted[s.person]
      ? [{ person: s.person, label: resolveText(s.label, ctx), issue: c.issue }]
      : [];
  });

  return (
    <div className="space-y-5">
      <PhotoTips />
      <div className={`grid ${cols} gap-3`}>
        {slots.map((s) => {
          const preview = previews[s.person] ?? (paths[s.person] ? photos[s.person] : undefined);
          return (
            <div key={s.person} className="text-center">
              <button
                type="button"
                onClick={() => inputs.current[s.person]?.click()}
                className="relative grid aspect-[3/4] w-full place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-ink/60 bg-paper hover:border-evergreen"
                aria-label={`Choose photo for ${resolveText(s.label, ctx)}`}
              >
                {preview ? (
                  <img src={preview} alt="" className="size-full object-cover" />
                ) : (
                  <ImagePlus className="size-8 text-evergreen" aria-hidden />
                )}
                {uploading[s.person] || checks[s.person]?.state === "checking" ? (
                  <span className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-cream/70 text-xs font-semibold text-evergreen">
                    <Loader2 className="size-6 animate-spin" />
                    {uploading[s.person] ? null : "Checking…"}
                  </span>
                ) : preview ? (
                  <CheckBadge check={checks[s.person]} accepted={!!accepted[s.person]} />
                ) : null}
              </button>
              <input
                ref={(el) => {
                  inputs.current[s.person] = el;
                }}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => void choose(s.person, e.target.files?.[0])}
              />
              <p className="mt-2 font-semibold">{resolveText(s.label, ctx)}</p>
              <button
                type="button"
                onClick={() => inputs.current[s.person]?.click()}
                className="text-sm font-medium text-evergreen underline underline-offset-4"
              >
                {preview ? "Change photo" : "Choose photo"}
              </button>
            </div>
          );
        })}
      </div>

      {warnings.map((w) => (
        <CheckWarning
          key={w.person}
          issue={w.issue}
          label={w.label}
          onReplace={() => inputs.current[w.person]?.click()}
          onAccept={() => setAccepted((a) => ({ ...a, [w.person]: true }))}
        />
      ))}

      {any ? (
        <label className="flex items-start gap-3 rounded-2xl bg-cream-deep px-4 py-3 text-base">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-1 size-5 accent-[var(--brand-evergreen)]"
          />
          <span>I have the right to use these photos, including any photos of children.</span>
        </label>
      ) : null}
      {err ? (
        <p role="alert" className="text-sm text-destructive">
          {err}
        </p>
      ) : null}

      <PrimaryButton
        loading={busy}
        disabled={!any || pending || !consent}
        onClick={() => void onSubmit({ kind: "photos", photos: paths, consent })}
      >
        Continue with these photos
      </PrimaryButton>
      {warnings.length ? (
        <p className="-mt-3 text-center text-sm text-[#7a3a0e]">
          {warnings.length === 1 ? "1 photo" : `${warnings.length} photos`} could look better. You
          can still continue.
        </p>
      ) : null}
      <button
        type="button"
        disabled={busy || pending}
        onClick={() =>
          void onSubmit({
            kind: "photos",
            photos: Object.fromEntries(slots.map((s) => [s.person, null])),
            consent: false,
          })
        }
        className="w-full rounded-2xl border-2 border-ink/80 bg-paper px-6 py-3 text-center"
      >
        <span className="block text-lg font-semibold">Continue without photos</span>
        <span className="block text-sm text-ink-soft">We'll ask a few quick questions instead</span>
      </button>
      <p className="text-center text-sm text-ink-soft">
        Photos are only used to draw your characters and are deleted once you approve them.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------- appearance

function Appearance({ node, ctx, busy, onSubmit }: QProps) {
  const fields = node.appearance?.fields ?? [];
  const prev = (getAt(ctx.answers, node.writes ?? "") ?? {}) as Record<string, string>;
  const [vals, setVals] = useState<Record<string, string>>(prev);
  const ok = fields.every((f) => vals[f.key]);
  return (
    <div className="space-y-6">
      {fields.map((f) => (
        <fieldset key={f.key}>
          <legend className="mb-2 font-semibold">{f.label}</legend>
          <div className="grid grid-cols-2 gap-2">
            {f.options.map((o) => {
              const on = vals[f.key] === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setVals((s) => ({ ...s, [f.key]: o.id }))}
                  className={`flex min-h-12 items-center gap-2 rounded-xl border-2 bg-paper px-3 text-left font-medium ${on ? "border-evergreen shadow-[0_2px_0_var(--brand-evergreen)]" : "border-ink/70"}`}
                >
                  {o.swatch ? <Swatch value={o.swatch} /> : null}
                  {resolveText(o.label, ctx)}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <PrimaryButton
        loading={busy}
        disabled={!ok}
        onClick={() => void onSubmit({ kind: "appearance", values: vals })}
      >
        Continue
      </PrimaryButton>
    </div>
  );
}
