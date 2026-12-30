# My Brain — notes for Claude

Ben's personal "second brain" PWA. Hebrew, RTL, phone first. Hosted on GitHub Pages from `main` (root), no build step.

## Layout
- `index.html`, `css/styles.css`, `js/*.js` (ES modules, no framework), `sw.js`, `manifest.webmanifest`, `icons/`.
- `js/classify.js`: rule-based sorting of a note into an area + Hebrew date/time parsing. Keywords per area come from `brain_areas.keywords`.
- `supabase/migrations/001_brain_tables.sql`: tables. `supabase/functions/brain-ics`: iPhone calendar feed (deployed, verify_jwt off; checks a feed token).

## Backend
Supabase project `ichilov-shifts` (ref `lazetoxdzwgsmpbivfmy`), shared with the Ichilov shifts app and the kobi_* walks app.
Only touch `brain_*` tables and functions. The client calls `brain_*` RPCs with the publishable key and the personal code.

## Claude's access (for analysis and comments)
Through the Supabase connector (`execute_sql`) as the project owner:
- read: `select * from brain_items where not archived ...`, `brain_health`, `brain_settings.goals`.
- leave a comment: insert into `brain_items` with `area='claude', kind='insight', source='claude'`; it shows on the ✨ Claude page.
- fill a meal's macros: update `data` of a `nutrition`/`meal` item and remove `needs_estimate`.
- add an event: insert with `area='calendar', kind='event', day, at_time`; it appears in the subscribed iPhone calendar within ~30 min.
Never read or print `code_hash` or `feed_token` into chat.

## Shipping an update
Run `scripts/bump.sh` before each push. It writes one build id into `sw.js`, `js/app.js` and `version.json`.
An open app checks `version.json` each time Ben comes back to it and reloads once when the id differs; the service worker fetches with `no-cache`, so the reload gets the new files. Without the bump, a Home Screen app can keep showing the old version until it is closed.
