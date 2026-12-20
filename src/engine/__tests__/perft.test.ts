import { describe, it, expect } from "vitest";
import { initialState, parseFEN } from "../board";
import { allLegalMoves, forfeitMove, gameResult, legalMovesFrom, makeMove } from "../rules";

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

  describe("shaped boards", () => {
    it("blocks sliding and jumping moves onto inactive squares", () => {
      const state = initialState();
      state.activeSquares = Array.from({ length: 8 }, () => Array(8).fill(true));
      state.activeSquares[2][0] = false;
      state.activeSquares[4][0] = false;
      state.activeSquares[2][2] = false;
      state.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      state.board[0][0] = { type: "R", color: "w" };
      state.board[0][1] = { type: "N", color: "w" };
      state.board[7][7] = { type: "K", color: "b" };
      state.board[0][7] = { type: "K", color: "w" };

      expect(legalMovesFrom(state, { file: 0, rank: 0 }).map((move) => move.to))
        .not.toContainEqual({ file: 0, rank: 2 });
      expect(legalMovesFrom(state, { file: 0, rank: 0 }).map((move) => move.to))
        .not.toContainEqual({ file: 0, rank: 4 });
      expect(legalMovesFrom(state, { file: 1, rank: 0 }).map((move) => move.to))
        .not.toContainEqual({ file: 2, rank: 2 });
    });
  });

  describe("antichess", () => {
    it("forces captures and allows the king to be captured", () => {
      const state = parseFEN("4k3/8/8/8/8/8/3q4/3RK3 w - - 0 1");
      state.variant = "antichess";
      state.turn = "w";
      const moves = allLegalMoves(state);
      expect(moves.length).toBeGreaterThan(0);
      expect(moves.every((move) => Boolean(move.captured))).toBe(true);
    });

    it("wins when the side to move has no pieces", () => {
      const state = parseFEN("4k3/8/8/8/8/8/8/8 w - - 0 1");
      state.variant = "antichess";
      expect(gameResult(state)).toEqual({ kind: "antichess", winner: "w" });
    });

    it("does not apply king safety or castling", () => {
      const state = parseFEN("4k3/8/8/8/8/8/8/4K2R w K - 0 1");
      state.variant = "antichess";
      const kingMoves = legalMovesFrom(state, { file: 4, rank: 0 });
      expect(kingMoves.some((move) => move.isCastle)).toBe(false);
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
