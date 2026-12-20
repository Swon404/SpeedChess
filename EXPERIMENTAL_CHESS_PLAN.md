# Experimental Chess Update — Working Plan

## Confirmed direction

This is a new family of optional game modes. They must not change ordinary
SpeedChess behavior.

Build the first release in this order:

1. Custom-shaped boards
2. Antichess

Prepare the remaining modes as separate, independently testable phases:

3. Double King
4. Medusa
5. Lava
6. Water
7. Disappearing Squares
8. Four-player chess

TAS features remain outside this plan.

## 1. Custom-shaped boards

### Gameplay

- Start with an existing rectangular grid between 4x4 and 20x20.
- The board designer lets the player toggle individual squares active or
  inactive.
- Inactive squares are part of the editor grid but are outside the game board.
- Pieces and targets cannot be placed on inactive squares.
- Pieces cannot land on inactive squares.
- Sliding movement stops at an inactive square.
- Knights cannot land on inactive squares.
- Saved layouts preserve the complete active/inactive mask and piece placement.

### Designer experience

- Add a **Shape draw** tool to the board designer.
- Touch or click a square to add or remove it.
- Add a drag/paint option for phones.
- Add a preview that hides inactive squares clearly.
- Add reset, undo, and symmetry helpers.
- Allow named presets later, but drawing the mask is the required first
  feature.

### Engine work

- Introduce an explicit playable-square mask.
- Separate “empty square” from “not part of board.”
- Update bounds checks, legal moves, king search, attacks, material counts,
  notation, position hashes, saved games, and rendering.
- Reject malformed saved boards containing pieces on inactive squares.
- Add shaped-board tests for straight, diagonal, knight, king, promotion, and
  check behavior.

## 2. Antichess

### Authoritative rules

Use standard Antichess/Giveaway Chess rules:

- Captures are compulsory when one or more captures are available.
- The player may choose which compulsory capture to make.
- The king is an ordinary piece.
- There is no check, checkmate, or king safety restriction.
- Castling is disabled.
- A king can be captured.
- Pawns may promote to any supported piece, including a king if that rule is
  exposed by the promotion UI.
- The first player to lose all pieces wins.
- A player with no legal move wins.
- Normal draw/repetition/50-move behavior must be reviewed before enabling it.

Blaize’s wording that the “checkmated player wins” is interpreted as the usual
Antichess idea of trying to lose. Standard Antichess has no checkmate, so a
standard king-checkmate condition must not be added.

### Bot

- The bot must use the same compulsory-capture legality as a player.
- Bot evaluation must prefer losing material and reaching stalemate with no
  legal move.
- Normal chess evaluation and king-safety code must be bypassed in this mode.
- Add deterministic bot seeds for replays and speedrun-style testing.

### UI

- Add an Antichess choice to New Game.
- Explain compulsory capture beside the board.
- Clearly show the special win conditions.
- Disable checks, check indicators, castling controls, and normal checkmate
  wording.

## 3. Double King

### Confirmed rules

- Each side begins with two kings.
- The normal starting king is red.
- The extra king is blue.
- A side loses only after both kings are defeated.
- Castling is disabled.
- Use an 8×10 board with one extra king-only row behind each standard army.
- The blue king stands behind the original red king on the extra row.
- Pawns promote on the new outermost edge.
- When a king is checkmated, it is removed while the other king continues.
- Both remaining kings must be safe on every legal move.

### Implemented behavior

- A checkmated king is removed immediately.
- If the other king is still on the board, the checked player continues from
  that turn with the remaining king.
- If both kings are defeated, the opponent wins.
- A move that leaves either remaining king in check is illegal.

Status: implemented and tested.

### Engine

- Add support for multiple kings per side.
- A move is illegal only if it leaves every remaining king in illegal
  danger, according to the chosen defeat rule.
- Add red and blue king identities without changing movement.
- Remove defeated king state while preserving the rest of the position.
- Continue the game until the second king is defeated.

## 4. Medusa

### Confirmed rules

- Medusa replaces both normal knights.
- The capturing Medusa returns to its original square after a capture.
- The captured piece’s square becomes stone.
- Stone squares cannot be occupied.
- Sliding movement cannot cross stone.
- Normal movement of the Medusa still uses knight movement.

