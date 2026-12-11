// Retention, as promised on /privacy. Runs from /tick once an hour.
//   - Uploaded photos: deleted when characters are approved (jobs.ts) or after a redraw
//     (index.ts); anything still there 7 days after the draft was started goes here.
//   - Previews never ordered: all their media and data, 30 days after the last change.
//   - Orders: the movie and its files, 12 months after delivery (the order record stays
//     for accounting).

import { db, MEDIA, UPLOADS } from "./db";

const DAY = 86_400_000;

async function removeFolder(bucket: string, prefix: string): Promise<number> {
  let removed = 0;
  for (;;) {
    const { data, error } = await db.storage.from(bucket).list(prefix, { limit: 1000 });
    if (error || !data?.length) return removed;
    const files = data.filter((e) => e.id).map((e) => `${prefix}/${e.name}`);
    for (const dir of data.filter((e) => !e.id))
      removed += await removeFolder(bucket, `${prefix}/${dir.name}`);
    if (!files.length) return removed;
    await db.storage.from(bucket).remove(files);
    removed += files.length;
    if (data.length < 1000) return removed;
  }
}

const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

export async function sweep() {
  const out = { uploads: 0, drafts: 0, orders: 0 };

  // Photos left behind by drafts older than 7 days.
  const { data: folders } = await db.storage.from(UPLOADS).list("", { limit: 1000 });
  const ids = (folders ?? []).filter((f) => !f.id).map((f) => f.name);
  if (ids.length) {
    const { data: old } = await db
      .from("xmas_drafts")
      .select("id")
      .in("id", ids)
      .lt("created_at", ago(7));
    const known = new Set(
      (await db.from("xmas_drafts").select("id").in("id", ids)).data?.map((d) => d.id),
    );
    // Old drafts, and folders whose draft no longer exists.
    const doomed = [...(old ?? []).map((d) => d.id as string), ...ids.filter((i) => !known.has(i))];
    for (const id of doomed) out.uploads += await removeFolder(UPLOADS, id);
  }

  // Previews never paid for, untouched for 30 days: delete everything.
  const { data: stale } = await db
    .from("xmas_drafts")
    .select("id, xmas_orders(id, paid_at)")
    .neq("status", "ordered")
    .lt("updated_at", ago(30))
    .limit(25);
  for (const d of stale ?? []) {
    const orders = (d.xmas_orders ?? []) as { id: string; paid_at: string | null }[];
    if (orders.some((o) => o.paid_at)) continue;
    await removeFolder(MEDIA, d.id);
    await removeFolder(UPLOADS, d.id);
    if (orders.length)
      await db
        .from("xmas_orders")
        .delete()
        .in(
          "id",
          orders.map((o) => o.id),
        )
        .is("paid_at", null);
    await db.from("xmas_drafts").delete().eq("id", d.id);
    out.drafts++;
  }

  // Delivered more than a year ago: remove the media, keep the order row.
  const { data: expired } = await db
    .from("xmas_orders")
    .select("id, draft_id, xmas_assets!inner(id)")
    .lt("delivered_at", ago(365))
    .limit(10);
  for (const o of expired ?? []) {
    await removeFolder(MEDIA, `orders/${o.id}`);
    await removeFolder(MEDIA, o.draft_id);
    await db.from("xmas_assets").delete().eq("order_id", o.id);
    out.orders++;
  }
  if (out.uploads || out.drafts || out.orders) console.log("retention sweep", out);
  return out;
}
