import { useGame } from "../GameContext";
import { inCheck } from "../engine/rules";

export function Controls() {
  const {
    undo,
    newGame,
    mode,
    result,
    state,
    requestHint,
    hint,
    clearHint,
    paused,
    togglePause,
    replayLastMove,
    players,
    activeCustomGame
  } = useGame();
  const speedrun = mode.kind === "speedrun";
  const checkNow = result.kind === "ongoing" && state.variant !== "antichess" && inCheck(state, state.turn);
  const currentPlayer =
    state.turn === "w" ? players.w
      : state.turn === "b" ? players.b
        : state.turn === "r" ? players.r ?? "Red"
          : players.u ?? "Blue";
  const statusText =
    result.kind === "ongoing"
      ? paused
        ? "⏸ Paused"
        : checkNow
          ? `Check — ${currentPlayer} to move`
          : `${currentPlayer} to move`
      : mode.kind === "santa" && result.kind === "checkmate"
      ? `${result.winner === "w" ? players.w : "Santa"} was checkmated and wins Santa Chess!`
      : result.kind === "checkmate"
      ? `Checkmate — ${
          result.winner === "w" ? players.w
            : result.winner === "b" ? players.b
              : result.winner === "r" ? players.r ?? "Red"
                : players.u ?? "Blue"
        } wins`
      : result.kind === "antichess"
      ? `${result.winner === "w" ? "White" : "Black"} wins Antichess`
      : result.kind === "timeout"
      ? `Time out in check — ${result.winner === "w" ? "White" : "Black"} wins`
      : result.kind === "speedrun-complete"
      ? "Challenge complete!"
      : result.kind === "speedrun-failed"
      ? mode.kind === "speedrun" && mode.category.kind === "pawn-army"
        ? "DNF — no pawns remain"
        : "Challenge ended"
      : result.kind === "stalemate"
      ? "Stalemate"
      : result.kind === "fifty-move"
      ? "Draw (50-move rule)"
      : result.kind === "threefold"
      ? "Draw (threefold repetition)"
      : "Draw (insufficient material)";

  const ongoing = result.kind === "ongoing";

  return (
    <div className="controls">
      <div className="status">{statusText}</div>
      <div className="buttons">
        <button
          onClick={togglePause}
          disabled={!ongoing || speedrun}
          title={speedrun ? "Speedruns cannot be paused" : paused ? "Resume the game" : "Pause the clock"}
        >
          {paused ? "▶ Resume" : "⏸ Pause"}
        </button>
        <button
          onClick={() => (hint ? clearHint() : requestHint())}
          disabled={!ongoing || paused || speedrun}
          title="Show a suggested move"
        >
          {hint ? "Hide hint" : "💡 Hint"}
        </button>
        <button
          onClick={replayLastMove}
          disabled={state.history.length === 0}
          title="Replay the latest move animation"
        >
          ↺ Replay
        </button>
        <button onClick={() => undo()} disabled={state.history.length === 0 || speedrun}>Undo</button>
        {!speedrun && <button onClick={() => newGame(mode, players, activeCustomGame ? { customGame: activeCustomGame } : undefined)}>New Game</button>}
      </div>
    </div>
  );
}
