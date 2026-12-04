# Simmer for the Home Screen

Simmer is your recipe box as a web app you add to your iPhone's Home Screen. It works without
the App Store and without a computer once it's set up. It keeps your recipes on your iPhone,
plans your week, builds a shopping list, and sends a recipe to Safari so **HomeView** can
cook along with you (Start Cooking, one step per screen, tap-to-start timers).

It does the same jobs as the Simmer iPhone app, written as a web page:

- **Add recipes** by pasting text in any shape, or from Safari with the *Send to Simmer*
  shortcut. Simmer tidies them into ingredients and steps, puts quantities into the steps
  ("Fry 1 chopped onion", not "Fry the onion") and sizes the steps for HomeView. A whole
  method in one paragraph becomes a few cards of one or two actions each, with about one timer
  per card. Tiny steps like "Wait 5 minutes." are joined to the next action.
- **Smart tags** such as Indian, Mexican, Dessert, Breakfast, High Protein, Vegetarian, Vegan
  and Quick. They are worked out from the recipe, and you can tap a tag to filter your recipes.
- **A photo for every recipe.** When a recipe arrives without one, Simmer suggests free-to-use
  photos (Creative Commons, from [Openverse](https://openverse.org)). Tap one to use it; its
  credit line is kept with the recipe and printed on its page. You can also choose your own.
- **Plan** the week and keep a **Shopping** list.
- **Cook on HomeView**: one tap publishes a tidy page for the recipe, waits until it's live,
  then opens it in Safari for Handoff or AirDrop to HomeView.

Everything you add stays on your iPhone. The only time anything leaves it is:

- **Cook on HomeView:** the recipe is published as a page on your own GitHub site.
- **Finding a photo:** only the recipe's title is sent to Openverse.

---

## What you need

- An iPhone with iOS 17 or later (iOS 18+ recommended for the shortcut's Apple Intelligence step).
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

1. Recipes → **+** → **Add Sample Recipe**.
2. Open it and tap **HomeView**. Simmer publishes the page and waits until GitHub serves it.
   The first time takes about a minute; later it's usually 20–60 seconds. Then tap
   **Open in Safari**.
3. With Safari showing the recipe, HomeView offers it through Handoff. Or tap **Share → AirDrop →
   HomeView** in Safari. On HomeView, tap **Start Cooking**.

For Handoff, both devices need the same Apple Account, Wi-Fi and Bluetooth on, and Handoff on
(iPhone: Settings → General → AirPlay & Continuity).

### 8. Add the "Send to Simmer" shortcut (optional, recommended)

It lets you send a recipe from any web page in Safari. Build it once by following
**[SHORTCUT.md](SHORTCUT.md)**. Simmer's Settings has buttons that copy the two pieces of text it
needs, so you don't have to type them.

---

## Using it

| To… | Do this |
|---|---|
| Add a recipe from a website | Safari → **Share** → **Send to Simmer**, then in Simmer: **+** → **Paste from Shortcut** |
| Add a recipe you have as text | **+** → **Paste a Recipe**, paste, **Import Recipe**. Headings like "Ingredients" and "Method" help. |
| Type one in | **+** → **Write It Myself** |
| Fix tags | Edit → **Tags** (comma-separated), or **Suggest** |
| Re-size steps for HomeView | Edit → **Regroup Steps for HomeView** |
| Find a photo | Edit or review screen → **Find one**, tap a photo |
| Filter by tag | Tap a tag chip on the Recipes screen, or on a recipe |
| Plan a meal | Recipe → **⋯** → **Plan for a Day…**, or the **Plan** tab |
| Shopping list | Recipe → **Add All to Shopping List**; the **Shopping** tab to tick off and share |
| Stop publishing a recipe's page | Recipe → **⋯** → **Unpublish Page** (deletes the page; a new address is used next time) |

Settings → **Cooking** has three switches:

- **Put quantities into steps.**
- **Group steps for HomeView.**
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
  Home Screen app (and the other way round). If the shortcut ever opens Simmer in Safari,
  Simmer says so; open the Home Screen app and use **Paste from Shortcut** instead.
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
    js/app.js             screens, navigation, actions
    js/db.js              IndexedDB (recipes, shopping)
    js/art.js             generated artwork and the HomeView glyph
    js/photos.js          Openverse photo suggestions
    js/shortcut-script.js the shortcut's JavaScript and Apple Intelligence instructions
    js/core/              logic with no DOM: ported from the Swift app
      heuristic-parser.js, ingredient-line.js, step-enricher.js, jsonld.js, text-tools.js,
      page-renderer.js, github.js, launcher.js, recipe.js,
      importer.js         every import path, and the finishing pass (quantities → steps → tags)
      steps.js            step grouping for HomeView
      tags.js             smart tags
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

Publishing can't be tried locally without a real token and repository. The tests use a fake
GitHub to check every request Simmer would send.
