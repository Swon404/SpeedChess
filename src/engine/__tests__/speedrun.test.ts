import { afterEach, describe, expect, it } from "vitest";
import { initialState, parseFEN } from "../board";
import { chooseBotMove } from "../bot";
import { makeMove } from "../rules";
import {
  activeSpeedrunElapsedMs,
  speedrunElapsedMs,
  createSpeedrunState,
  knightTourProgress,
  leaderboardFor,
  pieceTourVisitedSquares,
  queenChaseTarget,
  speedrunCategoryKey,
  speedrunResult,
  startSpeedrunClock,
  stopSpeedrunClock,
  type SpeedrunRecord
} from "../speedrun";
import { loadSpeedrunRecords, saveSpeedrunRecord } from "../storage";

function installStorage(raw?: string) {
  const values = new Map<string, string>();
  if (raw !== undefined) values.set("speedchess.v1.speedruns", raw);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem(key: string) {
        return values.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        values.set(key, value);
      },
      removeItem(key: string) {
        values.delete(key);
      }
    }
  });
}

function makeRun(id: string, elapsedMs: number, moveCount = 10): SpeedrunRecord {
  return {
    id,
    profileId: "profile-1",
    playerName: "Stewart",
    category: { kind: "pawn-solo" },
    elapsedMs,
    moveCount,
    completedAt: 123,
    initialState: initialState(),
    moves: [],
    botSeed: 42
  };
}

afterEach(() => {
  // @ts-expect-error test cleanup
  delete globalThis.localStorage;
});

