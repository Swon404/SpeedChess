import { Link, useNavigate } from "react-router-dom";
import { useState } from "react";
import { useGame } from "../GameContext";
import { loadSpeedrunRecords } from "../engine/storage";
import { leaderboardFor, speedrunCategoryLabel, type SpeedrunCategory, type TourPieceType } from "../engine/speedrun";

export function TasksScreen() {
  const nav = useNavigate();
  const { activeProfile, newSpeedrun } = useGame();
  const [piece, setPiece] = useState<TourPieceType>("N");
  const category: SpeedrunCategory = piece === "N"
    ? { kind: "piece-tour", piece: "N" }
    : { kind: "piece-tour", piece };
  const runs = leaderboardFor(loadSpeedrunRecords(), category);
  const best = runs[0];

  const start = () => {
    newSpeedrun(category, activeProfile?.name);
    nav("/play");
  };

  return (
    <div className="screen speedrun-screen">
      <div className="topbar">
        <Link to="/">← Home</Link>
        <Link to="/speedruns">Speedruns</Link>
      </div>
      <h2>🎯 Tasks</h2>
      <section>
        <h3>Tour piece</h3>
        <div className="difficulty">
          {([
            ["N", "Knight"],
            ["R", "Rook"],
            ["Q", "Queen"]
          ] as const).map(([type, label]) => (
            <button
              key={type}
              className={piece === type ? "pill active" : "pill"}
              onClick={() => setPiece(type)}
            >
              {label}
            </button>
          ))}
        </div>
      </section>
      <section className="task-card">
        <div className="task-icon" aria-hidden="true">
          {piece === "N" ? "♞" : piece === "R" ? "♜" : "♛"}
        </div>
        <div>
          <h3>{piece === "N" ? "Knight" : piece === "R" ? "Rook" : "Queen"} Tour</h3>
          <p>Visit every square on the board at least once. Revisiting squares is allowed.</p>
          <p className="hint">The starting square counts as visited. The clock starts on your first move.</p>
          {best && <p className="task-best">Best: {(best.elapsedMs / 1000).toFixed(2)}s</p>}
        </div>
      </section>
      <button className="primary full-width" onClick={start}>Start Piece Tour</button>
      <section>
        <h3>Piece Tour leaderboard</h3>
        {runs.length === 0 ? (
          <p className="hint">No completed tours yet.</p>
        ) : (
          <ol className="speedrun-leaderboard">
            {runs.slice(0, 5).map((run, index) => (
              <li key={run.id}>
                <span className="speedrun-rank">{index + 1}</span>
                <div className="speedrun-result">
                  <strong>{run.playerName}</strong>
                  <small>{speedrunCategoryLabel(run.category)} · {run.moveCount} moves</small>
                  <small>{new Date(run.completedAt).toLocaleDateString()}</small>
                </div>
                <strong className="speedrun-time">{(run.elapsedMs / 1000).toFixed(2)}s</strong>
                <button className="pill" onClick={() => nav("/replay", { state: { run } })}>Replay</button>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
