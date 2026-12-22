# Balance notes

Everything in Void Prospectors is original: the card costs, the charters, the captains, the events and the contracts. To keep the tight, fair feel of the classic engine-building gem games, the set was built on two rules and then tuned with simulation.

**Built-in symmetry.** Each card "shape" (a points value and a cost pattern) is printed once in each of the five crystal colours, rotated round the colour wheel. So every colour has exactly the same cards and is spent exactly as often. The same goes for charters. The test suite checks this.

**Simulation.** `sim/balance.mjs` plays thousands of games between heuristic bots and reports how often each card shape is bought, how much buying it is linked with winning, how often each charter kind is claimed, how each seat and each captain does, and how long games last. Every change below was made because a run showed a problem, then checked again with 6,000 to 9,000 fresh games.

What the tuning changed, in short:

- Tier II and III costs were raised and one Tier I point card was removed, because the first draft let players race to 15 points with about 9 cards and charters almost never came into play.
- Charter requirements were lowered (3+3, 3+2+2, 3+2+2+2) so all three kinds get claimed and they make up about 10% of points.
- Later the four-colour charters (3+2+2+2) became three-colour 3+3+2 charters so every charter fits the same small tile. A 3,000-game run gave 1.13 charter claims per game (was 1.24) and charters still make up 8.4% of points.
- The two Tier II 1-point cards were made cheaper because winners were buying them less than their fair share.
- Captains went through seven rounds. The first versions ranged from 0.5x to 2.2x a fair win rate; all eight now sit between 1.01x and 1.16x.
- Cosmic Events originally changed at the start of each round, which handed the start player first use of every event (54% win rate in 2-player games). Events now last players + 1 turns so the first player to meet each one rotates; seat win rates went back to even.
- Contracts that bots claimed almost automatically (6 Tier II cards was 4 at first) or almost never (Magnate, Specialist) were adjusted, and one contract that rewarded hoarding was dropped.

## Caveats

The bots are decent greedy players, not experts. They reserve less than strong human players and don't plan several turns ahead, so the numbers are a strong sanity check rather than proof. Cards with a high "winEdge" in Tier III are expected: they are bought by whoever already has the strongest engine. If something feels off at the table, change the `SHAPES` table in `js/cards.js` and rerun the simulator.

## The card set

Offsets are steps round the colour wheel, so each shape exists in all five colours.

### Tier I (9 shapes × 5 colours = 45 cards)

| # | Points | Cost | Example (Ferrite card) |
| --- | --- | --- | --- |
| 0 | 0 | 4 crystals: 1+1+1+1 | 1 ice, 1 plasma, 1 verdite, 1 void |
| 1 | 0 | 4 crystals: 2+1+1 | 2 ice, 1 plasma, 1 verdite |
| 2 | 0 | 3 crystals: 2+1 | 2 verdite, 1 void |
| 3 | 0 | 3 crystals: 3 | 3 plasma |
| 4 | 0 | 3 crystals: 1+1+1 | 1 ice, 1 ferrite, 1 void |
| 5 | 0 | 4 crystals: 2+2 | 2 plasma, 2 verdite |
| 6 | 0 | 5 crystals: 2+1+1+1 | 1 ice, 1 plasma, 1 verdite, 2 void |
| 7 | 1 | 4 crystals: 3+1 | 1 ferrite, 3 void |
| 8 | 0 | 4 crystals: 2+2 | 2 ice, 2 verdite |

### Tier II (6 shapes × 5 colours = 30 cards)

| # | Points | Cost | Example (Ferrite card) |
| --- | --- | --- | --- |
| 0 | 1 | 6 crystals: 2+2+2 | 2 ice, 2 plasma, 2 void |
| 1 | 1 | 6 crystals: 2+2+2 | 2 verdite, 2 ferrite, 2 void |
| 2 | 2 | 7 crystals: 4+3 | 4 ice, 3 plasma |
| 3 | 2 | 8 crystals: 4+3+1 | 4 verdite, 1 ferrite, 3 void |
| 4 | 2 | 7 crystals: 5+2 | 2 ice, 5 void |
| 5 | 3 | 7 crystals: 5+2 | 2 verdite, 5 ferrite |

### Tier III (4 shapes × 5 colours = 20 cards)