describe("speedrun foundations", () => {
  it("starts and stops elapsed time without counting before the first move", () => {
    const idle = { startedAt: null, stoppedAt: null };
    expect(speedrunElapsedMs(idle, 5000)).toBe(0);

    const started = startSpeedrunClock(idle, 5000);
    expect(speedrunElapsedMs(started, 5234)).toBe(234);
    expect(speedrunElapsedMs(startSpeedrunClock(started, 9000), 9000)).toBe(4000);

    const stopped = stopSpeedrunClock(started, 6000);
    expect(speedrunElapsedMs(stopped, 99000)).toBe(1000);
  });

  it("excludes completed and active bot thinking from speedrun time", () => {
    const started = { startedAt: 1000, stoppedAt: null };
    expect(activeSpeedrunElapsedMs(started, 7000, 1500, null)).toBe(4500);
    expect(activeSpeedrunElapsedMs(started, 7000, 1500, 6000)).toBe(3500);
  });

  it("keeps leaderboard categories separate and sorted", () => {
    const soloFast = makeRun("fast", 3000, 5);
    const soloSlow = makeRun("slow", 6000, 5);
    const checkmate = {
      ...makeRun("checkmate", 1000),
      category: { kind: "checkmate", botLevel: 5 } as const
    };
    expect(
      leaderboardFor([soloSlow, checkmate, soloFast], { kind: "pawn-solo" })
        .map((run) => run.id)
    ).toEqual(["fast", "slow"]);
    expect(speedrunCategoryKey(checkmate.category)).toBe("checkmate:bot-5");
  });

  it("reuses a bot seed reproducibly", async () => {
    const state = initialState();
    const first = await chooseBotMove(state, 1, { allowExternal: false, seed: 123 });
    const second = await chooseBotMove(state, 1, { allowExternal: false, seed: 123 });
    expect(second).toEqual(first);
  });

  it("persists valid runs and ignores malformed records", () => {
    installStorage();
    const run = makeRun("run-1", 4500);
    saveSpeedrunRecord(run);
    expect(loadSpeedrunRecords()).toEqual([{
      ...run,
      boardTheme: "neon",
      pieceSet: "neon"
    }]);

    localStorage.setItem("speedchess.v1.speedruns", JSON.stringify([
      run,
      { id: "broken", category: { kind: "not-real" } }
    ]));
    expect(loadSpeedrunRecords().map((entry) => entry.id)).toEqual(["run-1"]);
  });

  it("creates promotion challenges with one selected defender type", () => {
    const state = createSpeedrunState({
      kind: "pawn-army",
      defender: "R",
      quantity: 3,
      botLevel: 5
    });
    const pieces = state.board.flat().filter((piece) => piece !== null);
    expect(pieces.filter((piece) => piece.color === "w" && piece.type === "P")).toHaveLength(8);
    expect(pieces.filter((piece) => piece.color === "b" && piece.type === "R")).toHaveLength(3);
    expect(pieces.filter((piece) => piece.color === "b" && piece.type === "K")).toHaveLength(1);
  });

  it("ends solo promotion when the pawn reaches the final rank", () => {
    let state = createSpeedrunState({ kind: "pawn-solo" });
    state.board[1][3] = null;
    state.board[6][3] = { type: "P", color: "w" };
    state = makeMove(state, {
      from: { file: 3, rank: 6 },
      to: { file: 3, rank: 7 },
      piece: "P",
      color: "w",
      promotion: "Q"
    });
    expect(speedrunResult({ kind: "pawn-solo" }, state).kind).toBe("speedrun-complete");
  });

  it("counts the knight's starting square and revisits only once", () => {
    const state = createSpeedrunState({ kind: "knight-tour" });
    expect(knightTourProgress(state)).toBe(1);
    state.history.push({
      from: { file: 1, rank: 0 },
      to: { file: 2, rank: 2 },
      piece: "N",
      color: "w"
    });
    state.history.push({
      from: { file: 2, rank: 2 },
      to: { file: 0, rank: 1 },
      piece: "N",
      color: "w"
    });
    state.history.push({
      from: { file: 0, rank: 1 },
      to: { file: 2, rank: 2 },
      piece: "N",
      color: "w"
    });
    expect(knightTourProgress(state)).toBe(3);
  });

  it("keeps solo challenges on the player's turn", () => {
    const state = createSpeedrunState({ kind: "pawn-solo" });
    const next = makeMove(state, {
      from: { file: 3, rank: 1 },
      to: { file: 3, rank: 2 },
      piece: "P",
      color: "w"
    });
    expect(next.turn).toBe("w");
  });

  it("creates queen and rook tours with separate categories", () => {
    const rook = createSpeedrunState({ kind: "piece-tour", piece: "R" });
    const queen = createSpeedrunState({ kind: "piece-tour", piece: "Q" });
    expect(rook.board[0][0]?.type).toBe("R");
    expect(queen.board[0][0]?.type).toBe("Q");
    expect(speedrunCategoryKey({ kind: "piece-tour", piece: "R" }))
      .not.toBe(speedrunCategoryKey({ kind: "piece-tour", piece: "Q" }));
  });

  it("counts every square passed by rook and queen tour moves", () => {
    const state = createSpeedrunState({ kind: "piece-tour", piece: "R" });
    state.history.push({
      from: { file: 0, rank: 0 },
      to: { file: 0, rank: 4 },
      piece: "R",
      color: "w"
    });
    expect(pieceTourVisitedSquares(state, "R")).toEqual(
      new Set(["0,0", "0,1", "0,2", "0,3", "0,4"])
    );
  });

  it("creates every supported pawn army defender combination", () => {
    for (const defender of ["N", "B", "R", "Q"] as const) {
      for (const quantity of [1, 2, 3] as const) {
        const state = createSpeedrunState({
          kind: "pawn-army",
          defender,
          quantity,
          botLevel: 1
        });
        const defenders = state.board
          .flat()
          .filter((piece) => piece?.color === "b" && piece.type === defender);
        expect(defenders).toHaveLength(quantity);
      }
    }
  });

  it("fails a pawn challenge when every pawn is lost", () => {
    const state = createSpeedrunState({ kind: "pawn-solo" });
    state.board[1][3] = null;
    expect(speedrunResult({ kind: "pawn-solo" }, state).kind)
      .toBe("speedrun-failed");
  });

  it("forces Pawn Army to capture the final pawn when legal", async () => {
    const state = parseFEN("8/8/4q3/5P2/8/8/8/4k3 b - - 0 1");
    const move = await chooseBotMove(state, 1, {
      allowExternal: false,
      seed: 1,
      forceLastPawnCapture: true
    });
    expect(move?.captured).toBe("P");
    expect(move?.to).toEqual({ file: 5, rank: 4 });
  });

  it("keeps speedrun bot searches inside their fast budget", async () => {
    const started = performance.now();
    const move = await chooseBotMove(initialState(), 20, {
      allowExternal: false,
      seed: 1,
      fast: true,
      maxThinkMs: 40
    });
    expect(move).not.toBeNull();
    expect(performance.now() - started).toBeLessThan(250);
  });

  it("completes a tour only after all board squares are visited", () => {
    const state = createSpeedrunState({ kind: "piece-tour", piece: "R" });
    for (let rank = 0; rank < 8; rank++) {
      for (let file = 0; file < 8; file++) {
        state.history.push({
          from: { file: 0, rank: 0 },
          to: { file, rank },
          piece: "R",
          color: "w"
        });
      }
    }
    expect(speedrunResult({ kind: "piece-tour", piece: "R" }, state).kind)
      .toBe("speedrun-complete");
  });

  it("completes checkmate speedrun only when white wins by mate", () => {
    const checkmate = parseFEN("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1");
    expect(speedrunResult({ kind: "checkmate", botLevel: 5 }, checkmate))
      .toEqual({ kind: "speedrun-complete", winner: "w" });
  });

  it("ranks queen chase by longest survival time", () => {
    const short = makeRun("short", 12000);
    short.category = { kind: "queen-chase" };
    const long = makeRun("long", 25000);
    long.category = { kind: "queen-chase" };
    expect(leaderboardFor([short, long], { kind: "queen-chase" }).map((run) => run.id))
      .toEqual(["long", "short"]);
  });

  it("creates stable queen chase targets away from the queen", () => {
    expect(queenChaseTarget(123, 0, { file: 3, rank: 3 }))
      .toEqual(queenChaseTarget(123, 0, { file: 3, rank: 3 }));
    expect(queenChaseTarget(123, 0, { file: 3, rank: 3 }))
      .not.toEqual({ file: 3, rank: 3 });
  });

  it("keeps every queen chase target on the board", () => {
    for (let seed = -20; seed <= 20; seed++) {
      for (let index = 0; index < 200; index++) {
        const target = queenChaseTarget(seed, index, { file: 3, rank: 3 });
        expect(target.file).toBeGreaterThanOrEqual(0);
        expect(target.file).toBeLessThan(8);
        expect(target.rank).toBeGreaterThanOrEqual(0);
        expect(target.rank).toBeLessThan(8);
        expect(target).not.toEqual({ file: 3, rank: 3 });
      }
    }
  });
});
