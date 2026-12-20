import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useGame } from "../GameContext";
import { loadSpeedrunRecords } from "../engine/storage";
import {
  leaderboardFor,
  speedrunCategoryLabel,
  type DefenderPieceType,
  type SpeedrunCategory,
  type TourPieceType
} from "../engine/speedrun";

function formatTime(milliseconds: number): string {
  const minutes = Math.floor(milliseconds / 60000);
  const seconds = Math.floor(milliseconds / 1000) % 60;
  const fraction = Math.floor(milliseconds / 10) % 100;
  return `${minutes}:${seconds.toString().padStart(2, "0")}.${fraction.toString().padStart(2, "0")}`;
}

export function SpeedrunsScreen() {
  const nav = useNavigate();
  const { activeProfile, newSpeedrun } = useGame();
  const [savedSetup] = useState(() => {
    try {
      const raw = localStorage.getItem("speedchess.v1.speedrun-setup");
      if (raw) return JSON.parse(raw) as Partial<{
        kind: "checkmate" | "pawn-solo" | "pawn-army" | "piece-tour" | "queen-chase";
        botLevel: number;
        defender: DefenderPieceType;
        quantity: 1 | 2 | 3;
        pawnBotLevel: number;
        tourPiece: TourPieceType;
      }>;
    } catch {
      // Use defaults for malformed setup data.
    }
    return {};
  });
  const [kind, setKind] = useState<"checkmate" | "pawn-solo" | "pawn-army" | "piece-tour" | "queen-chase">(
    savedSetup.kind ?? "checkmate"
  );
  const [botLevel, setBotLevel] = useState(
    Number.isInteger(savedSetup.botLevel) ? savedSetup.botLevel! : 5
  );
  const [defender, setDefender] = useState<DefenderPieceType>(savedSetup.defender ?? "N");
  const [quantity, setQuantity] = useState<1 | 2 | 3>(savedSetup.quantity ?? 1);
  const [pawnBotLevel, setPawnBotLevel] = useState(
    Number.isInteger(savedSetup.pawnBotLevel) ? savedSetup.pawnBotLevel! : 5
  );
  const [tourPiece, setTourPiece] = useState<TourPieceType>(savedSetup.tourPiece ?? "N");
  const [runs, setRuns] = useState(() => loadSpeedrunRecords());

  const category: SpeedrunCategory =
    kind === "checkmate"
      ? { kind: "checkmate", botLevel }
      : kind === "pawn-solo"
        ? { kind: "pawn-solo" }
          : kind === "pawn-army"
            ? { kind: "pawn-army", defender, quantity, botLevel: pawnBotLevel }
            : kind === "piece-tour"
              ? { kind: "piece-tour", piece: tourPiece }
              : { kind: "queen-chase" };
  const leaderboard = leaderboardFor(runs, category);

  useEffect(() => {
    try {
      localStorage.setItem("speedchess.v1.speedrun-setup", JSON.stringify({
        kind,
        botLevel,
        defender,
        quantity,
        pawnBotLevel,
        tourPiece
      }));
    } catch (error) {
      console.error("SpeedChess could not save speedrun settings.", error);
    }
  }, [kind, botLevel, defender, quantity, pawnBotLevel, tourPiece]);

  useEffect(() => {
    const refresh = () => setRuns(loadSpeedrunRecords());
    window.addEventListener("focus", refresh);
    window.addEventListener("speedchess:run-saved", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("speedchess:run-saved", refresh);
    };
  }, []);

  const start = () => {
    newSpeedrun(category, activeProfile?.name);
    nav("/play");
  };

  return (
    <main className="screen setup-screen speedrun-screen">
      <div className="topbar">
        <Link to="/">← Home</Link>
        <Link to="/leaderboard">All stats</Link>
      </div>
      <header className="setup-header">
        <h1>⏱ Speedruns</h1>
        <p>Make your first move to start the clock. Finish as fast as possible.</p>
      </header>

      <section>
        <h3>Challenge</h3>
        <div className="difficulty">
          <button aria-pressed={kind === "checkmate"} className={kind === "checkmate" ? "pill active" : "pill"} onClick={() => setKind("checkmate")}>Checkmate</button>
          <button aria-pressed={kind === "pawn-solo"} className={kind === "pawn-solo" ? "pill active" : "pill"} onClick={() => setKind("pawn-solo")}>Solo pawn</button>
          <button aria-pressed={kind === "pawn-army"} className={kind === "pawn-army" ? "pill active" : "pill"} onClick={() => setKind("pawn-army")}>Pawn army</button>
          <button aria-pressed={kind === "piece-tour"} className={kind === "piece-tour" ? "pill active" : "pill"} onClick={() => setKind("piece-tour")}>Piece tour</button>
          <button aria-pressed={kind === "queen-chase"} className={kind === "queen-chase" ? "pill active" : "pill"} onClick={() => setKind("queen-chase")}>Queen Chase</button>
        </div>
      </section>

      {kind === "checkmate" && (
        <section>
          <h3>Bot difficulty</h3>
          <div className="difficulty">
            {Array.from({ length: 20 }, (_, index) => index + 1).map((level) => (
              <button
                key={level}
                aria-pressed={level === botLevel}
                className={level === botLevel ? "pill active" : "pill"}
                onClick={() => setBotLevel(level)}
              >
                {level}
              </button>
            ))}
          </div>
        </section>
      )}

      {kind === "pawn-army" && (
        <>
          <section>
            <h3>Defender piece</h3>
            <div className="difficulty">
              {([
                ["N", "Knight"],
                ["B", "Bishop"],
                ["R", "Rook"],
                ["Q", "Queen"]
              ] as const).map(([piece, label]) => (
                <button
                  key={piece}
                  aria-pressed={piece === defender}
                  className={piece === defender ? "pill active" : "pill"}
                  onClick={() => setDefender(piece)}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>
          <section>
            <h3>Number of defenders</h3>
            <div className="difficulty">
              {([1, 2, 3] as const).map((count) => (
                <button
                  key={count}
                  aria-pressed={count === quantity}
                  className={count === quantity ? "pill active" : "pill"}
                  onClick={() => setQuantity(count)}
                >
                  {count}
                </button>
              ))}
            </div>
          </section>
          <section>
            <h3>Defender bot difficulty</h3>
            <div className="difficulty">
              {Array.from({ length: 20 }, (_, index) => index + 1).map((level) => (
                <button
                  key={level}
                  aria-pressed={level === pawnBotLevel}
                  className={level === pawnBotLevel ? "pill active" : "pill"}
                  onClick={() => setPawnBotLevel(level)}
                >
                  {level}
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      {kind === "piece-tour" && (
        <section>
          <h3>Tour piece</h3>
          <div className="difficulty">
            {([
              ["N", "Knight"],
              ["R", "Rook"],
              ["Q", "Queen"]
            ] as const).map(([piece, label]) => (
              <button
                key={piece}
                aria-pressed={piece === tourPiece}
                className={piece === tourPiece ? "pill active" : "pill"}
                onClick={() => setTourPiece(piece)}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="hint">
            Visit every square at least once. Revisits are allowed.
            {tourPiece !== "N" ? " Every square passed through by a sliding move counts." : ""}
          </p>
        </section>
      )}

      {kind === "queen-chase" && (
        <section className="challenge-summary">
          <strong>10-second start · +1 second per target</strong>
          <span>Move the queen to the marked square before time runs out. Longest survival time wins.</span>
        </section>
      )}

      <div className="challenge-summary">
        <strong>{speedrunCategoryLabel(category)}</strong>
        <span>
          {kind === "pawn-solo"
            ? "Race one pawn to the promotion rank."
            : kind === "pawn-army"
              ? "Promote any of your eight pawns before the defenders stop you."
              : kind === "piece-tour"
                ? "Visit all 64 squares with the selected piece."
                : kind === "queen-chase"
                  ? "Chase targets to extend your time and set the longest run."
                  : "Checkmate the bot from the standard starting position."}
        </span>
      </div>
      <div className="setup-action-bar">
        <button className="primary full-width" onClick={start}>Start speedrun</button>
      </div>

      <section>
        <h3>Leaderboard · {speedrunCategoryLabel(category)}</h3>
        <p className="hint">Best 5 saved on this device · updates after every completed run</p>
        {leaderboard.length === 0 ? (
          <p className="hint">No completed runs in this category yet.</p>
        ) : (
          <ol className="speedrun-leaderboard">
            {leaderboard.slice(0, 5).map((run, index) => (
              <li key={run.id}>
                <span className="speedrun-rank">{index + 1}</span>
                <div className="speedrun-result">
                  <strong>{run.playerName}</strong>
                  <small>{speedrunCategoryLabel(run.category)} · {run.moveCount} moves</small>
                  <small>{new Date(run.completedAt).toLocaleDateString()}</small>
                </div>
                <strong className="speedrun-time">{formatTime(run.elapsedMs)}</strong>
                <button className="pill" onClick={() => nav("/replay", { state: { run } })}>Replay</button>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
