# dumpster.

A journal for dumping thoughts and photos, one light on the page at a time. Eight themes, folders,
favorites, a calendar and search. It opens and takes dumps without a connection; they wait on the phone
and send themselves later. Visitors can write before they have an account; the first dump saves itself
once they sign up. A dump can be shown to anyone with a link, a folder can be shared with people, a code
or the phone's own Face ID or fingerprint keeps the app shut, and it can remind you to write.

Built with Next.js 16 and React 19 as a **static site**. A small server on Cloudflare (`worker/`) signs
people in, passes dumps on to a Supabase database, keeps photos in R2 and sends the reminders. The page
itself talks to nobody but that server.

## Run it on your computer

You need Node 22.19 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. This is **local mode**: dumps stay in your browser and signing in is only
pretend. Good for working on the app, not for real use.

To work against your real Supabase project, copy the last three lines of `.env.example` to a file named
`.dev.vars`, fill them in, and use `npm run preview` instead. Dumps then go to the real database; photos
go to a pretend bucket on your computer.

## Set up Supabase

1. Make a project at https://supabase.com/dashboard. When it asks, leave the **Data API** on, and let it
   **not** expose new tables by itself.
2. **SQL Editor**: run the two files in `supabase/migrations/` once, in order. They make the tables and the
   row level security that keeps everyone out of everyone else's dumps.
3. **Project Settings > API Keys**: the address and the **publishable** key are `SUPABASE_URL` and
   `SUPABASE_KEY`. The secret key is not needed anywhere. **Never** put it in this folder.
4. **Authentication > Sign In / Providers > Email**: minimum password length 10.
5. **Authentication > URL Configuration**: your site's address is the **Site URL**.
6. **Emails.** Supabase's own only reach the people in your Supabase team, two an hour, and can't change a
   forgotten password. For everyone else, turn on **Authentication > Emails > SMTP Settings**:

   - **Without a domain:** a Gmail address made for this (people see it as the sender), with 2-Step
     Verification on and an [app password](https://myaccount.google.com/apppasswords). Host `smtp.gmail.com`,
     port `465`, the address as both sender and username. Good for about 500 emails a day.
   - **With a domain:** any mail service. Fewer of the emails end up in spam.

   Then **Authentication > Rate Limits** goes up to 30 emails an hour, which is as many new people. Raise it
   before you share the address widely. In the templates, the links have to be (with your site's address in front):

   | Template       | Link                            |
   | -------------- | ------------------------------- |
   | Confirm signup | `/?link={{ .TokenHash }}`       |
   | Reset password | `/?new=1&link={{ .TokenHash }}` |

7. **Google**, if you want that button to work: make an OAuth client (web) in the Google Cloud console
   with `https://<your site>/api/google/back` as a redirect URI. Its client id is `GOOGLE_CLIENT_ID`, and
   also goes in **Authentication > Sign In / Providers > Google**.

On the free plan Supabase keeps no backups, and pauses a project nobody has used for a week.

### Send the emails from another address

The address lives only in Supabase, so there is nothing to build or publish.

1. Get the new sender ready. Another Gmail address: 2-Step Verification and an app password, as in step 6.
   A mail service with your own domain: prove there that the domain is yours, and copy its host, port,
   username and password.
2. **Authentication > Emails > SMTP Settings**: change the sender address, username and password together, and
   the host and port if it isn't Gmail. Then **Save changes**. Leave **Enable custom SMTP** on: without it the
   emails only reach your Supabase team again, with Supabase's own texts.
3. Under **Templates**, check that the two links from step 6 are still there.
4. Ask for a new password on the site, with an account of yours. The email should come from the new address,
   and its link should work. Look in spam too.
5. Only then delete the old [app password](https://myaccount.google.com/apppasswords).

If the emails stop one day: changing a Google account's password also ends its app passwords. Make a new one
and paste it in SMTP Settings. Never put it in this folder.

## Put it on Cloudflare

First make the place for the photos: **Storage & databases > R2 > Overview**, go through the checkout
(it asks for a card, the first 10 GB are free), then **Create bucket** and name it `dumpster-files`.
`worker/files.ts` refuses new photos at 9 GB, so storage stays inside the free part.

```bash
npx wrangler login
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_KEY
npx wrangler secret put GOOGLE_CLIENT_ID
node scripts/push-keys.mjs | npx wrangler secret bulk
npm run deploy
```

The secrets are only needed once. The line with `push-keys` makes the keys for notifications. To build from GitHub instead: in Cloudflare, go to Workers & Pages,
create an application, import the repository, and use `npm run build` and `npx wrangler deploy`.

`vercel.json` turns off Vercel's automatic deploys, so a push never replaces the old site there.

`public/_headers` holds the caching and security headers. The Content-Security-Policy in it lets the page
talk to its own address only.

**Updates.** Every build writes `out/sw.js`, which keeps the app on the phone. When a new version is online,
it is fetched in the background, and once all of it is there the app asks to refresh.

## Sharing, and what a lock is

- **A link to a dump** shows that one dump in its writer's theme: no name, nothing else. It works until the
  writer turns it off.
- **An invite to a folder** lets one person in, once, within 24 hours. Everyone in the folder sees all of its
  dumps; only the writer of a dump can change it. When the owner stops sharing the folder or deletes it, the
  others are told and have 48 hours to keep copies.
- **The lock** is for whoever picks up your phone. It hides the app, it does not encrypt what is kept on the
  phone. Whoever forgets the code signs out, and in again with the password.

## Checks

```bash
npm run lint
npm run typecheck
npm test              # real browser, against the built site in local mode (first: npx playwright install chromium)
npm run test:server   # tries to break into the server and the database, both running on this computer
npm run test:dates    # the Persian calendar, for every month from 1950 to 2100
```

## Where things are

| Folder           | What                                                                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/components` | what you see: `light/` is the default theme and its variants, `glow/` the other four                                                         |
| `src/state`      | what happens: one small store, and the actions that change it                                                                                |
| `src/data`       | where it is kept: `outbox.ts` keeps everything on the phone and sends what is waiting; `http.ts` talks to our server, `local.ts` pretends to |
| `src/lib`        | themes, dates, icons, and `stage.js`, the engine that moves the light, wax and soil                                                          |
| `src/words`      | everything the app says, one file per language; a new one also goes in `index.ts`                                                            |
| `src/styles`     | the design's CSS, in the order it applies; see `src/app/layout.tsx`                                                                          |
| `worker`         | the server on Cloudflare: signing in, dumps, photos, sharing and reminders. It checks who is asking; the database checks again               |
| `supabase`       | the database: `migrations/` is the one in use, `old/` belongs to the first version of the app                                                |
