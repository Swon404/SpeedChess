import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Piece } from "../components/Piece";
import { boardHeight, boardWidth, cloneState, squareName, type Piece as PieceModel } from "../engine/board";
import { makeMove } from "../engine/rules";
import {
  pieceTourVisitedSquares,
  queenChaseTarget,
  speedrunCategoryLabel,
  type SpeedrunRecord
} from "../engine/speedrun";

function formatReplayTime(milliseconds: number): string {
  return `${(milliseconds / 1000).toFixed(2)}s`;
}

export function ReplayScreen() {
  const location = useLocation();
  const nav = useNavigate();
  const run = (location.state as { run?: SpeedrunRecord } | null)?.run;
  const [moveIndex, setMoveIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [displayTime, setDisplayTime] = useState(0);

  const state = useMemo(() => {
    if (!run) return null;
    let current = cloneState(run.initialState);
    for (let index = 0; index < moveIndex; index++) {
      current = makeMove(current, run.moves[index].move);
    }
    return current;
  }, [run, moveIndex]);

  const replayTime = moveIndex === 0 || !run
    ? 0
    : run.moves[moveIndex - 1].elapsedMs;

  useEffect(() => {
    setDisplayTime(replayTime);
  }, [replayTime]);

  useEffect(() => {
    if (!playing || !run || moveIndex >= run.moves.length) return;
    const start = performance.now();
    const from = replayTime;
    const to = run.moves[moveIndex].elapsedMs;
    const id = window.setInterval(() => {
      const next = from + (performance.now() - start) * speed;
      setDisplayTime(Math.min(to, next));
    }, 32);
    return () => window.clearInterval(id);
  }, [playing, run, moveIndex, replayTime, speed]);

  useEffect(() => {
    if (!playing || !run || moveIndex >= run.moves.length) return;
    const currentTime = moveIndex === 0 ? 0 : run.moves[moveIndex - 1].elapsedMs;
    const nextTime = run.moves[moveIndex].elapsedMs;
    const delay = Math.max(80, (nextTime - currentTime) / speed);
    const id = window.setTimeout(() => {
      setMoveIndex((index) => {
        const next = Math.min(index + 1, run.moves.length);
        if (next >= run.moves.length) setPlaying(false);
        return next;
      });
    }, delay);
    return () => window.clearTimeout(id);
  }, [playing, run, moveIndex, speed]);

  if (!run || !state) {
    return (
      <div className="screen">
        <h2>Replay unavailable</h2>
        <p>The saved run could not be found.</p>
        <button onClick={() => nav("/speedruns")}>Back to speedruns</button>
      </div>
    );
  }

  const width = boardWidth(state);
  const height = boardHeight(state);
  const visitedSquares = useMemo(() => {
    if (run.category.kind === "knight-tour") {
      return pieceTourVisitedSquares(state, "N");
    }
    if (run.category.kind === "piece-tour") {
      return pieceTourVisitedSquares(state, run.category.piece);
    }
    return null;
  }, [run.category, state]);
  const replayTarget = run.category.kind === "queen-chase"
    ? moveIndex === 0
      ? queenChaseTarget(run.botSeed ?? 0, 0, { file: 3, rank: 3 })
      : run.moves[moveIndex - 1].targetAfter ?? null
    : null;
  return (
    <div className="screen replay-screen">
      <div className="topbar">
        <Link to="/speedruns">← Speedruns</Link>
        <Link to="/">Home</Link>
      </div>
      <h2>▶ Replay</h2>
      <p className="hint">{speedrunCategoryLabel(run.category)} · {run.playerName}</p>
      <div
        className={`replay-board board-theme-${run.boardTheme ?? "neon"} piece-set-${run.pieceSet ?? "neon"}`}
        style={{ aspectRatio: `${width} / ${height}` }}
      >
        <div className="replay-timer" role="timer">
          {run.category.kind === "queen-chase"
            ? `${(
                moveIndex === 0
                  ? 10000
                  : run.moves[moveIndex - 1].timeAfterMs ?? 0
              ) / 1000} s`
            : formatReplayTime(displayTime)}
        </div>
        {Array.from({ length: height * width }, (_, index) => {
          const rank = height - 1 - Math.floor(index / width);
          const file = index % width;
          const piece: PieceModel | null = state.board[rank][file];
          return (
            <div
              key={`${file},${rank}`}
              className={[
                "square",
                (rank + file) % 2 === 1 ? "light" : "dark",
                visitedSquares?.has(`${file},${rank}`) ? "knight-tour-visited" : "",
                replayTarget?.file === file && replayTarget.rank === rank
                  ? "queen-chase-target"
                  : ""
              ].filter(Boolean).join(" ")}
              aria-label={squareName({ file, rank })}
            >
              {piece && (
                <Piece
                  color={piece.color}
                  type={piece.type}
                  set={run.pieceSet ?? "neon"}
                />
              )}
            </div>
          );
        })}
      </div>
      <div className="replay-controls">
        <button onClick={() => { setPlaying(false); setMoveIndex(0); }}>Restart</button>
        <button onClick={() => { setPlaying(false); setMoveIndex((index) => Math.max(0, index - 1)); }}>Previous</button>
        <button onClick={() => setPlaying((value) => !value)} disabled={moveIndex >= run.moves.length}>
          {playing ? "Pause" : "Play"}
        </button>
        <button onClick={() => { setPlaying(false); setMoveIndex((index) => Math.min(run.moves.length, index + 1)); }}>Next</button>
      </div>
      <div className="replay-progress">
        <input
          aria-label="Replay move"
          type="range"
          min={0}
          max={run.moves.length}
          value={moveIndex}
          onChange={(event) => { setPlaying(false); setMoveIndex(Number(event.target.value)); }}
        />
        <span>
          {moveIndex} / {run.moves.length} · {
            formatReplayTime(displayTime)
          }
        </span>
      </div>
      <label className="replay-speed">
        Playback speed
        <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
          <option value={0.5}>0.5×</option>
          <option value={1}>1×</option>
          <option value={2}>2×</option>
          <option value={4}>4×</option>
        </select>
      </label>
    </div>
  );
}
