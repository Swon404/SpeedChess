import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { summarizeMoveGrades } from "../engine/performance";
import { describeGameOutcome, useGame } from "../GameContext";
import { speedrunCategoryLabel } from "../engine/speedrun";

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

  const outcome = describeGameOutcome(mode, result, players);
  if (!outcome) return null;
  const showRatings = mode.kind !== "speedrun" && mode.kind !== "santa" && mode.kind !== "extreme";
  const performanceCards = showRatings
    ? [gamePerformance.w, gamePerformance.b].filter((entry) => !!entry)
    : [];
  const overallGrades = showRatings ? ratedMoves.map((move) => move.grade) : [];
  const overallSummary = overallGrades.length > 0 ? summarizeMoveGrades(overallGrades) : null;
  const speedrunTime = `${(speedrunElapsedMs / 1000).toFixed(2)}s`;

  return (
    <>
      {dismissed ? (
        <button className={`review-reopen result-${outcome.tone}`} onClick={() => setDismissed(false)}>
          {outcome.emoji} {outcome.title} - Show result
        </button>
      ) : (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="game-over-title" aria-describedby="game-over-detail">
          <div className={`modal game-over result-${outcome.tone}`}>
            <button
              className="modal-close"
              aria-label="Close and review board"
              onClick={() => setDismissed(true)}
            >✕</button>
            <div className="game-over-emoji" aria-hidden="true">{outcome.emoji}</div>
            <h2 id="game-over-title">{outcome.title}</h2>
            {outcome.reason && <div className="game-over-reason">{outcome.reason}</div>}
            <p id="game-over-detail">{outcome.detail}</p>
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
                  {mode.kind !== "four-player" && mode.kind !== "santa" && <button onClick={() => newGame(
                    mode,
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
