# LINEUP: The Payasam Thief

**Play:** https://adrianaantony75-oss.github.io/lineup-game/

A live multiplayer eyewitness game for 2–8 players on any device. Someone stole the Onam payasam! Each round one player, the **Witness**, sees the thief's face for 6 seconds. Everyone else must pick that face out of a lineup of 6 look-alikes using only the Witness's clues.

## Rules
1. **Glimpse:** only the Witness sees the thief, for 6 seconds.
2. **Describe:** the Witness sends up to 3 clues of 3 words max. No numbers or position words. Each player's lineup is shuffled differently.
3. **Identify:** detectives lock in one pick. After clue 1 = 3 pts, clue 2 = 2 pts, clue 3 = 1 pt. The Witness earns 1 pt per correct detective.
4. Everyone takes a turn as Witness; highest score wins.

## How it works
- Peer-to-peer multiplayer with [Trystero](https://github.com/dmotz/trystero) (WebRTC; matchmaking over public Nostr relays). No server; the room creator's browser is the referee.
- Faces are procedurally generated SVG portraits of people who don't exist, so every lineup is new.
- Single static `index.html`, hosted on GitHub Pages.
- Test several players in one browser with `?net=local`; show the network log with `?debug=1`.

## Build
`npm install && npm run build` (bundles `src/` into `index.html`).

Made by Adrian A. Antony.
