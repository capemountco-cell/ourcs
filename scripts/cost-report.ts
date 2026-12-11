#!/usr/bin/env bun
// Per-order cost report: every OpenAI and Replicate call logged for an order (preview and
// production), by model, against what the customer paid.
//   XMAS_ADMIN_KEY=… bun scripts/cost-report.ts <order-id>
import type { AdminOrderDetail } from "../src/lib/api-types";

const API =
  process.env["XMAS_API_URL"] ?? "https://qxicmbqqyedtggaowvrr.supabase.co/functions/v1/xmas-api";
const id = process.argv[2];
const key = process.env["XMAS_ADMIN_KEY"];
if (!id || !key) {
  console.error("usage: XMAS_ADMIN_KEY=… bun scripts/cost-report.ts <order-id>");
  process.exit(1);
}
const res = await fetch(`${API}/admin/order?id=${id}`, { headers: { "x-admin-key": key } });
if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
const d = (await res.json()) as AdminOrderDetail;
const o = d.order as Record<string, unknown>;
const rows = Object.entries(d.costs.byModel).sort((a, b) => b[1] - a[1]);
const w = Math.max(...rows.map(([m]) => m.length), 10);
console.log(
  `Order ${id}  ${String(o["length"])}  ${(o["addons"] as string[]).join(", ") || "no add-ons"}`,
);
console.log(`Status ${String(o["status"])}${o["comped"] ? " (comped)" : ""}\n`);
for (const [m, v] of rows) console.log(`  ${m.padEnd(w)}  $${v.toFixed(4)}`);
const paid = Number(o["amount_cents"]) / 100;
console.log(`  ${"".padEnd(w, "-")}  --------`);
console.log(`  ${"Total".padEnd(w)}  $${d.costs.totalUsd.toFixed(4)}`);
console.log(
  `\nPaid $${paid.toFixed(2)}${paid ? `, margin $${(paid - d.costs.totalUsd).toFixed(2)} before Stripe fees` : ""}`,
);
const jobs = d.jobs.filter((j) => j.phase === "order");
const failed = jobs.filter((j) => j.status === "failed");
console.log(
  `Jobs: ${jobs.filter((j) => j.status === "succeeded").length}/${jobs.length} succeeded${failed.length ? `, ${failed.length} failed` : ""}`,
);
