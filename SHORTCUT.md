# The "Send to Simmer" shortcut

A web app can't read other websites, so this shortcut does it from Safari's Share sheet:

1. It reads the recipe on the page you're looking at. Most recipe sites include hidden
   recipe data (schema.org), and the shortcut takes that as it is.
2. If the page has no recipe data, it asks **Apple Intelligence on your iPhone** to pick out
   the recipe from the page text: ingredients, steps with quantities, timings, tags.
3. It **copies** the result. You open Simmer, tap **+** → **Paste from Shortcut**, check it, save.

Why copy and paste, instead of the shortcut opening Simmer directly? A Home Screen web app keeps
its own storage, separate from Safari. A shortcut that opens a link lands in Safari, and the
recipe would be saved there instead of in your Simmer. The clipboard reaches the right place
every time.

**You need:** iOS 17 or later. For step 2 you need an iPhone with Apple Intelligence turned on
and a version of Shortcuts with the **Use Model** action (iOS 26). Without it, build the
simpler version at the end; it works for most recipe sites.

Allow ten minutes. Take your time with the **If** step; it's the only fiddly part.

---

## Before you start

1. **Allow the script to run.** iPhone **Settings** → **Apps** → **Shortcuts** → **Advanced** →
   turn on **Allow Running Scripts**. (On older iOS: Settings → Shortcuts → Advanced.)
2. **Copy the script.** In Simmer: **Settings** → *Send to Simmer shortcut* → **Copy shortcut
   script**. Keep it on the clipboard for step 3 below.

## Build it

Open the **Shortcuts** app → **+** (new shortcut). Tap the name at the top → **Rename** →
`Send to Simmer`.

### 1. Make it appear in Safari's Share sheet

- Tap the **ⓘ** (details) button at the bottom → turn on **Show in Share Sheet** → **Done**.
- At the top of the shortcut you now see *Receive **Any** input from **Share Sheet***. Tap
  **Any**, deselect everything, select only **Safari web pages**, tap outside to close.
- If there's a line *If there's no input: …*, leave it as **Stop and Respond** / **Continue**.
  The default is fine.

### 2. Add "Run JavaScript on Web Page"

- Tap **Search Actions**, type `Run JavaScript`, tap **Run JavaScript on Web Page**.
- It reads *Run JavaScript on **Shortcut Input***. That's right.
- Tap inside the grey code box, select all of the sample code and delete it.
- Paste the script you copied from Simmer (long-press → **Paste**). It starts with
  `// Send to Simmer: read the recipe on this page.` and ends with
  `completion(JSON.stringify(out));`.

### 3. Add "If" (did the page have recipe data?)

- Search Actions → `If` → tap **If**.
- It reads *If **JavaScript Result** **Condition***. If the first slot doesn't say *JavaScript
  Result*, tap it and choose **JavaScript Result**.
- Tap **Condition** → **contains**.
- Tap **Text** and type exactly, with the quotes: `"jsonld"`

You now have *If JavaScript Result contains "jsonld"*, *Otherwise*, *End If*.

### 4. Inside the If: copy the recipe data

- Search Actions → `Copy to Clipboard` → drag (or tap) it so it sits **between *If* and
  *Otherwise***.
- It should read *Copy **JavaScript Result** to clipboard*. If it shows something else, tap the
  blue word and choose **JavaScript Result**.

### 5. Inside Otherwise: ask Apple Intelligence

First get the instructions: open Simmer → Settings → **Copy Apple Intelligence instructions**,
then come back to Shortcuts.

- Search Actions → `Use Model` → place **Use Model** between *Otherwise* and *End If*.
- Tap the model choice and pick **On-Device**. The page text stays on your iPhone. *Private
  Cloud Compute* also works and copes better with long pages; avoid *ChatGPT* unless you're
  happy to send the page to OpenAI.
- In the request box, paste the instructions (they end with `The page:`), add a space, then
  tap the variable bar above the keyboard and insert **JavaScript Result** at the end.
- If the action offers an output type, choose **Text**. Leave *Follow Up* off.

Then, still before *End If*:

