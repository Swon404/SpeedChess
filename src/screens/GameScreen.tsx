import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Board } from "../components/Board";
import { Clock } from "../components/Clock";
import { Controls } from "../components/Controls";
import { GameOverModal } from "../components/GameOverModal";
import { MoveList } from "../components/MoveList";
import { useGame } from "../GameContext";
import { pieceTourVisitedSquares } from "../engine/speedrun";
import { squareName } from "../engine/board";

function slideDurationMs(speed: "normal" | "slow" | "very-slow", isMobile: boolean): number {
  if (isMobile) {
    if (speed === "very-slow") return 850;
    if (speed === "slow") return 550;
    return 350;
  }

  if (speed === "very-slow") return 650;
  if (speed === "slow") return 400;
  return 250;
}

function formatElapsed(milliseconds: number): string {
  const centiseconds = Math.floor(milliseconds / 10) % 100;
  const seconds = Math.floor(milliseconds / 1000) % 60;
  const minutes = Math.floor(milliseconds / 60000);
  return `${minutes}:${seconds.toString().padStart(2, "0")}.${centiseconds.toString().padStart(2, "0")}`;
}

function formatCountdown(seconds: number): string {
  const wholeSeconds = Math.max(0, Math.ceil(seconds));
  if (wholeSeconds < 60) return `${wholeSeconds}`;
  const minutes = Math.floor(wholeSeconds / 60);
  const remainder = wholeSeconds % 60;
  return `${minutes}:${remainder.toString().padStart(2, "0")}`;
}

