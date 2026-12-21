import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { cloneState, lavaInitialState } from "../engine/board";
import { legalMovesFrom } from "../engine/rules";
import { Board } from "./Board";

vi.mock("../GameContext", () => ({ useGame: () => game }));

const state = lavaInitialState();
state.board = Array.from({ length: 8 }, () => Array(8).fill(null));
state.board[0][7] = { type: "K", color: "w" };
state.board[7][7] = { type: "K", color: "b" };
state.board[2][1] = { type: "R", color: "w" };
state.lavaSquares = [{ file: 3, rank: 2 }];

const game = {
  state,
  gameHistory: [state],
  selected: { file: 1, rank: 2 },
  legalFromSelected: legalMovesFrom(state, { file: 1, rank: 2 }),
  result: { kind: "ongoing" },
  store: { settings: { theme: "wood", pieceSet: "classic", animationSpeed: "normal" } },
  mode: { kind: "lava" },
  lastMoveReplayNonce: 0
};

describe("lava board", () => {
  it("renders a vacant lava square without marking it as a legal destination", () => {
    const markup = renderToStaticMarkup(<Board />);
    expect(markup).toMatch(/<button[^>]*class="[^"]*board-lava-square[^"]*"[^>]*aria-label="d3 lava"/);
    expect(markup).not.toMatch(/<button[^>]*class="[^"]*board-lava-square[^"]*legal-move[^"]*"[^>]*aria-label="d3 lava"/);
  });

  it("shows a stone victim as its original piece", () => {
    state.stoneSquares = [{ file: 2, rank: 2, piece: { type: "Q", color: "b" } }];
    const markup = renderToStaticMarkup(<Board />);
    expect(markup).toContain('aria-label="c3 b Q turned to stone"');
    expect(markup).toMatch(/class="stone-piece"[^>]*>[\s\S]*?♛/);
    state.stoneSquares = undefined;
  });

  it("marks the last location of a removed king when reviewing a game", () => {
    const final = cloneState(state);
    final.board[0][7] = null;
    game.state = final;
    game.gameHistory = [state, final];
    game.result.kind = "checkmate";
    const markup = renderToStaticMarkup(<Board />);
    expect(markup).toContain('aria-label="w king last seen here"');
    game.state = state;
    game.gameHistory = [state];
    game.result.kind = "ongoing";
  });
});
