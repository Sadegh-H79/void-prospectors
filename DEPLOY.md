# Deploying Void Prospectors for free

The game is a plain static website: just upload the folder. Any of these work. The room link a host shares is simply the site address plus `?room=abc123`.

## Option A: GitHub Pages (free, permanent, all in the browser)

1. Sign in at github.com and create a **new public repository**, for example `void-prospectors`.
2. On the empty repository page click **uploading an existing file**, drag in everything inside the `void-prospectors` folder (`index.html`, `css`, `js`, and the rest), and press **Commit changes**.
3. Open **Settings → Pages**. Under *Build and deployment* choose **Deploy from a branch**, branch **main**, folder **/ (root)**, and **Save**.
4. After a minute the page shows your address, such as `https://YOUR-NAME.github.io/void-prospectors/`. That's the game.

With git instead: `git init && git add . && git commit -m "Void Prospectors" && git branch -M main && git remote add origin https://github.com/YOUR-NAME/void-prospectors.git && git push -u origin main`, then step 3.

## Option B: Cloudflare Pages (free, works with private repos too)

1. In the Cloudflare dashboard open **Workers & Pages → Create → Pages → Upload assets**.
2. Name the project, drag in the folder, and deploy. You get `https://your-project.pages.dev`.

## Option C: Netlify Drop

Go to https://app.netlify.com/drop and drag the folder onto the page. Sign in (free) to keep the site; anonymous drops expire.

## Trying it on your own computer

Opening `index.html` straight from disk doesn't work, because browsers block modules on `file://`. Run a tiny local server from inside the folder instead:

```
npx serve .          # or: python3 -m http.server 8080
```

Then open the address it prints. Online rooms work from `localhost` too, but your friends can only join a publicly hosted copy.

## If a friend can't connect

The game connects players directly (WebRTC). That works on almost all home Wi-Fi and most mobile networks. A few strict networks (some offices, universities, or mobile carriers) block direct connections; those players see "Connecting…" forever. The fix is a TURN relay server:

1. Get free TURN credentials, for example from Metered (metered.ca, free tier) or Cloudflare Calls TURN.
2. Put them in `js/config.js`:

```js
iceServers: [{ urls: 'turn:YOUR_TURN_HOST:3478', username: 'USER', credential: 'PASS' }],
```

3. Upload the changed file.

The free public PeerJS signalling server (0.peerjs.com) is only used to introduce players to each other. If it's ever down, you can run your own (`npx peer --port 9000`) and set `peerServer` in `js/config.js`.

## Running the tests and the balance simulator

Needs Node.js 18 or later, nothing to install:

```
node sim/test.mjs                 # rules tests, including 600 full bot games
node sim/balance.mjs 9000 none    # base game balance report
node sim/balance.mjs 9000 all     # with every module on
```
