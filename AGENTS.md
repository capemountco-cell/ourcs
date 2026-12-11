<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules (ours, not Lovable's)

- **Database is the owner's own Supabase project `fillsign`, not Lovable Cloud.**
  Lovable Cloud is enabled on this project but unused; never write to it.
- `fillsign` is shared with other apps: every object of this app is prefixed
  `xmas_` (tables, enums, functions) and its buckets are `xmas-uploads` and
  `xmas-media`. Never touch objects without that prefix.
- Schema changes are applied through the Supabase connector as named migrations
  (`xmas_*`) and mirrored in `docs/schema.sql`. Do not add `supabase/migrations/`.
- All `xmas_` tables are service-role only (RLS on, no policies); browser code
  never gets the service role key.
- Backend is the `xmas-api` edge function on `fillsign` (source in `edge/`, deployed
  with `scripts/deploy-edge.sh`). Keys live in the fillsign project's Supabase secrets.
  Do not use Lovable Cloud, Lovable secrets, or the Lovable AI gateway for this app;
  model calls go straight to OpenAI/Replicate from the edge function.