Status: implemented as reusable. A capture returns Medusa, stones the victim
square, and leaves the piece reusable.

## 5. Lava

Lava is a separate mode from Medusa.

### Confirmed rules

- Each capture leaves lava on the captured square.
- The capturing piece returns to its starting square.
- Landing on lava destroys the piece.
- Sliding pieces may pass over lava without landing on it.
- Knights may jump over lava.
- If the attacker’s return square is already lava, the attacker is destroyed.

### Engine

- Track lava coordinates in the game state.
- Remove expired/destroyed pieces consistently.
- Make move validation treat lava as land-blocked but path-transparent.
- Ensure bot evaluation accounts for lava and self-sacrificing captures.

Status: implemented and tested.

## 6. Water

### Confirmed rules

- The destination square of every move becomes water beneath that piece.
- A piece may remain on water for three turns.
- If the piece moves before the third-turn deadline, the water dries.
- If the piece is captured, the water dries.
- If the piece stays until expiry, the piece is removed and the water dries.
- Non-moves do not reset the counter.

### UX

- Draw a water marker and a visible 3/2/1 turn counter on affected squares.
- Water behavior must be deterministic and saved in active games/replays.

Status: implemented and tested.

## 7. Disappearing Squares

### Confirmed rules

- A random square disappears after the configured turn trigger.
- Nothing may land on a disappeared square.
- Sliding pieces cannot cross it.
- Knights may jump over it.
- Kings also cannot enter it.

### Fairness decisions

- Prefer selecting an empty square so the disappearance itself does not kill
  a piece.
- Save the random seed and removed-square order for replay.
- Show removed squares as visibly missing, not merely dark-highlighted.
- Stop a move/category if no legal movement remains.

Status: implemented and tested with deterministic empty-square removal.

## 8. Four-player chess

### First supported setup

- Use a Chess.com-style four-player cross board.
- Four armies: white, red, black, and blue.
- Turn order and eliminated-player handling follow the standard setup chosen
  for this mode.
- Support local pass-and-play before adding bots to every seat.

### Implemented first version

- Local free-for-all play
- Clockwise turn order: White, Blue, Black, Red
- 14×14 cross board
- Four directional pawn armies
- A player with no legal move is eliminated
- Eliminated armies lock in place and stop attacking
- The last active player wins
- Four-player bots are deferred

## Shared technical foundations

- Extend `GameState` with explicit board masks and special-square state.
- Introduce mode-specific rule adapters instead of growing one universal
  `gameResult` function.
- Preserve unknown/special state in storage migrations.
- Keep normal board, custom board, portals, puzzles, speedruns, and normal bot
  behavior unchanged.
- Define board rendering around active squares, special overlays, and
  arbitrary color counts.
- Make every variant replayable.
- Add deterministic random generators for disappearing squares and future
  four-player bots.
- Add save-format versioning before releasing the new variants.

## Testing checklist

### Custom boards

- [x] Draw and erase arbitrary square masks.
- [x] Place pieces only on active squares.
- [x] Validate slide and knight movement at holes.
- [x] Save and reload shaped boards.
- [x] Test movement and save validation on unusual shapes.

### Antichess

- [x] Enforce compulsory captures.
- [x] Allow the player to choose among multiple captures.
- [x] Remove check and castling.
- [x] Treat king as capturable.
- [x] Win after losing all pieces.
- [x] Win with no legal move.
- [x] Test bot-side legality and movement decisions.

### Other variants

- [x] Test two-king opening layout, check tracking, and defeat.
- [x] Test Medusa return and stone blocking.
- [x] Test Lava capture return and destruction.
- [x] Test Water three-turn expiry.
- [x] Test disappeared-square crossings.
- [x] Test four-player board layout and turn rotation.
- [x] Implement local elimination and last-player victory.

## Deferred

- TAS tools
- Online multiplayer
- Global variant leaderboards
- Arbitrary player counts beyond four
- Four-player bots

## Antichess rule references

- Chess.com Help Center: “What is Giveaway chess?”
  `https://support.chess.com/en/articles/8659140-what-is-giveaway-chess`
- Antichess.org: “Learn Antichess”
  `https://antichess.org/learn/`

These sources confirm compulsory captures, no check/checkmate, capturable
kings, no castling, and victory by losing all pieces or having no legal move.
