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

**"The room isn't reachable right now"** means the host's browser isn't registered with the connection server. Keep the game tab open (it can be in the background) and the computer awake. The game reconnects on its own, and a guest who is waiting joins automatically as soon as the room is back.

**"Still trying to connect directly to the host"** means both browsers found each other but a network (often mobile data, a VPN, or an office network) blocks the direct link. The friend can try switching between Wi-Fi and mobile data or toggling their VPN. The permanent fix is a free TURN relay, which passes the traffic through a server when a direct link isn't possible:

1. Sign up for a free relay. ExpressTURN (expressturn.com) needs only an email and gives 1,000 GB a month; this game already uses one. Metered (metered.ca) also works (TURN server, about 20 GB a month free, plenty for a board game).
2. In the Metered dashboard, create a TURN credential and copy the "credentials API" link. It looks like `https://YOUR-APP.metered.live/api/v1/turn/credentials?apiKey=...`.
3. Put it in `js/config.js`:

```js
iceServersUrl: 'https://YOUR-APP.metered.live/api/v1/turn/credentials?apiKey=YOUR_KEY',
```

Or list servers directly:

```js
iceServers: [{ urls: 'turn:YOUR_TURN_HOST:3478', username: 'USER', credential: 'PASS' }],
```

4. Upload the changed file. The relay is only used when a direct connection fails.

The free public PeerJS signalling server (0.peerjs.com) is only used to introduce players to each other. If it's ever down, you can run your own (`npx peer --port 9000`) and set `peerServer` in `js/config.js`.

## Running the tests and the balance simulator

Needs Node.js 18 or later, nothing to install:

```
node sim/test.mjs                 # rules tests, including 600 full bot games
node sim/balance.mjs 9000 none    # base game balance report
node sim/balance.mjs 9000 all     # with every module on
```
