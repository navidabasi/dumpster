# dumpster.

A minimal journaling web app with a lava-lamp gradient background where people can dump thoughts and attach photo stacks.
Try a live demo at: https://dumpster-alpha.vercel.app/
## What v1 Includes

- Centered composer with `dump it.` call-to-action
- Moving gradient light background with subtle texture
- Auth-gated save flow (Google OAuth + Email/password)
- Photo attachments (max 5, JPG/PNG/WEBP up to 8MB each)
- Flip-to-front photo stack with remove action before saving
- Snap-scroll timeline (one card per viewport)
- Entry CRUD (create, edit, delete)
- Connected timeline card style with left white connector line
- Default folder bootstrapping (`landfill`)
- Future-ready database placeholders for voice memos and sketches
- Burger menu with disabled placeholders for Calendar/Monthly/Yearly views

## Tech Stack

- [Next.js](https://nextjs.org/) App Router + TypeScript
- [Supabase](https://supabase.com/) Auth, Postgres, and Storage
- Ready for deployment on [Vercel](https://vercel.com/)

## Local Setup

1. Install dependencies:

```bash
npm install
```

2. Create a Supabase project (free tier).

3. Run the SQL migration in Supabase SQL Editor:

- Open [supabase/migrations/202604110101_dumpster_v1.sql](./supabase/migrations/202604110101_dumpster_v1.sql)
- Run the full script once

This creates all tables, RLS policies, and the `entry-photos` storage bucket.

4. Configure Auth providers in Supabase:

- Enable `Google` provider
- Enable `Email` provider (email/password)
- Add redirect URLs for local and production domains

5. Configure environment variables:

```bash
cp .env.example .env.local
```

Fill `.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

6. Start dev server:

```bash
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

## Deploy to Vercel

1. Push this project to GitHub.
2. Import the repo in Vercel.
3. Add these environment variables in Vercel project settings:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. Deploy.

## Notes

- Guest users can type, but saving requires account signup/login.
- Photo and sketch controls are account-gated in UI.
- Sketching and voice memo tables are prepared in schema, but UI is intentionally not enabled in v1.
