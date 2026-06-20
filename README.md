# InventorBerry 📟

Chat with history's inventors on a fake BlackBerry. A WhatsApp-style messenger
where you summon any real inventor — by name or by what they made — and they
reply in character, in the voice and idiom of their era.

It's a single static site (HTML/CSS/JS, no build step). Conversations and your
API key live only in your browser's `localStorage`.

## How it works

- **Summon anyone.** Tap **✎**, then finish *"I want to talk to the inventor of…"*
  with a name (`Nikola Tesla`), a thing (`the telephone`), or a field (`flight`).
  Claude figures out who you mean and stays in character.
- **Type or talk.** Tap the 🎙 mic to dictate (uses the browser's built-in speech
  recognition — works best in Chrome).
- **Threads persist.** Each inventor is a separate chat, saved between visits.
- Powered by the Anthropic API, model `claude-haiku-4-5`.

## Setup

1. Get an API key from <https://console.anthropic.com> (it looks like `sk-ant-…`).
2. Open the app, tap **⚙ Settings**, paste the key, and **Save**.
   - The key is stored only in this browser and sent straight to Anthropic. Each
     person who uses the site needs their own key.

## Run locally

Just open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Host on GitHub Pages

1. Create a repo and push these three files (`index.html`, `styles.css`, `app.js`)
   plus this README to the default branch.

   ```sh
   git init
   git add .
   git commit -m "InventorBerry"
   git branch -M main
   git remote add origin https://github.com/<you>/<repo>.git
   git push -u origin main
   ```

2. In the repo: **Settings → Pages → Build and deployment**, set **Source** to
   *Deploy from a branch*, branch **main**, folder **/ (root)**, and save.
3. Your site goes live at `https://<you>.github.io/<repo>/` within a minute or two.

## A note on the API key

Because GitHub Pages only serves static files, there's no server to keep a secret
on — so the app asks each visitor for their own Anthropic key and keeps it in their
browser. Don't hard-code your key into `app.js` and push it to a public repo; it
would be visible to everyone. If you later want a single shared key hidden from
users, put a small serverless proxy (e.g. a Cloudflare Worker) in front of the
Anthropic API and point `API_URL` in `app.js` at it.

## Disclaimer

Replies are AI roleplay for fun and learning — not the actual words or views of
the real historical figures, and not always historically accurate.
