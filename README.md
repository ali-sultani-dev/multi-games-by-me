# Lunch Ludo

A simple multiplayer Ludo game built with Next.js. Up to 4 people play together, each on their own phone.

- Passcode screen first: **GAMES@LUNCH**. Set `GAME_PASSCODE` in the environment to change it.
- Everyone enters a name. One person creates a room, and the others join with the 4-letter code or the invite link.
- The host starts the game. The board syncs to everyone's phone about once a second.

## Run it

```bash
npm install
npm run dev        # for testing
# or, for real use:
npm run build
npm start
```

Open http://localhost:3000 on your computer. Phones on the **same Wi-Fi** can open `http://<your-computer's-IP>:3000`.
On a Mac, you can find the IP in System Settings → Wi-Fi → Details.

## Hosting it online

Game rooms live in the server's memory, so the game needs **one always-on Node server**:
Railway, Render, Fly.io, a VPS, or a spare Mac all work (`npm run build && npm start`).
Serverless hosting like Vercel won't work, because each request can land on a different instance and rooms will disappear.
Rooms are cleared when the server restarts and after 6 hours of no activity.

## Rules used

- Roll a 6 to bring a pin out of base.
- Landing on another player's pin sends it back to base (star and start squares are safe).
- Rolling a 6, capturing, or getting a pin home gives you another roll. Three 6s in a row loses your turn.
- You need the exact roll to reach the centre. Finishing order is ranked.
- The host can skip a stuck player's turn. Anyone can skip someone who's been offline for 20+ seconds.
