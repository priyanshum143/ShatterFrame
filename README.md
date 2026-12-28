# ShatterFrame

A jigsaw game for the browser. Pick a photo and a difficulty, then rebuild the photo against the clock.

- **Four difficulties:** 24, 54, 96 or 216 pieces, cut differently every game.
- **Three peeks:** see the original for 10 seconds at a time. The clock stops while you look.
- **Pick up where you left off:** an unfinished puzzle is saved in your browser.
- **Personal leaderboard:** your best game at each difficulty, and how each new game ranks against your past ones.

## Do players need an account?

No. Anyone can play as a guest. To save results and see their leaderboard, players click **Sign in with
Google**. They never need a Supabase account: only the person hosting the game does.

## Run it

You need a recent version of Node.js.

```
npm install
npm run dev
```

Open http://localhost:5173. The game works without further setup, but sign-in and the leaderboard need
the steps below.

## Set up sign-in and the leaderboard

Do this once per hosted copy of the game.

1. Create a project at [supabase.com](https://supabase.com).
2. In its SQL editor, run `supabase/migrations/20261228000000_results.sql`.
3. In Google Cloud Console, create an OAuth client of type "Web application". Set its authorised
   redirect URI to `https://<project-ref>.supabase.co/auth/v1/callback`.
4. In Supabase, open the Google provider under Authentication and enter the client ID and secret.
5. In Supabase's authentication URL settings, set the site URL to `http://localhost:5173` and add
   `http://localhost:5173/` as a redirect URL.
6. Create a file called `.env.local` in the project folder, then restart the dev server:

   ```
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<publishable key>
   ```

The publishable key is meant to be public, and database rules let players see only their own results.
Never put the Supabase secret key or the Google client secret in this project.

## Test it

```
npm test        # game rules and database rules
npm run e2e     # full games in a real browser; needs Google Chrome
```

## Deploy

1. Run `npm run build` with the same two variables set, and host the `dist/` folder on any static host.
2. In Supabase, change the site URL to your live address and add it as a redirect URL.
3. In Google Cloud Console, move the app from "Testing" to "In production". Until then, sign-in may be
   limited to the test users you listed.

## Built with

TypeScript, Vite, Canvas 2D and Supabase. Tested with Vitest, PGlite and Playwright.
