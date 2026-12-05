# Lunch Ludo

A simple multiplayer Ludo game built with Next.js. Up to 4 people play together, each on their own phone.

- Passcode screen first: **GAMES@LUNCH**. Set `GAME_PASSCODE` in the environment to change it.
- Everyone enters a name and sits at one shared table (no room codes). The first person in is the host.
- The host starts the game. The board syncs to everyone's phone about once a second.
- Anyone arriving mid-game can ask to join. The host can let them in straight away (they get a free colour), otherwise they're added when the next round starts.
- If the host goes quiet, someone else can start or end the game, so the table never gets stuck.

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

## Where games are saved

Rooms are saved in **Redis** when `REDIS_URL` is set (Vercel adds this when you connect a Redis database to the project).
Without `REDIS_URL` the game keeps rooms in memory, which is fine for local testing, but they disappear on restart.

For local dev with the real database, pull the env vars from Vercel:

```bash
vercel env pull .env.local
```

## Hosting it online

Works on Vercel once a Redis database is connected (see above). Any always-on Node host works too.
Rooms delete themselves after 6 hours of no activity.

## Rules used

- Roll a 6 to bring a pin out of base.
- Landing on another player's pin sends it back to base (star and start squares are safe).
- Rolling a 6, capturing, or getting a pin home gives you another roll. Three 6s in a row loses your turn.
- You need the exact roll to reach the centre. Finishing order is ranked.
- The host can skip a stuck player's turn. Anyone can skip someone who's been offline for 20+ seconds.
