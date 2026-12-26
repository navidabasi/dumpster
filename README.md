# dumpster.

A journal for dumping thoughts and photos, one light on the page at a time. Eight themes, folders,
favorites, a calendar and search. Visitors can write before they have an account; the first dump
saves itself once they sign up.

Built with Next.js 16 and React 19 as a **static site**: everything runs in the browser. Accounts
and dumps live in Firebase, on its free plan. Cloudflare serves the site and keeps the photos, in R2.

## Run it on your computer

You need Node 24 (22.19 or newer also works, with a few warnings from Firebase's packages).

```bash
npm install
npm run dev
```

Open http://localhost:3000. Without Firebase keys it starts in **local mode**: dumps stay in your
browser and signing in is only pretend. Good for working on the app, not for real use.

To work against your real Firebase project, copy `.env.example` to `.env.local`, fill it in, and use
`npm run preview` instead: photos go through `worker/`, which `npm run dev` does not run. The preview
keeps photos in a pretend bucket on your computer, so the real site won't have the ones you add there.

## Set up Firebase

1. Make a project at https://console.firebase.google.com and add a **web app** to it. The config it
   shows you is what goes into `.env.local`.
2. **Authentication > Sign-in method**: switch on **Google** and **Email/Password**.
3. **Authentication > Settings > Authorized domains**: add every address the site will have. A
   domain that is missing here makes Google sign-in fail.
4. **Firestore Database**: create it (production mode, a location near you; it can't be changed later).
5. Put the rules in place. Without this step nothing can be saved:

   ```bash
   npx firebase-tools login
   npx firebase-tools use --add
   npx firebase-tools deploy --only firestore
   ```

The keys in `.env.local` are public by design and end up in the page. What keeps dumps private are
`firestore.rules` and `worker/files.ts`. **Never** put a service account key in this folder.

If something in Firebase isn't right, the page says something short and the browser console shows
the real reason, on a line starting with `dumpster:`.

## Put it on Cloudflare

First make the place for the photos: **Storage & databases > R2 > Overview**, go through the checkout
(it asks for a card, the first 10 GB are free), then **Create bucket** and name it `dumpster-files`.
`worker/files.ts` refuses new photos at 9 GB, so storage stays inside the free part.

The keys are copied into the site **when it is built**. If you change one, build and deploy again.

**From your computer:** with `.env.local` filled in,

```bash
npx wrangler login
npm run deploy
```

**From GitHub:** in Cloudflare, go to Workers & Pages, create an application and import the repository.

| Setting         | Value                                                         |
| --------------- | ------------------------------------------------------------- |
| Build command   | `npm run build`                                               |
| Deploy command  | `npx wrangler deploy`                                         |
| Build variables | the four `NEXT_PUBLIC_FIREBASE_...` names from `.env.example` |

They must be **build** variables. Ones set only for the running Worker arrive too late, and the site
will say "this app isn't connected yet".

`vercel.json` turns off Vercel's automatic deploys, so a push never replaces the old site there.

**Your own domain:** add it to the Worker under Settings > Domains & Routes, then add the same domain
to Firebase's authorized domains (step 3 above). Do that for the `workers.dev` address too if you use it.

`public/_headers` holds the caching and security headers. The Content-Security-Policy in it lists
every outside address the page may talk to, so a new service has to be added there first.

The only server code is `worker/`, which hands out photos. If you ever need Next.js itself on the
server (server rendering, API routes, server actions), take `output: "export"` out of
`next.config.ts` and use an adapter; Cloudflare recommends
[vinext](https://github.com/cloudflare/vinext) for Next.js apps.

## Bring over the old data

`scripts/migrate-from-supabase.mjs` copies people, folders, dumps, photos and profile pictures from
the old Supabase project. The top of the file explains how to run it. It only counts until you add
`--write`, changes nothing in Supabase, and can be run again if it stops halfway.

**It has only been tried on made-up data.** Look at the dry run first, then try it with
`--only=your@email`. Things to know:

- Old passwords can't be copied. People who had one use "forgot your password?" once. People who used
  Google sign in with Google as before.
- The old app put everything into a default folder. There is none now, so those dumps are in no folder.
- The service keys it needs open everything. Keep them out of this folder and delete them afterwards.

`supabase/` describes the old database. Keep it until the data has moved, then delete it.

## Checks

```bash
npm run lint
npm run typecheck
npm test              # real browser, against the built site in local mode (first: npx playwright install chromium)
npm run test:files    # who may fetch, add and delete photos, against a stand-in for R2
npm run test:migrate  # the copy script, against stand-ins for Supabase, Firebase and R2
npm run test:rules    # the security rules, in Firebase's emulator (needs Java 25 and Node 24)
```

## Where things are

| Folder           | What                                                                                   |
| ---------------- | -------------------------------------------------------------------------------------- |
| `src/components` | what you see: `light/` is the default theme and its variants, `glow/` the other four   |
| `src/state`      | what happens: one small store, and the actions that change it                          |
| `src/data`       | where it is kept: `backend.ts` is the contract, `firebase.ts` and `local.ts` fulfil it |
| `src/lib`        | themes, dates, icons, and `stage.js`, the engine that moves the light, wax and soil    |
| `src/styles`     | the design's CSS, in the order it applies; see `src/app/layout.tsx`                    |
| `worker`         | the photo service on Cloudflare: checks who is asking, then opens the R2 bucket        |