| # | Points | Cost | Example (Ferrite card) |
| --- | --- | --- | --- |
| 0 | 3 | 13 crystals: 4+3+3+3 | 3 ice, 3 plasma, 3 verdite, 4 void |
| 1 | 4 | 9 crystals: 6+3 | 3 plasma, 6 verdite |
| 2 | 4 | 12 crystals: 5+4+3 | 4 ice, 3 ferrite, 5 void |
| 3 | 5 | 10 crystals: 5+4+1 | 1 verdite, 4 ferrite, 5 void |



## Base game, 9,000 simulated games (fixed simulator bots, target 15)

```
=== 9000 games, modules=none, stuck=0 ===
2 players: avg rounds 24.7, winner avg score 16.4
3 players: avg rounds 24.6, winner avg score 16.4
4 players: avg rounds 23.6, winner avg score 16.4
cards per player 10.3, winner 10.8

Seat win rates (seat 1 = start player):
  2p seat 1: 51.4%
  2p seat 2: 48.6%
  3p seat 1: 33.6%
  3p seat 2: 34.5%
  3p seat 3: 31.9%
  4p seat 1: 25.2%
  4p seat 2: 25.9%
  4p seat 3: 25.6%
  4p seat 4: 23.3%

Card shapes (5 cards each). buy% = bought when seen; winEdge = share of buys by the winner vs fair share:
  shape   pts cost  buy%   winEdge
  T1#0      0    4   80.3%  1.10
  T1#1      0    4   76.4%  1.09
  T1#2      0    3   78.3%  1.14
  T1#3      0    3   71.7%  1.07
  T1#4      0    3   81.6%  1.17
  T1#5      0    4   73.1%  1.01
  T1#6      0    5   74.5%  1.01
  T1#7      1    4   93.4%  1.22
  T1#8      0    4   72.6%  1.03
  T2#0      1    6   86.1%  1.08
  T2#1      1    6   85.0%  1.06
  T2#2      2    7   75.9%  1.13
  T2#3      2    8   72.4%  1.07
  T2#4      2    7   55.5%  1.11
  T2#5      3    7   59.4%  1.23
  T3#0      3   13   46.3%  1.13
  T3#1      4    9   23.3%  1.40
  T3#2      4   12   26.0%  1.38
  T3#3      5   10   38.4%  1.63
Charter kinds: claims per game, winner share
  2-colour: 0.33/game, winner 64.9%
  3-colour: 0.56/game, winner 67.4%
  4-colour: 0.35/game, winner 70.2%

Where points come from: cards 90.7%, charters 9.3%, contracts 0.0%, bonus 0.0%
```

## Every module on, 9,000 simulated games

```
=== 9000 games, modules=all, stuck=0 ===
2 players: avg rounds 21.8, winner avg score 16.8
3 players: avg rounds 21.5, winner avg score 16.7
4 players: avg rounds 20.6, winner avg score 16.6
cards per player 9.3, winner 9.8

Seat win rates (seat 1 = start player):
  2p seat 1: 49.4%
  2p seat 2: 50.6%
  3p seat 1: 35.9%
  3p seat 2: 32.2%
  3p seat 3: 32.0%
  4p seat 1: 26.3%
  4p seat 2: 24.4%
  4p seat 3: 24.3%
  4p seat 4: 25.0%
Charter kinds: claims per game, winner share
  2-colour: 0.32/game, winner 59.6%
  3-colour: 0.59/game, winner 60.7%
  4-colour: 0.35/game, winner 66.0%

Captains: win rate vs fair
  diplomat       games  3416  win 34.1%  edge 1.09
  financier      games  3359  win 34.7%  edge 1.12
  architect      games  3338  win 31.1%  edge 1.01
  salvager       games  3427  win 32.7%  edge 1.06
  smuggler       games  3407  win 31.7%  edge 1.02
  quartermaster  games  3408  win 32.5%  edge 1.04
  miner          games  3291  win 35.7%  edge 1.16
  engineer       games  3354  win 34.1%  edge 1.10

Contracts: claimed when offered, winner share
  specialist   51.7%  winner 54.8%
  fleet        45.0%  winner 52.7%
  spectrum     23.6%  winner 74.1%
  network      34.7%  winner 61.7%
  magnate      53.4%  winner 67.3%
  patronage    26.3%  winner 89.3%
  deepCore     56.3%  winner 73.2%

Where points come from: cards 83.0%, charters 9.7%, contracts 6.7%, bonus 0.6%
```