- Search Actions → `Text` → add a **Text** action under Use Model. Type its contents on
  **three lines**, inserting the two blue variables from the variable bar:

  ```
  simmer-ai
  [JavaScript Result]
  ---
  [Response]
  ```

  The first line is the word `simmer-ai`. The second is the **JavaScript Result** variable.
  The third is three hyphens. The fourth is Use Model's output, which appears as **Response**
  (or the model's name).
- Search Actions → `Copy to Clipboard` → add it under the Text action. It should read
  *Copy **Text** to clipboard*.

### 6. After End If: tell yourself it worked

- Search Actions → `Show Notification` → put it **after *End If*** (the very end).
- Set the text to: `Recipe copied. Open Simmer, tap +, then Paste from Shortcut.`

### The finished shortcut

```
Receive Safari web pages from Share Sheet
Run JavaScript on Shortcut Input          ← the script from Simmer
If JavaScript Result contains "jsonld"
    Copy JavaScript Result to clipboard
Otherwise
    Use Model (On-Device)                  ← Simmer's instructions + JavaScript Result
    Text: simmer-ai / JavaScript Result / --- / Response
    Copy Text to clipboard
End If
Show Notification "Recipe copied…"
```

## Use it

1. In Safari, open a recipe page.
2. Tap **Share** → **Send to Simmer** (scroll the actions list, or **Edit Actions…** to move it up).
   The first run asks to let the shortcut access the website: tap **Allow** (or **Always Allow**).
3. Wait for the notification. The AI step can take 10–30 seconds on a long page.
4. Open **Simmer** from the Home Screen → **+** → **Paste from Shortcut**. iOS may ask to allow
   pasting; tap **Allow Paste**.
5. Check the review screen, then **Save**. If the recipe has no photo, pick one from the
   suggestions or add your own.

The badge on the review screen says how the recipe was read:
*Read from the page's recipe data*, *Read on your iPhone by Apple Intelligence*, or *Read by
simple rules – please check*.

---

## The simpler version (no Apple Intelligence)

Build steps 1 and 2 above, then add only:

```
Copy JavaScript Result to clipboard
Show Notification "Recipe copied…"
```

Pages with recipe data (most recipe sites) import exactly as with the full version. On pages
without it, the shortcut sends the page's text and Simmer's simple rules read it, so check the
review screen more carefully.

## If something goes wrong

| What you see | What to do |
|---|---|
| *Send to Simmer* isn't in the Share sheet | Shortcut details: **Show in Share Sheet** on, and *Safari web pages* ticked. In Safari's share sheet, scroll to the bottom → **Edit Actions…** |
| "Running scripts is not allowed" | Settings → Apps → Shortcuts → Advanced → **Allow Running Scripts** |
| Simmer says *The clipboard doesn't hold a recipe from the shortcut* | The shortcut didn't finish, or something else was copied since. Run it again and go straight to Simmer. |
| The steps or ingredients look jumbled | The page had no recipe data and the text was messy. Fix it on the review screen. Edit → **Regroup Steps for HomeView** re-sizes steps after you've edited them. |
| Use Model says it can't help, or returns nothing | Simmer falls back to its simple rules on the page text, so you still get a draft. Private Cloud Compute often does better on very long pages. |
| Paste does nothing | Long-press the box on **Paste a Recipe** and choose **Paste**. Simmer recognises the shortcut's text there too. |

## Optional experiment: open Simmer straight from the shortcut

The steps above use the clipboard because it's reliable. You can try opening Simmer directly
instead: replace the final *Show Notification* with

```
URL Encode [Clipboard]
Open URLs  https://<you>.github.io/recipes/app/#import=[URL Encoded Text]
```

(The app's address is in Simmer → Settings → **Copy address**.) On current iOS this usually opens
**Safari**, not your Home Screen Simmer. Simmer then shows *This opened in Safari, not in
Simmer*, because anything saved there stays in Safari's separate storage. If it opens your Home
Screen app on your iPhone, it works fine. It's left out of the main steps because Apple doesn't
promise it.

## For the curious: what the shortcut sends

- **With recipe data:** `{"url": "…", "jsonld": { …the page's schema.org Recipe… }}`
- **AI branch:** plain text, so nothing needs escaping:
  ```
  simmer-ai
  {"url": "…", "title": "…", "image": "…", "text": "…page text…"}
  ---
  {"title": "…", "ingredients": […], "steps": […], "tags": […], …}
  ```
  Simmer takes the first `{…}` after `---`, even inside ```` ``` ```` fences. If that isn't valid,
  it reads the page text with its simple rules instead.
- **Simple version, no recipe data:** `{"url": "…", "title": "…", "image": "…", "text": "…"}`

Simmer also accepts any of these after `#import=` in its address: raw, URL-encoded, or base64.
