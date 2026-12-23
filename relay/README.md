# Sync relay

The sheet's "Sync" button needs a small server, because LeetCode refuses requests that come straight from a web page.
Until this relay is deployed, the sheet uses two free public services that can be slow or rate-limited.
This folder is that server: one Cloudflare Worker that answers `GET /<username>` with the user's 20 most recent accepted problems.

Cloudflare's free plan covers 100,000 requests a day, and each username's answer is reused for 5 minutes.

## Deploy (about 5 minutes, once)

You need Node.js and a free Cloudflare account.

```bash
cd relay
```

```bash
npx wrangler login
```

```bash
npx wrangler deploy
```

The last command prints an address like `https://dsa-sheet-sync.<your-name>.workers.dev`.

## Switch the sheet to it

Open `index.html`, find this line near the top of the script, and paste the address between the quotes:

```js
const RELAY = "";
```

Commit and push. The sheet now asks your relay first and only falls back to the public services if it fails.

## Check it

Open `https://dsa-sheet-sync.<your-name>.workers.dev/<any-leetcode-username>` in a browser. You should see JSON with `total` and `recent`.

## Who can use it

Only pages served from the addresses in `ALLOWED` at the top of `worker.js` (and `localhost` for testing).
If the sheet moves to another address, add it there and run `npx wrangler deploy` again.
