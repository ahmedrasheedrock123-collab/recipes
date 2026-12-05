# Simmer for the Home Screen

Simmer is your recipe box as a web app you add to your iPhone's Home Screen. It works without
the App Store and without a computer once it's set up. It keeps your recipes on your iPhone,
plans your week, builds a shopping list, and sends a recipe to Safari so **HomeView** can
cook along with you (Start Cooking, one step per screen, tap-to-start timers).

It does the same jobs as the Simmer iPhone app, written as a web page:

- **Import with Claude** (optional): paste a recipe **link** from any site, or text from
  anywhere, and Claude reads it for you. You get the title, description, times, ingredients,
  steps with quantities sized for HomeView, tags and the photo. It needs your own Claude API
  key; see step 8.
- **Calories and macros per serving**, worked out by Claude and shown at the top of each
  recipe: calories, protein, carbs and fat. Claude estimates every ingredient; Simmer adds
  them up and divides by the servings. Tap the line under the numbers to see the breakdown.
  If you change the ingredients, the numbers are marked out of date until you recalculate.
- **Tidy up & break down** (Claude section on every recipe): Claude fixes the formatting and
  rewrites the method as clear, swipe-sized steps with quantities. You see it on the edit
  screen first; nothing changes until you tap Save.
- **Add recipes** with the **Add** button at the bottom: paste a link or text in any shape,
  or write one yourself. Simmer tidies them into ingredients and steps, puts quantities into the steps
  ("Fry 1 chopped onion", not "Fry the onion") and sizes the steps for HomeView. A whole
  method in one paragraph becomes a few cards of one or two actions each, with about one timer
  per card. Tiny steps like "Wait 5 minutes." are joined to the next action.
- **Smart tags** such as Indian, Mexican, Dessert, Breakfast, High Protein, Vegetarian, Vegan
  and Quick. They are worked out from the recipe, and you can tap a tag to filter your recipes.
