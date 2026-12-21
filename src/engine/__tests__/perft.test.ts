import { describe, it, expect } from "vitest";
import { chooseBotMove } from "../bot";
import { customBoardState, disappearingInitialState, doubleKingInitialState, extremeInitialState, fourPlayerInitialState, initialState, lavaInitialState, medusaInitialState, parseFEN, waterInitialState } from "../board";
import { allLegalMoves, capturedSquareForMove, forfeitMove, gameResult, inCheck, isSquareAttacked, legalMovesFrom, makeMove, santaGameResult, threatenedPieceSquares } from "../rules";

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

  describe("double king", () => {
    it("starts with red and blue kings on a normal board", () => {
      const state = doubleKingInitialState();
      expect(state.board).toHaveLength(8);
      expect(state.board.flat().filter(
        (piece) => piece?.color === "w" && piece.type === "K"
      )).toHaveLength(2);
      expect(state.board[0][4]?.kingId).toBe("red");
      expect(state.board[1][4]?.kingId).toBe("blue");
      expect(state.board[7][4]?.kingId).toBe("red");
      expect(state.board[6][4]?.kingId).toBe("blue");
    });

    it("lets one checked king escape and removes the king left in check", () => {
      const state = doubleKingInitialState();
      state.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      state.board[0][0] = { type: "K", color: "w", kingId: "red" };
      state.board[0][7] = { type: "K", color: "w", kingId: "blue" };
      state.board[7][0] = { type: "R", color: "b" };
      state.board[7][7] = { type: "R", color: "b" };
      state.board[7][3] = { type: "K", color: "b", kingId: "red" };
      const move = legalMovesFrom(state, { file: 0, rank: 0 }).find(
        (candidate) => candidate.to.file === 1 && candidate.to.rank === 0
      );
      expect(move).toBeDefined();
      const next = makeMove(state, move!);
      expect(next.board[0][1]?.kingId).toBe("red");
      expect(next.board[0][7]).toBeNull();
      expect(gameResult(next).kind).toBe("ongoing");
    });

    it("removes a checkmated king while preserving the other king", () => {
      const state = {
        ...initialState(),
        board: Array.from({ length: 8 }, () => Array(8).fill(null))
      };
      state.variant = "double-king";
      state.castling = { wK: false, wQ: false, bK: false, bQ: false };
      state.board[0][0] = { type: "K", color: "w", kingId: "blue" };
      state.board[3][0] = { type: "P", color: "w" };
      state.board[7][0] = { type: "K", color: "w", kingId: "red" };
      state.board[5][1] = { type: "K", color: "b", kingId: "blue" };
      state.board[6][7] = { type: "Q", color: "b" };
      state.turn = "b";
      state.positionKeys = [];

      const next = makeMove(state, {
        from: { file: 7, rank: 6 },
        to: { file: 0, rank: 6 },
        piece: "Q",
        color: "b",
        san: "Qa2"
      });
      expect(gameResult(next).kind).toBe("ongoing");
      expect(next.board.flat().filter(
        (piece) => piece?.color === "w" && piece.type === "K"
      )).toHaveLength(1);
    });
  });

  describe("medusa", () => {
    it("starts with Medusa knights", () => {
      const state = medusaInitialState();
      expect(state.board.flat().filter((piece) => piece?.medusa)).toHaveLength(4);
    });

    it("returns after capture and turns the victim square to stone", () => {
      const state = medusaInitialState();
      state.board[2][2] = { type: "P", color: "b" };
      const move = legalMovesFrom(state, { file: 1, rank: 0 }).find(
        (candidate) => candidate.to.file === 2 && candidate.to.rank === 2
      );
      expect(move).toBeDefined();
      const next = makeMove(state, move!);
      expect(next.board[0][1]?.medusa).toBe(true);
      expect(next.board[2][2]).toBeNull();
      expect(next.stoneSquares).toContainEqual({ file: 2, rank: 2, piece: { type: "P", color: "b" } });
    });

    it("returns to its original square, or disappears if that square is occupied", () => {
      const state = medusaInitialState();
      const medusa = state.board[0][1]!;
      state.board[0][1] = null;
      state.board[2][2] = medusa;
      state.board[4][3] = { type: "P", color: "b" };
      const move = legalMovesFrom(state, { file: 2, rank: 2 }).find(
        (candidate) => candidate.to.file === 3 && candidate.to.rank === 4
      );
      expect(move).toBeDefined();
      expect(makeMove(state, move!).board[0][1]?.medusa).toBe(true);
      state.board[0][1] = { type: "R", color: "w" };
      const blocked = makeMove(state, move!);
      expect(blocked.board[0][1]?.type).toBe("R");
      expect(blocked.board[2][2]).toBeNull();
      expect(blocked.stoneSquares?.[0].piece?.type).toBe("P");
    });

    it("lets knights jump over stone but blocks a slider path", () => {
      const state = medusaInitialState();
      state.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      state.board[0][4] = { type: "K", color: "w" };
      state.board[7][4] = { type: "K", color: "b" };
      state.board[0][0] = { type: "R", color: "w" };
      state.board[0][1] = { type: "N", color: "w", medusa: true };
      state.stoneSquares = [{ file: 2, rank: 0 }];
      expect(legalMovesFrom(state, { file: 0, rank: 0 })
        .some((move) => move.to.file === 3 && move.to.rank === 0)).toBe(false);
      expect(legalMovesFrom(state, { file: 1, rank: 0 })
        .some((move) => move.to.file === 2 && move.to.rank === 2)).toBe(true);
    });
  });

  describe("lava", () => {
    it("lands safely on the captured square, then cannot return once it leaves", () => {
      const state = lavaInitialState();
      state.board[2][3] = { type: "P", color: "b" };
      const move = legalMovesFrom(state, { file: 4, rank: 1 }).find(
        (candidate) => candidate.to.file === 3 && candidate.to.rank === 2
      );
      expect(move).toBeDefined();
      const next = makeMove(state, move!);
      expect(next.board[1][4]).toBeNull();
      expect(next.board[2][3]?.type).toBe("P");
      expect(next.lavaSquares).toContainEqual({ file: 3, rank: 2 });
      next.turn = "w";
      const departure = legalMovesFrom(next, { file: 3, rank: 2 }).find(
        (candidate) => candidate.to.file === 3 && candidate.to.rank === 3
      );
      expect(departure).toBeDefined();
      const after = makeMove(next, departure!);
      after.turn = "w";
      expect(legalMovesFrom(after, { file: 3, rank: 3 }).some(
        (candidate) => candidate.to.file === 3 && candidate.to.rank === 2
      )).toBe(false);
    });

    it.each([
      { color: "w" as const, rank: 4, destination: 5 },
      { color: "b" as const, rank: 3, destination: 2 }
    ])("leaves lava on the captured pawn's square for $color en passant", ({ color, rank, destination }) => {
      const state = lavaInitialState();
      state.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      state.board[0][7] = { type: "K", color: "w" };
      state.board[7][7] = { type: "K", color: "b" };
      state.board[rank][4] = { type: "P", color };
      state.board[rank][3] = { type: "P", color: color === "w" ? "b" : "w" };
      state.turn = color;
      state.enPassant = { file: 3, rank: destination };

      const move = legalMovesFrom(state, { file: 4, rank }).find((candidate) => candidate.isEnPassant);
      expect(move).toBeDefined();
      const next = makeMove(state, move!);
      expect(next.board[rank][4]).toBeNull();
      expect(next.board[rank][3]).toBeNull();
      expect(next.board[destination][3]).toEqual({ type: "P", color });
      expect(next.lavaSquares).toEqual([{ file: 3, rank }]);
    });

    it("does not allow a piece to land on vacant lava", () => {
      const state = lavaInitialState();
      state.lavaSquares = [{ file: 4, rank: 2 }];
      expect(legalMovesFrom(state, { file: 4, rank: 1 }).some(
        (move) => move.to.file === 4 && move.to.rank === 2
      )).toBe(false);
    });

    it("allows a slider to cross lava but not a stone", () => {
      const state = lavaInitialState();
      state.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      state.board[0][4] = { type: "K", color: "w" };
      state.board[7][4] = { type: "K", color: "b" };
      state.board[0][0] = { type: "R", color: "w" };
      state.lavaSquares = [{ file: 2, rank: 0 }];
      expect(legalMovesFrom(state, { file: 0, rank: 0 })
        .some((move) => move.to.file === 3 && move.to.rank === 0)).toBe(true);
    });
  });

  describe("water", () => {
    it("creates water for a landing piece and removes it after three waiting turns", () => {
      let state = waterInitialState();
      state = makeMove(state, {
        from: { file: 4, rank: 1 },
        to: { file: 4, rank: 2 },
        piece: "P",
        color: "w"
      });
      expect(state.waterSquares).toContainEqual({ file: 4, rank: 2, turnsLeft: 3 });
      state.turn = "w";
      state = makeMove(state, {
        from: { file: 3, rank: 1 },
        to: { file: 3, rank: 2 },
        piece: "P",
        color: "w"
      });
      expect(state.waterSquares?.find(
        (water) => water.file === 4 && water.rank === 2
      )?.turnsLeft).toBe(2);
      state.turn = "w";
      state = makeMove(state, {
        from: { file: 2, rank: 1 },
        to: { file: 2, rank: 2 },
        piece: "P",
        color: "w"
      });
      state.turn = "w";
      state = makeMove(state, {
        from: { file: 1, rank: 1 },
        to: { file: 1, rank: 2 },
        piece: "P",
        color: "w"
      });
      expect(state.board[2][4]).toBeNull();
    });

    it("dries source water immediately when its piece moves", () => {
      let state = waterInitialState();
      state = makeMove(state, {
        from: { file: 4, rank: 1 },
        to: { file: 4, rank: 2 },
        piece: "P",
        color: "w"
      });
      state.turn = "w";
      state = makeMove(state, {
        from: { file: 4, rank: 2 },
        to: { file: 4, rank: 3 },
        piece: "P",
        color: "w"
      });
      expect(state.waterSquares).not.toContainEqual(
        expect.objectContaining({ file: 4, rank: 2 })
      );
      expect(state.waterSquares).toContainEqual({ file: 4, rank: 3, turnsLeft: 3 });
    });
  });

  describe("disappearing squares", () => {
    it("removes one deterministic empty square after every three moves", () => {
      const state = disappearingInitialState(42);
      const moves = [
        { from: { file: 4, rank: 1 }, to: { file: 4, rank: 3 }, piece: "P" as const, color: "w" as const },
        { from: { file: 4, rank: 6 }, to: { file: 4, rank: 4 }, piece: "P" as const, color: "b" as const },
        { from: { file: 3, rank: 1 }, to: { file: 3, rank: 3 }, piece: "P" as const, color: "w" as const }
      ];
      const first = makeMove(state, moves[0]);
      const second = makeMove(first, moves[1]);
      expect(first.removedSquares).toHaveLength(0);
      expect(second.removedSquares).toHaveLength(0);
      const next = makeMove(second, moves[2]);
      expect(next.removedSquares).toHaveLength(1);
      expect(next.board[next.removedSquares![0].rank][next.removedSquares![0].file])
        .toBeNull();
      const nextAgain = moves.reduce((current, move) => makeMove(current, move), disappearingInitialState(42));
      expect(nextAgain.removedSquares).toEqual(next.removedSquares);
    });

    it("blocks sliders from entering a disappeared square while knights still move", () => {
      const state = disappearingInitialState(1);
      state.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      state.board[0][4] = { type: "K", color: "w" };
      state.board[7][4] = { type: "K", color: "b" };
      state.board[0][0] = { type: "R", color: "w" };
      state.board[0][1] = { type: "N", color: "w" };
      state.removedSquares = [{ file: 2, rank: 0 }];
      expect(legalMovesFrom(state, { file: 0, rank: 0 })
        .some((move) => move.to.file === 3 && move.to.rank === 0)).toBe(false);
      expect(legalMovesFrom(state, { file: 1, rank: 0 })
        .some((move) => move.to.file === 2 && move.to.rank === 2)).toBe(true);
    });

    it("optionally lets sliders cross, but not land on, removed squares", () => {
      const state = disappearingInitialState(1, true);
      state.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      state.board[0][0] = { type: "R", color: "w" };
      state.board[0][7] = { type: "K", color: "w" };
      state.board[7][7] = { type: "K", color: "b" };
      state.removedSquares = [{ file: 2, rank: 0 }];
      const moves = legalMovesFrom(state, { file: 0, rank: 0 });
      expect(moves.some((move) => move.to.file === 2 && move.to.rank === 0)).toBe(false);
      expect(moves.some((move) => move.to.file === 3 && move.to.rank === 0)).toBe(true);
    });

    it("applies the crossing option when detecting checks", () => {
      const state = disappearingInitialState(1, true);
      state.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      state.board[0][0] = { type: "R", color: "b" };
      state.board[0][3] = { type: "K", color: "w" };
      state.board[7][7] = { type: "K", color: "b" };
      state.removedSquares = [{ file: 2, rank: 0 }];
      expect(inCheck(state, "w")).toBe(true);
      state.passRemovedSquares = false;
      expect(inCheck(state, "w")).toBe(false);
    });
  });

  describe("four-player chess", () => {
    it("eliminates only the player who times out in check", () => {
      const state = fourPlayerInitialState();
      state.board = Array.from({ length: 14 }, () => Array(14).fill(null));
      state.board[0][7] = { type: "K", color: "w" };
      state.board[6][0] = { type: "K", color: "u" };
      state.board[13][7] = { type: "K", color: "b" };
      state.board[6][13] = { type: "K", color: "r" };
      state.board[7][7] = { type: "R", color: "b" };
      const next = forfeitMove(state);
      expect(next.eliminatedColors).toContain("w");
      expect(next.turn).toBe("u");
      expect(gameResult(next).kind).toBe("ongoing");
    });

    it("eliminates a player whose king is captured and skips that turn", () => {
      const state = fourPlayerInitialState();
      state.board = Array.from({ length: 14 }, () => Array(14).fill(null));
      state.board[0][7] = { type: "K", color: "w" };
      state.board[6][2] = { type: "K", color: "u" };
      state.board[13][7] = { type: "K", color: "b" };
      state.board[6][13] = { type: "K", color: "r" };
      state.board[4][2] = { type: "R", color: "w" };
      const move = legalMovesFrom(state, { file: 2, rank: 4 }).find(
        (candidate) => candidate.to.file === 2 && candidate.to.rank === 6
      );
      expect(move).toBeDefined();
      const next = makeMove(state, move!);
      expect(next.eliminatedColors).toContain("u");
      expect(next.turn).toBe("b");

      state.eliminatedColors = ["b", "r"];
      const final = makeMove(state, move!);
      expect(gameResult(final)).toEqual({ kind: "checkmate", winner: "w" });
    });

    it("starts four armies on a 14x14 cross board", () => {
      const state = fourPlayerInitialState();
      expect(state.board).toHaveLength(14);
      expect(state.activeSquares?.[0][0]).toBe(false);
      expect(state.activeSquares?.[5][5]).toBe(true);
      for (const color of ["w", "b", "r", "u"] as const) {
        expect(state.board.flat().filter(
          (piece) => piece?.color === color && piece.type === "K"
        )).toHaveLength(1);
      }
    });

    it("rotates clockwise and supports sideways pawn directions", () => {
      const state = fourPlayerInitialState();
      const whiteMove = legalMovesFrom(state, { file: 7, rank: 1 })
        .find((move) => move.to.rank === 3);
      expect(whiteMove).toBeDefined();
      const next = makeMove(state, whiteMove!);
      expect(next.turn).toBe("u");

      next.turn = "u";
      const blueMove = legalMovesFrom(next, { file: 1, rank: 7 })
        .find((move) => move.to.file === 3);
      expect(blueMove).toBeDefined();
      const afterBlue = makeMove(next, blueMove!);
      expect(afterBlue.turn).toBe("b");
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


describe("Antichess compulsory captures", () => {
  it("allows only the bishop to capture after 1. d4 Nh6, then lets Santa move", () => {
    let state = initialState();
    state.variant = "antichess";
    const d4 = legalMovesFrom(state, { file: 3, rank: 1 }).find((move) => move.to.rank === 3)!;
    state = makeMove(state, d4);
    const nh6 = legalMovesFrom(state, { file: 6, rank: 7 }).find((move) => move.to.file === 7 && move.to.rank === 5)!;
    state = makeMove(state, nh6);
    const moves = allLegalMoves(state);
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ from: { file: 2, rank: 0 }, to: { file: 7, rank: 5 }, captured: "N" });
    expect(legalMovesFrom(state, { file: 2, rank: 0 })).toEqual(moves);
    expect(legalMovesFrom(state, { file: 4, rank: 1 })).toEqual([]);
    state = makeMove(state, moves[0]);
    expect(state.turn).toBe("b");
    expect(gameResult(state).kind).toBe("ongoing");
    expect(allLegalMoves(state).length).toBeGreaterThan(0);
  });
});


describe("Santa Chess", () => {
  it("helps the player get checkmated on level 1 but avoids checkmating them on level 5", async () => {
    const state = parseFEN("8/8/8/8/8/5kq1/8/7K b - - 0 1");
    const easy = await chooseBotMove(state, 1, { santa: true, seed: 1 });
    expect(santaGameResult(makeMove(state, easy!))).toEqual({ kind: "checkmate", winner: "w" });
    const hard = await chooseBotMove(state, 5, { santa: true, seed: 1 });
    expect(santaGameResult(makeMove(state, hard!))).not.toEqual({ kind: "checkmate", winner: "w" });
  });
  it("offers a legal present when possible", async () => {
    const initial = initialState();
    const state = makeMove(initial, legalMovesFrom(initial, { file: 3, rank: 1 }).find((move) => move.to.rank === 3)!);
    const move = await chooseBotMove(state, 3, { santa: true, seed: 1 });
    expect(allLegalMoves(state)).toContainEqual(move);
    expect(allLegalMoves(makeMove(state, move!)).some((reply) => reply.captured)).toBe(true);
  });
  it("makes presents optional after 1. d4 Nh6", () => {
    let state = initialState();
    state = makeMove(state, legalMovesFrom(state, { file: 3, rank: 1 }).find((move) => move.to.rank === 3)!);
    state = makeMove(state, legalMovesFrom(state, { file: 6, rank: 7 }).find((move) => move.to.file === 7 && move.to.rank === 5)!);
    expect(legalMovesFrom(state, { file: 2, rank: 0 }).some((move) => move.captured === "N")).toBe(true);
    expect(legalMovesFrom(state, { file: 4, rank: 1 }).some((move) => !move.captured)).toBe(true);
    expect(santaGameResult(state).kind).toBe("ongoing");
  });

  it("requires the player to escape check", () => {
    const state = parseFEN("k3r3/8/8/8/8/8/P7/4K3 w - - 0 1");
    expect(inCheck(state, "w")).toBe(true);
    expect(legalMovesFrom(state, { file: 0, rank: 1 })).toEqual([]);
    expect(santaGameResult(state).kind).toBe("ongoing");
  });

  it("awards the win to the checkmated player and keeps stalemate a draw", () => {
    expect(santaGameResult(parseFEN("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1"))).toEqual({ kind: "checkmate", winner: "b" });
    expect(santaGameResult(parseFEN("8/8/8/8/8/6k1/6q1/7K w - - 0 1"))).toEqual({ kind: "checkmate", winner: "w" });
    expect(santaGameResult(parseFEN("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"))).toEqual({ kind: "stalemate" });
  });
});


describe("Extreme Chess", () => {
  function extremeFen(fen: string) {
    const state = parseFEN(fen);
    state.variant = "extreme";
    return state;
  }

  it("starts with normal pieces, legal moves, and four-square pawn jumps for both sides", () => {
    const state = extremeInitialState();
    expect(inCheck(state, "w")).toBe(false);
    expect(inCheck(state, "b")).toBe(false);
    expect(legalMovesFrom(state, { file: 3, rank: 1 }).map((move) => move.to.rank)).toEqual([2, 3, 4, 5]);
    expect(legalMovesFrom({ ...state, turn: "b" }, { file: 3, rank: 6 }).map((move) => move.to.rank)).toEqual([5, 4, 3, 2]);
    expect(gameResult(state).kind).toBe("ongoing");
  });

  it("lets pawns jump over blockers on the first move but land only on empty forward squares", () => {
    const state = extremeFen("7k/8/8/8/3p4/3P4/3P4/K7 w - - 0 1");
    const moves = legalMovesFrom(state, { file: 3, rank: 1 });
    expect(moves.map((move) => move.to.rank)).toEqual([4, 5]);
    const next = makeMove(state, moves[0]);
    expect(next.board[2][3]?.type).toBe("P");
    expect(next.board[3][3]?.color).toBe("b");
    expect(legalMovesFrom({ ...next, turn: "w" }, { file: 3, rank: 4 }).map((move) => move.to.rank)).toEqual([5]);
  });

  it.each([
    ["R", "7k/8/3p4/3P4/3R4/8/8/K7 w - - 0 1", { file: 3, rank: 6 }, { file: 3, rank: 5 }],
    ["N", "7k/8/3p4/3P4/3N4/8/8/K7 w - - 0 1", { file: 3, rank: 6 }, { file: 3, rank: 5 }],
    ["B", "8/7k/5p2/4P3/8/2B5/8/K7 w - - 0 1", { file: 6, rank: 6 }, { file: 5, rank: 5 }],
    ["Q", "8/7k/5p2/4P3/8/2Q5/8/K7 w - - 0 1", { file: 6, rank: 6 }, { file: 5, rank: 5 }]
  ] as const)("lets the %s jump intervening pieces and capture only on landing", (piece, fen, jumpTo, captureAt) => {
    const state = extremeFen(fen);
    const from = piece === "R" || piece === "N" ? { file: 3, rank: 3 } : { file: 2, rank: 2 };
    const moves = legalMovesFrom(state, from);
    expect(moves).toContainEqual(expect.objectContaining({ to: jumpTo }));
    expect(moves).toContainEqual(expect.objectContaining({ to: captureAt, captured: "P" }));
    const jump = moves.find((move) => move.to.file === jumpTo.file && move.to.rank === jumpTo.rank)!;
    expect(makeMove(state, jump).board[captureAt.rank][captureAt.file]?.color).toBe("b");
    expect(isSquareAttacked(state, jumpTo, "w")).toBe(true);
  });

  it("preserves knight jumps for knights and adds them to queens", () => {
    for (const piece of ["N", "Q"]) {
      const state = extremeFen(`7k/8/8/8/3${piece}4/8/8/K7 w - - 0 1`);
      const target = { file: 5, rank: 4 };
      expect(legalMovesFrom(state, { file: 3, rank: 3 })).toContainEqual(expect.objectContaining({ to: target }));
      expect(isSquareAttacked(state, target, "w")).toBe(true);
    }
  });

  it("lets kings jump one or two squares but forbids landing in check or on friendly pieces", () => {
    const state = extremeFen("7k/8/8/3P4/3K4/8/8/8 w - - 0 1");
    const moves = legalMovesFrom(state, { file: 3, rank: 3 });
    expect(moves).toContainEqual(expect.objectContaining({ to: { file: 3, rank: 5 } }));
    expect(moves).toContainEqual(expect.objectContaining({ to: { file: 2, rank: 3 } }));
    expect(moves).not.toContainEqual(expect.objectContaining({ to: { file: 3, rank: 4 } }));
    expect(moves).not.toContainEqual(expect.objectContaining({ to: { file: 5, rank: 5 } }));
    expect(isSquareAttacked(state, { file: 3, rank: 5 }, "w")).toBe(true);
  });

  it("recognizes checks through blockers, checkmate, and strengthened minor pieces", () => {
    const checked = extremeFen("k3n3/4p3/8/8/8/4P3/8/4K3 w - - 0 1");
    expect(inCheck(checked, "w")).toBe(true);
    expect(legalMovesFrom(checked, { file: 4, rank: 2 })).toEqual([]);
    expect(gameResult(extremeFen("8/8/8/4k3/8/2q5/8/K7 w - - 0 1"))).toEqual({ kind: "checkmate", winner: "b" });
    expect(gameResult(extremeFen("7k/8/8/8/3N4/8/8/K7 w - - 0 1")).kind).toBe("ongoing");
  });

  it("chooses a legal bot move even at the highest level", async () => {
    const state = extremeInitialState();
    const move = await chooseBotMove(state, 20, { seed: 1, allowExternal: false });
    expect(allLegalMoves(state)).toContainEqual(move);
    expect(inCheck(makeMove(state, move!), "w")).toBe(false);
  });
});


describe("Custom boards for Santa and Extreme Chess", () => {
  const activeSquares = Array.from({ length: 10 }, () => Array(10).fill(true));
  activeSquares[1][0] = false;
  activeSquares[8][0] = false;
  const layout = {
    id: "custom-variant", name: "Wide shaped board", width: 10, height: 10, activeSquares,
    squares: [
      { file: 4, rank: 0, type: "K" as const },
      { file: 0, rank: 0, type: "R" as const },
      { file: 2, rank: 2, type: "P" as const },
      { file: 6, rank: 0, type: "X1" as const, customPieceId: "camel" }
    ],
    customPieces: [{ id: "camel", name: "Camel", def: {
      animal: "camel" as const, label: "Camel", stepDirs: [], slideDirs: [], leapPatterns: [[1, 2]] as [number, number][], maxRange: 1
    } }]
  };

  it("keeps the selected board size, shape, and custom pieces in both modes", () => {
    const santa = customBoardState(layout);
    const extreme = customBoardState(layout, "extreme");
    for (const state of [santa, extreme]) {
      expect(state.board).toHaveLength(10);
      expect(state.board[0]).toHaveLength(10);
      expect(state.activeSquares?.[1][0]).toBe(false);
      expect(state.customPieces?.camel.label).toBe("Camel");
      expect(state.board[9][6]?.customId).toBe("camel");
      expect(inCheck(state, "b")).toBe(false);
      expect(legalMovesFrom(state, { file: 6, rank: 0 })).toContainEqual(expect.objectContaining({ to: { file: 7, rank: 2 } }));
    }
    expect(santaGameResult(santa).kind).toBe("ongoing");
    expect(extreme.variant).toBe("extreme");
    expect(Object.values(extreme.castling)).toEqual([false, false, false, false]);
  });

  it("applies Extreme jumping to shaped boards and lets custom-placed pawns use their first jump", () => {
    const state = customBoardState(layout, "extreme");
    const rookMoves = legalMovesFrom(state, { file: 0, rank: 0 });
    expect(rookMoves).not.toContainEqual(expect.objectContaining({ to: { file: 0, rank: 1 } }));
    expect(rookMoves).toContainEqual(expect.objectContaining({ to: { file: 0, rank: 3 } }));
    expect(isSquareAttacked(state, { file: 0, rank: 3 }, "w")).toBe(true);
    const pawn = legalMovesFrom(state, { file: 2, rank: 2 }).find((move) => move.to.rank === 6)!;
    expect(pawn).toBeDefined();
    const next = makeMove(state, pawn);
    expect(legalMovesFrom({ ...next, turn: "w" }, { file: 2, rank: 6 })).toEqual([]);
    const shortJump = legalMovesFrom(state, { file: 2, rank: 2 }).find((move) => move.to.rank === 3)!;
    const afterShort = makeMove(state, shortJump);
    expect(legalMovesFrom({ ...afterShort, turn: "w" }, { file: 2, rank: 3 }).map((move) => move.to.rank)).toEqual([4]);
    expect(legalMovesFrom(customBoardState(layout), { file: 2, rank: 2 }).map((move) => move.to.rank)).toEqual([3]);
  });
});


describe("capture feedback", () => {
  it("marks the en passant victim and explosion square instead of the empty landing square", () => {
    const state = parseFEN("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1");
    const move = legalMovesFrom(state, { file: 4, rank: 4 }).find((candidate) => candidate.isEnPassant)!;
    expect(capturedSquareForMove(move)).toEqual({ file: 3, rank: 4 });
    expect(threatenedPieceSquares(state).has("3,4")).toBe(true);
    expect(threatenedPieceSquares(state).has("3,5")).toBe(false);
  });

  it("marks legal threats from all four colors", () => {
    const state = fourPlayerInitialState();
    state.board = state.board.map((row) => row.map(() => null));
    state.board[0][6] = { type: "K", color: "w" };
    state.board[13][6] = { type: "K", color: "b" };
    state.board[6][0] = { type: "K", color: "u" };
    state.board[6][13] = { type: "K", color: "r" };
    state.board[5][5] = { type: "R", color: "u" };
    state.board[5][7] = { type: "N", color: "r" };
    expect(threatenedPieceSquares(state).has("7,5")).toBe(true);
  });
});
