import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { summarizeMoveGrades } from "../engine/performance";
import { useGame } from "../GameContext";
import { speedrunCategoryLabel } from "../engine/speedrun";
import type { Color } from "../engine/board";

export function GameOverModal() {
  const {
    result, mode, players, newGame, state, gamePerformance, activeCustomGame,
    ratedMoves, speedrunElapsedMs, speedrunRank, queenChaseHits, newSpeedrun
  } = useGame();
  const nav = useNavigate();
  const [dismissed, setDismissed] = useState(false);

  // Re-show modal whenever a new game starts or the outcome changes.
  useEffect(() => {
    setDismissed(false);
  }, [result.kind, state.history.length === 0]);

  if (result.kind === "ongoing") return null;

  const playerName = (color: Color): string =>
    color === "w" ? players.w
      : color === "b" ? players.b
        : color === "r" ? players.r ?? "Red"
          : players.u ?? "Blue";

  let title = "";
  let subtitle = "";
  let emoji = "";

  if (result.kind === "speedrun-complete") {
    title = "Speedrun complete!";
    subtitle = "Your completed run has been added to the leaderboard.";
    emoji = "🏁";
  } else if (result.kind === "speedrun-failed") {
    title = mode.kind === "speedrun" && mode.category.kind === "pawn-army"
      ? "DNF"
      : "Run ended";
    subtitle = mode.kind === "speedrun" && mode.category.kind === "pawn-army"
      ? "The defender captured your last pawn. This attempt was not added to the leaderboard."
      : "This attempt was not added to the leaderboard.";
    emoji = "↺";
  } else if (result.kind === "checkmate" || result.kind === "timeout") {
    const winnerName = playerName(result.winner);
    const loserName = result.winner === "w" ? players.b : players.w;
    title = result.kind === "checkmate" ? "Checkmate!" : "Time's up!";
    subtitle = result.kind === "checkmate"
      ? `${winnerName} wins against ${loserName}.`
      : `${loserName} ran out of time while in check. ${winnerName} wins.`;
    emoji = "🏆";
  } else if (result.kind === "antichess") {
    const winnerName = playerName(result.winner);
    title = "Antichess complete!";
    subtitle = `${winnerName} wins by giving away every piece or becoming unable to move.`;
    emoji = "🏁";
  } else if (result.kind === "stalemate") {
    title = "Stalemate";
    subtitle = "No legal moves — it's a draw.";
    emoji = "🤝";
  } else if (result.kind === "fifty-move") {
    title = "Draw";
    subtitle = "50 moves without a capture or pawn move.";
    emoji = "🤝";
  } else if (result.kind === "threefold") {
    title = "Draw";
    subtitle = "Same position reached three times.";
    emoji = "🤝";
  } else if (result.kind === "insufficient") {
    title = "Draw";
    subtitle = "Not enough pieces left to checkmate.";
    emoji = "🤝";
  }

  const isSpeedrun = mode.kind === "speedrun";
  const performanceCards = isSpeedrun
    ? []
    : [gamePerformance.w, gamePerformance.b].filter((entry) => !!entry);
  const overallGrades = isSpeedrun ? [] : ratedMoves.map((move) => move.grade);
  const overallSummary = overallGrades.length > 0 ? summarizeMoveGrades(overallGrades) : null;
  const speedrunTime = `${(speedrunElapsedMs / 1000).toFixed(2)}s`;

  return (
    <>
      {dismissed ? (
        <button className="review-reopen" onClick={() => setDismissed(false)}>
          {emoji} Show result
        </button>
      ) : (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="modal game-over">
            <button
              className="modal-close"
              aria-label="Close and review board"
              onClick={() => setDismissed(true)}
            >✕</button>
            <div className="game-over-emoji">{emoji}</div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
            {result.kind === "speedrun-complete" && mode.kind === "speedrun" ? (
              <div className="game-performance-card game-performance-card-overall">
                <div className="game-performance-head">
                  <strong>Speedrun result</strong>
                  <span className="speedrun-finish-time">{speedrunTime}</span>
                </div>
                <div className="game-performance-title">
                  {speedrunRank === 1 ? "Personal best!" : speedrunRank ? `Rank #${speedrunRank}` : "Run saved"}
                  {mode.category.kind === "queen-chase" ? " · Longest time wins" : ""}
                </div>
                <div className="game-performance-summary">
                  {speedrunCategoryLabel(mode.category)}
                </div>
                <div className="game-performance-meta">
                  <span>
                    {mode.category.kind === "queen-chase"
                      ? `${queenChaseHits} targets`
                      : `${state.history.length} moves`}
                  </span>
                  <span>{speedrunTime} elapsed</span>
                </div>
              </div>
            ) : overallSummary && (
              <div className="game-performance-card game-performance-card-overall">
                <div className="game-performance-head">
                  <strong>Game rating</strong>
                  <span className="game-performance-stars" aria-label={`${overallSummary.stars} stars`}>
                    {"★".repeat(overallSummary.stars)}{"☆".repeat(5 - overallSummary.stars)}
                  </span>
                </div>
                <div className="game-performance-title">{overallSummary.title} · {overallSummary.score}/100</div>
                <div className="game-performance-summary">{overallSummary.summary}</div>
                <div className="game-performance-meta">
                  <span>{ratedMoves.length} rated moves</span>
                  <span>{overallSummary.averageGrade.toFixed(1)} average stars</span>
                </div>
              </div>
            )}
            {performanceCards.length > 0 && (
              <div className="game-performance-list">
                {performanceCards.map((entry) => (
                  <div key={entry.color} className="game-performance-card">
                    <div className="game-performance-head">
                      <strong>{entry.playerName}</strong>
                      <span className="game-performance-stars" aria-label={`${entry.stars} stars`}>
                        {"★".repeat(entry.stars)}{"☆".repeat(5 - entry.stars)}
                      </span>
                    </div>
                    <div className="game-performance-title">{entry.title} · {entry.score}/100</div>
                    <div className="game-performance-summary">{entry.summary}</div>
                    <div className="game-performance-meta">
                      <span>+{entry.addedStars} stars</span>
                      <span>{entry.totalStars === null ? "Untracked total" : `${entry.totalStars} total stars`}</span>
                      <span>{entry.mode === "bot" ? "Vs bot" : "Local play"}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="game-over-actions">
              {mode.kind === "speedrun" ? (
                <>
                  <button
                    className="primary"
                    onClick={() => {
                      newSpeedrun(mode.category, players.w);
                      setDismissed(true);
                    }}
                  >
                    Play again
                  </button>
                  <button onClick={() => nav("/speedruns")}>
                    Speedrun leaderboard
                  </button>
                </>
              ) : (
                <>
                  <button className="primary" onClick={() => newGame(
                    mode,
                    players,
                    activeCustomGame ? { customGame: activeCustomGame } : undefined
                  )}>
                    Rematch
                  </button>
                  {mode.kind !== "four-player" && <button onClick={() => newGame(
                    mode.kind === "bot"
                      ? { kind: "bot", level: mode.level }
                      : mode.kind === "antichess"
                        ? { kind: "antichess", level: mode.level }
                        : mode.kind === "double-king"
                          ? { kind: "double-king", level: mode.level }
                          : mode.kind === "medusa"
                            ? { kind: "medusa", level: mode.level }
                            : mode.kind === "lava"
                              ? { kind: "lava", level: mode.level }
                              : mode.kind === "water"
                                ? { kind: "water", level: mode.level }
                                : mode.kind === "disappearing"
                                  ? { kind: "disappearing", level: mode.level }
                      : { kind: "two-player" },
                    { w: players.b, b: players.w },
                    activeCustomGame ? { customGame: activeCustomGame } : undefined
                  )}>
                    Swap sides
                  </button>}
                </>
              )}
              <button onClick={() => setDismissed(true)}>
                Review board
              </button>
              <button onClick={() => nav("/")}>
                Exit
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