"edge" is win rate divided by a fair share (1 / number of players); with ties shared, the average sits a little above 1.00.

## Cosmic Events (rebalanced)

`sim/events.mjs` plays 3,000 bot games with the Events module and measures what an average turn is worth under each event (points, plus 0.75 per card built, 0.3 per token and per reserved card) compared with a quiet turn. It also measures how much more the player who gets two turns in an event's window gains than everyone else (the swing).

The first version was far apart: Market Crash (Tier II cards 1 cheaper) made turns 39% stronger and Charter Rush 33%, while Trade Embargo made them 10% weaker and Ion Storm, Stardust Rush, Supply Surge and Meteor Shower did almost nothing (0 to 2%).

After the changes every event lands between -6% and +13% (the quiet events stay at 0%), and the swing stays under 0.1 points per turn for all of them:

| Event | Change | Before | After |
|---|---|---|---|
| Solar Wind | unchanged | +6% | +5% |
| Refinery Boom (was Market Crash) | Tier II discount became 1 Stardust when you build a Tier II card | +39% | +6% |
| Ion Storm | no reserving, but building gives 1 crystal of the card's colour | +1% | +10% |
| Stardust Rush | reserving also gives 1 crystal of the card's colour | +2% | +3% |
| Supply Surge | taking 3 different crystals gives 1 more of the first colour | 0% | +7% |
| Trade Embargo | token limit 1 lower (was 2) | -10% | -6% |
| Megastructure Bounty | Tier III gives +2 points (was +1) | +3% | +7% |
| Lucky Strike | unchanged | +9% | +10% |
| Charter Rush | only two-colour charters join at 1 short | +33% | +11% |
| Meteor Shower | Stardust for taking 3+ different crystals (was for taking 2 of a colour) | +2% | +13% |

Bots rarely reserve, so reserve-based events (Stardust Rush) probably play a little stronger for people than the numbers show.

## Contracts as abilities and the Citadels module

Contracts no longer give points. Every player who meets a contract's goal signs it and keeps its ability. A first version let only the first player sign each contract; with abilities that snowballed and the start player in 3-player games won 39% of games, so now everyone can sign. Goals were lowered so abilities arrive mid-game rather than at the end.

```
=== 6000 games, modules=contracts ===
2 players: avg rounds 22.4    seat 1: 51.8%  seat 2: 48.2%
3 players: avg rounds 22.2    seats: 33.6% / 34.8% / 31.6%
4 players: avg rounds 21.5    seats: 26.1% / 24.7% / 25.5% / 23.7%
Contracts: signers per game, edge (signer win rate vs fair share)
  deepCore 2.28 1.32 | specialist 2.62 1.17 | spectrum 1.96 1.08 | fleet 2.49 1.11
  network 2.73 1.09 | patronage 2.98 1.08 | magnate 2.72 1.15
```

Citadels replace the points target: founding one starts the final round, and founders rank above everyone else. Requirements were tuned so each citadel is founded at a similar rate and games last about as long as the base game (23.6 rounds vs 24.7). Bots don't plan for colour-specific goals, so colour citadels and Warren probably play a little easier for people than the numbers show.

```
=== 6000 games, modules=citadels ===
2 players: avg rounds 23.6    seat 1: 49.0%  seat 2: 50.9%
3 players: avg rounds 23.3    seats: 35.8% / 32.7% / 31.6%
4 players: avg rounds 22.5    seats: 25.1% / 24.1% / 26.4% / 24.5%
Citadels: founders per game it was offered
  colour 0.46 | foundry 0.50 | bastion 0.51 | harbor 0.36 | spire 0.35
  prism 0.34 | warren 0.31 | monolith 0.25 | ended by the 22-point backstop: 0.1%
```

With every module on, seats stay even (2p 50.7/49.3, 3p 34.8/33.0/32.2, 4p 24.7–25.5%). Games are shorter (about 19 rounds) and the Financier captain does a bit better than before (edge 1.28), worth watching.

## Captains, contracts and events rework (December 2026)

This section replaces the older numbers above for these three modules.

