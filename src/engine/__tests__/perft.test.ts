import { describe, it, expect } from "vitest";
import { initialState, parseFEN } from "../board";
import { allLegalMoves, forfeitMove, gameResult, makeMove } from "../rules";

function perft(state: ReturnType<typeof initialState>, depth: number): number {
  if (depth === 0) return 1;
  const moves = allLegalMoves(state);
  if (depth === 1) return moves.length;
  let nodes = 0;
  for (const m of moves) nodes += perft(makeMove(state, m), depth - 1);
  return nodes;
}

describe("perft from initial position", () => {
  it("depth 1 = 20", () => {
    expect(perft(initialState(), 1)).toBe(20);
  });
  it("depth 2 = 400", () => {
    expect(perft(initialState(), 2)).toBe(400);
  });
  it("depth 3 = 8902", () => {
    expect(perft(initialState(), 3)).toBe(8902);
  });
});

describe("timed out moves", () => {
  it("continues the game when the timed-out player is not in check", () => {
    expect(gameResult(forfeitMove(initialState())).kind).toBe("ongoing");
  });

  it("awards the win when the timed-out player is in check", () => {
    const checked = parseFEN("k3r3/8/8/8/8/8/8/4K3 w - - 0 1");
    expect(gameResult(forfeitMove(checked))).toEqual({
      kind: "timeout",
      winner: "b"
    });
  });
});

describe("game results", () => {
  it("detects stalemate when side to move has no legal moves and is not in check", () => {
    const state = parseFEN("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
    expect(allLegalMoves(state)).toHaveLength(0);
    expect(gameResult(state)).toEqual({ kind: "stalemate" });
  });
});