export function GameScreen() {
  const {
    mode, state, store, activeCustomGame, paused, togglePause,
    moveFeedback, timeLeft, result, speedrunElapsedMs, speedrunStarted,
    queenChaseHits, queenChaseRemainingMs, queenChaseTarget
  } = useGame();
  const shouldAutoFlip = mode.kind === "two-player" && store.settings.autoFlip;
  const targetFlipped = shouldAutoFlip && state.turn === "b";
  const [flipped, setFlipped] = useState(targetFlipped);
  const prevHistLenRef = useRef(state.history.length);
  const hasCustomPieces = Boolean(
    state.customPiece || (state.customPieces && Object.keys(state.customPieces).length > 0)
  );
  const coachLabel =
    mode.kind === "speedrun"
      ? "Speedrun"
      : mode.kind === "antichess"
        ? "Antichess coach"
        : mode.kind === "double-king"
          ? "Double King coach"
          : mode.kind === "medusa"
            ? "Medusa coach"
            : mode.kind === "lava"
              ? "Lava coach"
              : mode.kind === "water"
                ? "Water coach"
                : mode.kind === "disappearing"
                  ? "Disappearing coach"
      : mode.kind === "portal"
      ? "Portal coach"
      : mode.kind === "custom" || hasCustomPieces
        ? "Custom coach"
        : "Stockfish coach";
  const statusDetail = mode.kind === "antichess"
    ? "Captures are compulsory. Lose every piece or have no legal move to win."
    : mode.kind === "double-king"
      ? "Keep both kings safe. A checkmated king is removed; defeat both to win."
      : mode.kind === "medusa"
        ? "Medusa replaces knights. After a capture it returns, and the victim square becomes stone."
        : mode.kind === "lava"
          ? "Captures leave lava. The attacker returns; landing on lava destroys the piece."
          : mode.kind === "water"
            ? "Every landing creates water for 3 turns. Move that piece before its counter reaches zero."
            : mode.kind === "disappearing"
              ? "One empty square disappears after each move. Sliding pieces stop; knights can jump across."
    : mode.kind === "speedrun"
    ? mode.category.kind === "queen-chase"
      ? `${queenChaseHits} targets reached. Each target adds 1 second.`
      : mode.category.kind === "knight-tour" || mode.category.kind === "piece-tour"
      ? `${pieceTourVisitedSquares(state, mode.category.kind === "piece-tour" ? mode.category.piece : "N").size} / 64 squares visited. ${speedrunStarted ? "Run in progress." : "Make the first move to start the clock."}`
      : `${speedrunStarted ? "Run in progress." : "Make the first move to start the clock."}`
    : moveFeedback
    ? `${moveFeedback.playerName}: ${moveFeedback.label} · ${moveFeedback.score}/100`
    : mode.kind === "portal"
      ? "Portal Chess uses the in-house coach for move feedback."
      : mode.kind === "custom" || hasCustomPieces
        ? "Custom games use the in-house coach for move feedback."
      : "Normal chess uses Stockfish to score moves and help you learn.";

  useEffect(() => {
    const prevHistLen = prevHistLenRef.current;
    const historyAdvanced = state.history.length > prevHistLen;
    prevHistLenRef.current = state.history.length;

    if (!shouldAutoFlip) {
      setFlipped(false);
      return;
    }

    if (!historyAdvanced) {
      setFlipped(targetFlipped);
      return;
    }

    const lastMove = state.history[state.history.length - 1];
    const isForfeitMove = !!lastMove && lastMove.from.file < 0;

    if (isForfeitMove) {
      setFlipped(targetFlipped);
      return;
    }

    const isMobile =
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 640px)").matches;
    const delayMs = store.settings.timerSeconds > 0
      ? 0
      : slideDurationMs(store.settings.animationSpeed, isMobile) + 40;
    const id = window.setTimeout(() => setFlipped(targetFlipped), delayMs);
    return () => window.clearTimeout(id);
  }, [
    shouldAutoFlip,
    targetFlipped,
    state.history,
    state.history.length,
    store.settings.animationSpeed,
    store.settings.timerSeconds
  ]);

  return (
    <div className="screen game">
      <div className="topbar">
        <Link to="/">← Home</Link>
        <Link to="/new" state={activeCustomGame ? { customGame: activeCustomGame } : undefined}>New game</Link>
        <Link to="/settings">⚙ Settings</Link>
      </div>
      {mode.kind !== "speedrun" && <Clock />}
      <div className="game-status-line" role="status" aria-live="polite">
        <strong>{coachLabel}</strong>
        <span>
          {mode.kind === "speedrun"
            && mode.category.kind === "queen-chase"
            && queenChaseTarget
            ? `Target: ${squareName(queenChaseTarget)} · ${statusDetail}`
            : statusDetail}
        </span>
      </div>
      <div className="board-wrap">
        <Board flipped={flipped} />
        {mode.kind === "speedrun"
          && mode.category.kind === "queen-chase"
          && queenChaseTarget && (
            <div className="queen-target-banner" key={`${queenChaseTarget.file},${queenChaseTarget.rank}`}>
              Target {squareName(queenChaseTarget)}
            </div>
          )}
        {mode.kind === "speedrun" && mode.category.kind === "queen-chase" ? (
          <div className={`board-countdown speedrun ${queenChaseRemainingMs <= 3000 ? "low" : ""}`}>
            {(queenChaseRemainingMs / 1000).toFixed(1)}s
          </div>
        ) : mode.kind === "speedrun" ? (
          <div className="board-countdown speedrun">
            {speedrunStarted ? formatElapsed(speedrunElapsedMs) : "0:00.00"}
          </div>
        ) : result.kind === "ongoing" && Number.isFinite(timeLeft) && (
          <div
            className={`board-countdown ${timeLeft <= 5 ? "low" : ""}`}
            role="timer"
            aria-label={`${Math.max(0, Math.ceil(timeLeft))} seconds remaining`}
          >
            {formatCountdown(timeLeft)}
          </div>
        )}
        {paused && (
          <button className="pause-overlay" onClick={togglePause} title="Tap to resume">
            <div className="pause-card">
              <div className="pause-icon">⏸</div>
              <div>Paused</div>
              <small>Tap to resume</small>
            </div>
          </button>
        )}
      </div>
      <Controls />
      <MoveList />
      <GameOverModal />
    </div>
  );
}