**Captains.** Financier: no starting Stardust, limit 12 (was 3 Stardust, limit 11). Diplomat: reserves 2 cards at a time, holds up to 4 (was charters at 1 short). Engineer: also starts with 1 Stardust. Making Tier III 2 cheaper (edge 1.37) or Tier II and III 1 cheaper (edge 1.62) was far too strong. Salvager: 2 Stardust, normal reserve limit of 3 (was 1 Stardust, limit 4). Several players may pick the same captain.

**Contracts.** Specialist, Patronage and Magnate now ask for 3 white, 3 blue and 3 red cards. Patronage gives 1 more card per reserve action. Station Network needs 3 Tier II cards (was 2). Swarm Fleet is unchanged at 3 Tier I cards. Deep Core Survey gives 2 Stardust per Tier III card built instead of a discount of 2.

**Reserving several cards.** Only the first card of a reserve action brings Stardust or the Quartermaster's crystals.

**Conflicts fixed.** Lucky Strike gave the Miner and Full Spectrum nothing, so it now adds 1 to what a player may take. Ion Storm paid the same colour as the Architect and Magnate and could run the bank dry, so it now returns a crystal you paid. The Miner still gains nothing from Full Spectrum: both let you take 4.

**Charter Rush** was removed from the event deck afterwards. The simulator numbers below were measured while it was still in.

**Next event.** The top of the event deck is always shown.

```
=== 6000 games, modules=all, stuck=0 ===
2 players: avg rounds 20.9, winner avg score 14.0
3 players: avg rounds 20.4, winner avg score 13.7
4 players: avg rounds 19.7, winner avg score 13.8
cards per player 9.4, winner 10.1

Seat win rates (seat 1 = start player):
  2p seat 1: 49.4%
  2p seat 2: 50.6%
  3p seat 1: 34.5%
  3p seat 2: 32.1%
  3p seat 3: 33.4%
  4p seat 1: 23.3%
  4p seat 2: 24.5%
  4p seat 3: 26.1%
  4p seat 4: 26.2%

Captains: win rate vs fair
  architect      games  2262  win 33.8%  edge 1.09
  salvager       games  2127  win 36.7%  edge 1.18
  quartermaster  games  2275  win 35.5%  edge 1.14
  miner          games  2311  win 33.4%  edge 1.07
  financier      games  2237  win 24.7%  edge 0.80
  smuggler       games  2297  win 38.4%  edge 1.23
  engineer       games  2272  win 36.1%  edge 1.16
  diplomat       games  2219  win 28.0%  edge 0.91

Contracts: signers per game it was offered, share of signers who won
  (edge = signer win rate vs fair share; round = average round it was signed)
  spectrum     1.85/game  winner 33.9%  edge 1.09  round 16.5
  deepCore     2.23/game  winner 39.0%  edge 1.23  round 17.6
  specialist   0.79/game  winner 44.2%  edge 1.38  round 17.5
  fleet        2.51/game  winner 34.1%  edge 1.10  round 10.9
  magnate      0.77/game  winner 45.9%  edge 1.45  round 17.3
  patronage    0.79/game  winner 42.5%  edge 1.34  round 17.5
  network      2.07/game  winner 37.6%  edge 1.20  round 16.1
```

The colour contracts are signed by about 1 player in 4, because bots don't aim for them. Bots also use the Diplomat's double reserve and the Financier's larger hand poorly, so both are probably stronger for people than shown.

```
3000 games, avg rounds 23.3, average turn value 0.97, quiet turn 0.94
event           turns   value/turn  power vs quiet   per-turn swing for the player with the extra turn
  calm           17275     0.93       -1%            0.02
  calm2          17288     0.94        1%            0.02
  solarWind      17281     0.99        5%            0.02
  marketCrash    17642     1.00        7%            0.05
  ionStorm       17559     1.07       14%            0.03
  goldRush       17351     0.95        1%            0.03
  supplySurge    17317     0.93       -1%            0.03
  embargo        17272     0.89       -5%            0.03
  bounty         17207     0.93       -1%            0.03
  luckyStrike    17554     1.02        9%            0.03
  charterRush    17181     1.06       12%            0.00
  meteor         17365     0.94       -0%            0.03
```

**Financier follow-up.** The Financier may now add 1 crystal of another colour when taking a pair. Its edge rose from 0.80 to 0.94 over 6,000 games with every module on. Captains are now picked from the first player to the last, and seat win rates stayed even (2p 50.0/50.0, 3p 33.6/33.6/32.8, 4p 23.9 to 26.4%).
