# SpeedChess

Kid-friendly chess PWA built with React 19 + TypeScript + Vite + vite-plugin-pwa — mirrors the ElementalQuiz stack.

## Features (v0.1)
- Two-player pass-and-play with auto-flip
- Play the bot with 20 difficulty levels in standard chess (built-in minimax for 1-4, external Stockfish API for 5-20 with fallback)
- Portal Chess bot remains local and supports levels 1-10
- Per-move timer with configurable seconds (10/30/60/120/off). Timeout forfeits **that move only** — game continues.
- Tap a piece to see where it can go — legal squares highlighted, captures ringed in red
- Full undo / takeback stack
- Named player profiles, leaderboard, per-player stats, rating, badges
- Learn mode: piece tutorials with text-to-speech (more lessons coming)
- Saves active game automatically, resumes on reopen
- Return to the current game from Home or Settings
- Remembers New Game setup choices on this device, including saved custom-game selections
- Installable on iPhone ("Add to Home Screen") and any desktop browser

## Develop

```powershell
npm install --legacy-peer-deps
npm run dev
npm run build
npm run preview
npm test
```

## Deploy

Pushed to `main` → GitHub Pages via `.github/workflows/deploy.yml`. Update `base` in `vite.config.ts` if the repo name changes.

## Roadmap
- Mate-in-1/2 puzzles + daily puzzle
- Mascot coach with contextual commentary
- Board themes & kid-friendly piece sets
- PGN export / share
- Custom-piece framework (planned)
- Custom-shaped board masks in the board designer
- Antichess / Giveaway mode with compulsory captures and capturable kings
- Double King mode on a normal board, with a second king in place of each king's pawn
- Four-player free-for-all on a 14×14 cross board, with any mix of human and bot players, including all bots
- Local pass-and-play or bot opponents for the experimental two-player variants
