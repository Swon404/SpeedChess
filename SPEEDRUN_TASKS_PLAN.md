# SpeedChess Speedrun & Tasks Update — Checklist

## Confirmed scope

- [x] Three challenge types
- [x] Checkmate Speedrun
- [x] Pawn Promotion Speedruns
- [x] Knight Tour Task
- [x] Instant movement
- [x] Local leaderboards
- [x] Replay support
- [x] TAS features deferred
- [x] Timer starts on the first valid move
- [x] Leaderboard results are separated by category

## Phase 1 — Core foundations

- [x] Add speedrun and task game-mode models.
- [x] Add elapsed-time stopwatch support.
- [x] Separate speedrun time from the normal per-move timer.
- [x] Add challenge start and end hooks.
- [x] Support instant input without animation cooldowns.
- [x] Add deterministic bot random seeds.
- [x] Preserve all existing normal chess modes.

## Phase 2 — Checkmate Speedrun

- [x] Start from the normal chess position.
- [x] Let the player choose bot difficulty.
- [x] Start the stopwatch on the first valid player move.
- [x] Continue timing during bot thinking.
- [x] Stop immediately upon checkmate.
- [x] Reject unfinished or abandoned runs.
- [x] Record time, moves, difficulty, date, and result.
- [x] Separate leaderboards by bot difficulty.
- [x] Record the bot seed for replay accuracy.

## Phase 3 — Pawn Promotion Speedruns

- [x] Add Solo Pawn mode.
- [x] Add Pawn Army mode with all eight pawns.
- [x] Add knight defender selection.
- [x] Add bishop defender selection.
- [x] Add rook defender selection.
- [x] Add queen defender selection.
- [x] Limit defender quantity to 1–3.
- [x] Exclude kings and pawns from defender selection.
- [x] Give the opponent a king plus the selected defenders.
- [x] Define fair starting positions.
- [x] End when any player pawn reaches the promotion rank.
- [x] Stop the stopwatch immediately at promotion.
- [x] Create 12 defended category combinations.
- [x] Let Pawn Army runs select bot difficulty 1–20.
- [x] Separate Solo Pawn and each defended category on the leaderboard.

## Phase 4 — Knight Tour Task

- [x] Create Knight, Rook, and Queen tour board states.
- [x] Count the starting square as visited.
- [x] Let the player revisit squares.
- [x] Track every visited square.
- [x] Highlight visited and unvisited squares.
- [x] Display progress, such as `43 / 64`.
- [x] Start timing on the first valid move.
- [x] Complete after all 64 squares have been visited.
- [x] Save completion time and replay.

## Phase 5 — Run history and leaderboards

- [x] Define a persistent run record.
- [x] Store best times and recent completed runs.
- [x] Store player name and profile.
- [x] Store mode and category.
- [x] Store completion time and move count.
- [x] Store bot difficulty and seed.
- [x] Store defender type and quantity.
- [x] Store completion date.
- [x] Store the starting position.
- [x] Store every move and its timestamp.
- [x] Keep leaderboards local to this device and browser.
- [x] Validate or discard malformed saved runs.

## Phase 6 — Replay system

- [x] Build a replay screen.
- [x] Load the recorded starting position.
- [x] Replay recorded moves in order.
- [x] Preserve original move timing.
- [x] Reproduce seeded bot moves.
- [x] Add Play and Pause.
- [x] Add Restart.
- [x] Add previous and next move.
- [x] Add replay-speed controls.
- [x] Launch replay from leaderboard entries.
- [x] End replay on the saved final position.

## Phase 7 — Screens and navigation

- [x] Add **Speedruns** to Home.
- [x] Keep Piece Tours inside the Speedruns section.
- [x] Create the Speedrun category screen.
- [x] Create Checkmate Speedrun setup.
- [x] Create Pawn Promotion setup.
- [x] Create Knight Tour screen.
- [x] Add category-specific leaderboard views.
- [x] Add a recent-run list through the category leaderboard.
- [x] Add replay buttons.
- [ ] Extend player stats for completed runs.

## Phase 8 — Fair-play and timing rules

- [ ] Continue the stopwatch during bot thinking.
- [ ] Prevent Pause from providing a leaderboard advantage.
- [ ] Exclude aborted runs from leaderboards.
- [ ] Keep board animation non-blocking.
- [ ] Reject impossible or illegal challenge setups.
- [ ] Show category details on every leaderboard row.

## Phase 9 — Testing

- [ ] Test stopwatch start and stop.
- [ ] Test challenge completion conditions.
- [ ] Test Checkmate Speedrun results.
- [ ] Test every defender type.
- [ ] Test defender quantities 1–3.
- [ ] Test Solo Pawn promotion.
- [ ] Test Knight Tour completion.
- [ ] Test instant repeated movement.
- [ ] Test deterministic bot replay.
- [ ] Test leaderboard ordering.
- [ ] Test storage migration.
- [ ] Test malformed run recovery.
- [ ] Run the full test suite.
- [ ] Run the production build.

## Phase 10 — Explicitly deferred

- [ ] TAS frame advance.
- [ ] TAS move queues.
- [ ] TAS state stepping.
- [ ] TAS save-state manipulation.
- [ ] TAS-assisted move selection.
- [ ] Global or online leaderboard.

## Terminology

**TAS** means **Tool-Assisted Speedrun**. Its frame-advance and technique-assistance tools are intentionally deferred to a later update.
