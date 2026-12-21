import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { cloneState, initialState, lavaInitialState, parseFEN } from "../engine/board";
import { legalMovesFrom, makeMove } from "../engine/rules";
import { Board } from "./Board";
import { isLocalTwoPlayerMode, type RatedMoveEntry } from "../GameContext";

vi.mock("../GameContext", async (importOriginal) => ({
  ...await importOriginal<typeof import("../GameContext")>(), useGame: () => game
}));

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
  store: { settings: { theme: "wood", pieceSet: "classic", animationSpeed: "normal", showThreats: false, showMoveRatingPopup: true, autoFlip: false, rotateBlackPiecesFixedBoard: false } },
  mode: { kind: "lava", level: 1 } as Parameters<typeof isLocalTwoPlayerMode>[0],
  moveFeedback: null as RatedMoveEntry | null,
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


describe("board settings", () => {
  it("shows threatened pieces only when the threat toggle is enabled", () => {
    game.state = parseFEN("4k3/8/8/8/3q4/8/3R4/4K3 w - - 0 1");
    game.selected = { file: 3, rank: 1 };
    game.legalFromSelected = legalMovesFrom(game.state, game.selected);
    game.store.settings.showThreats = true;
    expect(renderToStaticMarkup(<Board />)).toContain('aria-label="d2 threatened"');
    expect(renderToStaticMarkup(<Board />)).toContain('class="threat-marker"');
    game.store.settings.showThreats = false;
    expect(renderToStaticMarkup(<Board />)).not.toContain('class="threat-marker"');
  });

  it("rotates black pieces in local Extreme Chess only when auto-flip is off", () => {
    game.state = initialState();
    game.mode = { kind: "extreme", level: 1, opponent: "two-player" };
    game.store.settings.rotateBlackPiecesFixedBoard = true;
    game.store.settings.autoFlip = false;
    expect(renderToStaticMarkup(<Board />)).toContain('piece-b piece-face-180');
    game.store.settings.autoFlip = true;
    expect(renderToStaticMarkup(<Board />)).not.toContain('piece-b piece-face-180');
    game.store.settings.autoFlip = false;
    game.mode = { kind: "extreme", level: 1, opponent: "bot" };
    expect(renderToStaticMarkup(<Board />)).not.toContain('piece-b piece-face-180');
  });

  it("hides both the move-rating popup and square badge when the toggle is off", () => {
    const initial = initialState();
    const move = legalMovesFrom(initial, { file: 4, rank: 1 }).find((candidate) => candidate.to.rank === 3)!;
    game.state = makeMove(initial, move);
    game.moveFeedback = { grade: 5, label: "Grandmaster", title: "Grandmaster move", emoji: "!", sound: null, score: 100, loss: 0, color: "w", moveNumber: 1, playerName: "Player", san: "e4" };
    game.store.settings.showMoveRatingPopup = true;
    const enabled = renderToStaticMarkup(<Board />);
    expect(enabled).toContain('class="move-rating-toast');
    expect(enabled).toContain('class="move-rating-badge');
    game.store.settings.showMoveRatingPopup = false;
    const disabled = renderToStaticMarkup(<Board />);
    expect(disabled).not.toContain('class="move-rating-toast');
    expect(disabled).not.toContain('class="move-rating-badge');
  });
});


it("keeps every bot game facing White even when a flipped orientation is requested", () => {
  game.state = initialState();
  game.store.settings.autoFlip = true;
  game.store.settings.rotateBlackPiecesFixedBoard = true;
  const botModes: Parameters<typeof isLocalTwoPlayerMode>[0][] = [
    { kind: "bot", level: 1 },
    { kind: "santa", level: 1 },
    { kind: "extreme", level: 1, opponent: "bot" },
    { kind: "antichess", level: 1 },
    { kind: "portal", opponent: { kind: "bot", level: 1 }, creator: "Q" },
    { kind: "custom", opponent: { kind: "bot", level: 1 } }
  ];
  for (const mode of botModes) {
    game.mode = mode;
    const markup = renderToStaticMarkup(<Board flipped />);
    expect(markup.match(/aria-label="([a-h][1-8])"/)?.[1]).toBe("a8");
    expect(markup).not.toContain("piece-face-180");
    game.store.settings.autoFlip = false;
    expect(renderToStaticMarkup(<Board flipped />)).not.toContain("piece-face-180");
    game.store.settings.autoFlip = true;
  }
  game.mode = { kind: "extreme", level: 1, opponent: "two-player" };
  expect(renderToStaticMarkup(<Board flipped />).match(/aria-label="([a-h][1-8])"/)?.[1]).toBe("h1");
  game.store.settings.autoFlip = false;
  const puzzle = renderToStaticMarkup(<Board puzzleView flipped />);
  expect(puzzle.match(/aria-label="([a-h][1-8])"/)?.[1]).toBe("h1");
  expect(puzzle).not.toContain("piece-face-180");
});
