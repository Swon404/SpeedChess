import { describeGameOutcome, useGame } from "../GameContext";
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
  const outcome = describeGameOutcome(mode, result, players);
  const statusText = outcome
    ? [outcome.title, outcome.reason].filter(Boolean).join(" - ")
    : paused ? "Paused" : checkNow ? `Check - ${currentPlayer} to move` : `${currentPlayer} to move`;

  const ongoing = result.kind === "ongoing";

  return (
    <div className="controls">
      <div className={`status${outcome ? ` result-${outcome.tone}` : ""}`}>{statusText}</div>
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