- **A photo for every recipe.** When a recipe arrives without one, Simmer suggests free-to-use
  photos (Creative Commons, from [Openverse](https://openverse.org)). Tap one to use it; its
  credit line is kept with the recipe and printed on its page. You can also choose your own.
- **Servings − / +** on every recipe: the amounts in the ingredients (and the weights and
  spoons in the steps) change to match. The shopping list and the HomeView page use the
  servings you chose; the saved recipe keeps its own amounts.
- **Plan** the week and keep a **Shopping** list.
- **Cook on HomeView**: one tap publishes a tidy page for the recipe, waits until it's live,
  then opens it in Safari for Handoff or AirDrop to HomeView.

Everything you add stays on your iPhone. The only time anything leaves it is:

- **Cook on HomeView:** the recipe is published as a page on your own GitHub site.
- **Finding a photo:** only the recipe's title is sent to Openverse.
- **Putting a recipe's photo on its page:** if the photo's own site won't let Simmer download
  it, Simmer asks [wsrv.nl](https://wsrv.nl), a free public image service, to fetch it. Only
  the photo's web address is sent.
- **Claude:** the link or text you paste, or the recipe you ask Claude to tidy or work out
  nutrition for, is sent to Anthropic.
- **A link Claude can't open:** some sites are off-limits to Claude's own web reader (for
  example BBC Good Food). Then Simmer opens the page itself through
  [Jina Reader](https://jina.ai/reader) (r.jina.ai), a free public service, and gives Claude the
  recipe as text. Only the recipe's link is sent to Jina.

---

## What you need

- An iPhone with iOS 17 or later.
- A free [GitHub](https://github.com) account. GitHub Pages hosts both the app and the recipe
  pages HomeView opens. HomeView needs a public `https://` address it can load itself.
- About 20 minutes, once. You can do all of it on the iPhone in Safari.

## Set it up

### 1. Make the repository

1. Sign in at [github.com](https://github.com), tap **+** → **New repository**.
2. Name it `recipes` (any name works; it becomes part of the address).
3. Choose **Public**. GitHub Pages is free only for public repositories, and HomeView must be
   able to load the pages without signing in.
4. Tick **Add a README file**, then **Create repository**.

### 2. Upload the app

1. In the new repository, tap **Add file** → **Upload files**.
2. Drag the **`app`** folder from this download onto the page, the whole folder, so the files
   land in `app/…` (on a Mac, drag it from Finder; on iPhone use **choose your files** and keep
   the folder structure, or do this step on a computer).
3. Tap **Commit changes**.

You should now see `app/index.html`, `app/js/…`, `app/icons/…` in the repository.

### 3. Turn on GitHub Pages

1. Repository **Settings** → **Pages**.
2. *Source*: **Deploy from a branch**. *Branch*: **main**, folder **/ (root)**. **Save**.
3. Wait a minute or two. The page shows *Your site is live at
   `https://<your-user-name>.github.io/recipes/`*.

Your app's address is that plus `app/`:

```
https://<your-user-name>.github.io/recipes/app/
```

### 4. Make a token, so Simmer can publish recipe pages

Simmer publishes a recipe's page into the same repository, under `r/`. It needs a
*fine-grained personal access token* that can only touch this one repository.

1. GitHub → your photo → **Settings** → **Developer settings** → **Personal access tokens** →
   **Fine-grained tokens** → **Generate new token**.
2. *Name*: `Simmer`. *Expiration*: up to a year (you'll paste a new one when it runs out).
3. *Repository access*: **Only select repositories** → `recipes`.
4. *Permissions* → *Repository permissions*:
   - **Contents**: Read and write
   - **Pages**: Read and write
5. **Generate token** and copy it (it starts with `github_pat_`). You won't see it again.

### 5. Add Simmer to your Home Screen

1. Open your app's address (`https://<you>.github.io/recipes/app/`) in **Safari**.
2. Tap **Share** → **Add to Home Screen**. Leave **Open as Web App** on. Tap **Add**.
3. Open **Simmer** from the Home Screen (not from Safari: see "Good to know" below).

### 6. Connect

1. In Simmer, go to **Settings**. *User* and *Repo* are filled in from the address; check them.
2. Paste the token into **Token**.
3. Tap **Connect & Set Up Pages**. Simmer checks the token, adds two small files the site
   needs (`robots.txt` and `.nojekyll`), and confirms Pages is on. Each step is listed.

### 7. Try it

1. Tap **Add** at the bottom → **Add the Sample Recipe**.
2. Open it and tap **Cook on HomeView**. The first time, Simmer publishes the page and waits
   until GitHub serves it (30–60 seconds). After that, pages are made ready in the
   background when you save or open a recipe, so this is usually a second or two. Then tap
   **Open in Safari**.
3. With Safari showing the recipe, HomeView offers it through Handoff. Or tap **Share → AirDrop →
   HomeView** in Safari. On HomeView, tap **Start Cooking**.

For Handoff, both devices need the same Apple Account, Wi-Fi and Bluetooth on, and Handoff on
(iPhone: Settings → General → AirPlay & Continuity).

### 8. Turn on Claude (optional, the easiest way to add recipes)

With this on, you tap **Add**, paste a recipe link (or any text) and tap
**Import with Claude**.

1. Go to **[console.anthropic.com](https://console.anthropic.com)** and sign up or sign in. This is
   separate from a Claude.ai subscription.
2. **Billing**: add a little credit (e.g. $5). You pay per recipe:
   - **Best** (Claude Opus 5.5): about 5–15¢
   - **Cheaper** (Claude Haiku 5.5): under 1¢
3. **Limits**: set a monthly spend limit, so the key can never cost more than you choose.
4. **API Keys** → **Create Key**, name it `Simmer`, and copy it (it starts with `sk-ant-`).
5. In Simmer: **Settings → Claude**, paste it into **API key**, tap **Check Key**. You should see
   *✓ Key works*.

The same key turns on the **Claude** section on each recipe (Tidy up & break down; Calories &
macros per serving). Each of those costs about the same as an import, or less.
The nutrition figures are estimates from standard food values, so treat them as a guide.

The key is stored only in this app on this iPhone (not in backups, not on GitHub). To stop it
working, delete it in the console under API Keys.

If Claude can't open a page (a few sites block it), copy the recipe text from the page and paste
that instead. If Claude is unavailable, pasted text is still read by Simmer's simple rules.

---

## Using it

| To… | Do this |
|---|---|
| Add a recipe from a website | Copy the page's link → **Add** → **Paste** → **Import with Claude** (needs Claude, step 8). Without Claude, copy the recipe text from the page instead. |
| Add a recipe you have as text | **Add** → **Paste**, then **Import Recipe**. Headings like "Ingredients" and "Method" help. |
| Type one in | **Add** → **Write It Myself** |
| Cook for more or fewer people | Recipe → **−** / **+** next to the servings. **Reset** goes back to the recipe's own amounts. |
| See calories and macros | Recipe → **Claude** → **Calories & macros per serving**. Imports with Claude include them already. |
| Clean up a messy recipe | Recipe → **Claude** → **Tidy up & break down**, check it, **Save** |
| Fix tags | Edit → **Tags** (comma-separated), or **Suggest** |
| Re-size steps for HomeView | Edit → **Regroup Steps for HomeView** |
| Find a photo | Edit or review screen → **Find one**, tap a photo |
| Filter by tag | Tap a tag chip on the Recipes screen, or on a recipe |
| Plan a meal | Recipe → **⋯** → **Plan for a Day…**, or the **Plan** tab |
| Shopping list | Recipe → **Add All to Shopping List**; the **Shopping** tab to tick off and share |
| Stop publishing a recipe's page | Recipe → **⋯** → **Unpublish Page** (deletes the page; a new address is used next time) |

Settings → **Cooking** has four switches:

- **Put quantities into steps.**
- **Group steps for HomeView.**
- **Get pages ready in advance** (on): publishes a recipe's page quietly when you save it or
  first open it, so **Cook on HomeView** doesn't wait 30–60 seconds for GitHub. Turn it off if
  you'd rather only recipes you cook get a page.
- **Always open in Safari.** Keep this on: only the real Safari app can hand a page to HomeView,
  and Simmer's own browser sheet can't.

## Back up

Your recipes live in this app's storage on your iPhone. iOS can clear a web app's data if you
don't open it for a long time or the phone runs very low on space, and deleting the Home Screen
icon deletes the data too. So:

- **Settings → Export Backup (JSON)** now and then, and save it to Files or iCloud Drive.
- **Settings → Import Backup…** brings everything back (recipes, photos, plan, shopping list).
  Recipes with the same ID are replaced by the backup's copy; nothing else is removed.

Backups never contain your GitHub token.

## Privacy

- Recipe pages are **public but unlisted**. Each lives at a random 20-character address
  (`…/recipes/r/k7m2…/`), is marked *noindex* and is blocked in `robots.txt`, so search engines
  skip it. But anyone with the link can open it, and because the repository is public, anyone
  browsing it on GitHub can see the published pages. Don't publish anything private. Use
  **Unpublish Page** to remove one.
- Your token is stored only in this app on this iPhone (not in backups, not in the pages).
  It can only change the `recipes` repository. To revoke it: GitHub → Settings → Developer
  settings → Fine-grained tokens → Simmer → **Delete**.
- Photo suggestions send only the recipe's title to Openverse. Suggested photos are Creative
  Commons licensed. Simmer keeps the credit line (title, author, licence, link) and shows it on
  the recipe and its page, which is what those licences ask for. Check the photo's page if you
  plan to use it anywhere else.

## Good to know

- **Open Simmer from the Home Screen, not from a Safari tab.** iOS keeps a Home Screen web app's
  data separate from Safari's, so recipes saved in a Safari tab don't show up in the
  Home Screen app (and the other way round).
- **Why does publishing take 30–60 seconds?** Every change to the repository makes GitHub
  rebuild and redeploy the whole site before the new page can be opened; Simmer can't speed
  that part up. It sends the photo and page in one change (one rebuild) and, with **Get pages
  ready in advance**, does it before you need it.
- **New app icon:** iOS keeps the icon from when you added Simmer to the Home Screen. To get
  the new one: **Settings → Export Backup (JSON)** first (deleting the icon deletes the app's
  data), delete Simmer from the Home Screen, add it again from Safari, then
  **Settings → Import Backup…**. Your Claude key and GitHub token need pasting in again.
- **"Safari didn't open?"** Simmer opens pages in the Safari app with a special link
  (`x-safari-https://…`). Apple doesn't document it. If a future iOS ignores it, use the
  **Safari didn't open?** link in the same box. It opens the page in a sheet inside Simmer,
  where the compass button moves it to Safari. Or use **AirDrop** to HomeView from the
  sheet's share button.
- **Works offline** for browsing, planning and your shopping list. Publishing and photo search
  need a connection.

## Updating the app

When you get a newer version of the `app` folder:

1. In the repository, open the `app` folder → **Add file** → **Upload files**, drag in all the
   new files (same names replace the old ones), **Commit changes**.
2. Wait a minute for Pages, then open Simmer, close it from the app switcher and open it again.
   (Simmer works offline, so the first launch after an update still shows the old version while
   it downloads the new one; the next launch uses it.)

Your recipes are not affected; they live on the iPhone, not in the repository. The
published pages under `r/` are not affected either.

## For developers

No build step and no dependencies: plain HTML, CSS and JavaScript modules.

```
web/
  app/                    the web app (this folder goes in the repo as app/)
    index.html, styles.css, manifest.webmanifest, sw.js, icons/
    brand/                the "Night Kitchen" brand kit: lockup, steam mark, icon, tokens, sample photo
    js/app.js             screens, navigation, actions
    js/db.js              IndexedDB (recipes, shopping)
    js/art.js             generated artwork and the HomeView glyph
    js/photos.js          Openverse photo suggestions
    js/claude.js          Import with Claude: loads the SDK, plain-language errors
    vendor/anthropic-sdk.js  the official Anthropic TypeScript SDK (v1.17.0), bundled with esbuild
    js/core/              logic with no DOM: ported from the Swift app
      heuristic-parser.js, ingredient-line.js, step-enricher.js, jsonld.js, text-tools.js,
      page-renderer.js, github.js, launcher.js, recipe.js,
      importer.js         every import path, and the finishing pass (quantities → steps → tags)
      claude-import.js    the Claude requests: import (web fetch), tidy-up, nutrition; structured JSON
      page-reader.js      opens a page Claude can't (via r.jina.ai): its recipe data as text, its photo
      video-photo.js      a recipe from a YouTube video gets the video's thumbnail as its photo
      nutrition.js        per-serving totals from Claude's per-ingredient estimate; out-of-date check
      steps.js            step grouping for HomeView
      tags.js             smart tags
      scale.js            servings − / +: scaling amounts in ingredients and steps
  tests/                  node:test unit tests
```

Run the tests (Node 20+):

```bash
cd web && node --test tests/*.test.mjs
```

Serve it locally and open `http://localhost:8000/app/`:

```bash
cd web && python3 -m http.server 8000
```

Publishing and Claude can't be tried locally without a real token / API key. The tests use a
fake GitHub and a fake Claude API to check every request Simmer would send.
