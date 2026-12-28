# Void Prospectors

**[Play it in your browser](https://sadegh-h79.github.io/void-prospectors/)**

![A game in progress: crystals on the left, three tiers of cards in the middle, players on the right](docs/screenshot.jpg)

An online space-mining card game for 2 to 4 players. Collect five kinds of crystal, build drill rigs, orbital stations and megastructures that give you permanent discounts and points, and win the backing of the great guild charters. First to 15 points triggers the final round.

- Plays in the browser on desktop and phone.
- Online with friends through a room link. No accounts, no server to run or pay for.
- Bots (easy, normal, hard) can fill any empty seat, and a host can hand a disconnected friend's seat to a bot.
- Pass-and-play on one device, with a "pass the device" screen so nobody sees hidden cards.
- Four optional expansion modules: **Cosmic Events**, **Captains**, **Contracts** (public goals that give you a permanent ability) and **Citadels** (the game ends when someone founds a citadel, which needs points plus certain cards, instead of at a points target).
- An original card set (95 cards, 15 charters) balanced with tens of thousands of simulated games. See [BALANCE.md](BALANCE.md).

## Play it

Open [the game](https://sadegh-h79.github.io/void-prospectors/), type a name and press **Create an online room**. Send the link to your friends. Add bots if you are fewer than you'd like, pick the modules, and launch. To host your own copy, see [DEPLOY.md](DEPLOY.md).

The host's browser runs the game, so the host keeps their tab open. If the host reloads or loses connection, the game is saved in their browser and the room comes back on its own; friends reconnect automatically. A guest who reloads the page goes straight back to their seat without pressing Join again.

## How it works

| File | What it does |
| --- | --- |
| `index.html`, `css/style.css` | The page and its look |
| `js/cards.js` | All cards, charters, captains, events and contracts |
| `js/engine.js` | The rules: pure functions over a JSON game state |
| `js/bot.js` | Computer players |
| `js/host.js` | The authoritative game host: lobby, turns, bots, save/restore |
| `js/net.js` | Peer-to-peer networking with PeerJS (WebRTC) |
| `js/ui.js`, `js/art.js` | Screens, the crystals (`img/gems`) and the card art loader |
| `img/cards/` | Optional card paintings, one per tier and colour (see its README) |
| `img/phone/` | Smaller copies of the card and charter paintings, for phones |
| `fonts/` | The game's fonts, served with it |
| `js/patch.js` | Updates only the parts of the page that changed |
| `js/main.js` | Wires it all together |
| `js/config.js` | Optional: TURN servers or your own signalling server |
| `sim/test.mjs` | Rules tests (`node sim/test.mjs`) |
| `sim/balance.mjs` | Balance simulator (`node sim/balance.mjs 9000 all`) |

Networking: the host's browser registers the room code with the free public PeerJS signalling server, and each guest opens a direct WebRTC data channel to the host. Every action goes to the host, which checks it with the rules engine and sends each player their own view of the game (hidden reserved cards and deck order stay hidden). There is no build step and no dependency to install; PeerJS 1.5.5 (MIT) is vendored in `js/vendor/`.

To change cards, edit the `SHAPES` table in `js/cards.js` and run the simulator again to see the effect.
