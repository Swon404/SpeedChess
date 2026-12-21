import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { describeGameOutcome, isLocalTwoPlayerMode, triggerHaptics } from "../GameContext";
import { initialState, parseFEN } from "../engine/board";
import { santaGameResult, type GameResult } from "../engine/rules";
import { Controls } from "./Controls";
import { GameOverModal } from "./GameOverModal";

vi.mock("../GameContext", async (importOriginal) => ({
  ...await importOriginal<typeof import("../GameContext")>(),
  useGame: () => game
}));

const players = { w: "Player", b: "Bot", r: "Red Player", u: "Blue Player" };
const game = {
  mode: { kind: "bot", level: 1 } as Parameters<typeof describeGameOutcome>[0],
  result: { kind: "ongoing" } as GameResult,
  players,
  state: initialState(),
  gamePerformance: { w: null, b: null },
  ratedMoves: [],
  speedrunElapsedMs: 0,
  speedrunRank: null,
  queenChaseHits: 0,
  paused: false
};

function renderOutcome() {
  return renderToStaticMarkup(<MemoryRouter><Controls /><GameOverModal /></MemoryRouter>);
}

describe("Game outcome presentation", () => {
  it.each([
    ["w", "You win!", "win"],
    ["b", "You lose!", "loss"]
  ] as const)("highlights checkmate when %s wins against a bot", (winner, title, tone) => {
    game.mode = { kind: "bot", level: 1 };
    game.result = { kind: "checkmate", winner };
    const markup = renderOutcome();
    expect(markup).toContain(`class="modal game-over result-${tone}"`);
    expect(markup).toContain(`<h2 id="game-over-title">${title}</h2>`);
    expect(markup).toContain('<div class="game-over-reason">Checkmate</div>');
    expect(markup).toContain(`class="status result-${tone}">${title} - Checkmate`);
  });

  it("uses reversed checkmate results for Santa Chess", () => {
    const whiteMated = parseFEN("8/8/8/8/8/6k1/6q1/7K w - - 0 1");
    const blackMated = parseFEN("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1");
    const mode = { kind: "santa", level: 1 } as const;
    expect(describeGameOutcome(mode, santaGameResult(whiteMated), { ...players, b: "Santa" })).toMatchObject({ title: "You win!", tone: "win", reason: "Checkmate" });
    expect(describeGameOutcome(mode, santaGameResult(blackMated), { ...players, b: "Santa" })).toMatchObject({ title: "You lose!", tone: "loss", reason: "Checkmate" });
  });

  it("names the winner when both players are human and keeps draws neutral", () => {
    expect(describeGameOutcome({ kind: "extreme", level: 1, opponent: "two-player" }, { kind: "checkmate", winner: "b" }, players)).toMatchObject({ title: "Bot wins!", reason: "Checkmate" });
    expect(describeGameOutcome({ kind: "bot", level: 1 }, { kind: "stalemate" }, players)).toMatchObject({ title: "Draw", tone: "draw", reason: "Stalemate" });
  });

  it("identifies the sole human even when they play a different color", () => {
    const mode = { kind: "four-player", bots: { w: 1, b: 1, u: 1 } } as const;
    expect(describeGameOutcome(mode, { kind: "checkmate", winner: "r" }, players)).toMatchObject({ title: "You win!", tone: "win" });
    expect(describeGameOutcome(mode, { kind: "checkmate", winner: "w" }, players)).toMatchObject({ title: "You lose!", tone: "loss" });
  });
});


it("identifies local two-player variants for both orientation settings", () => {
  expect(isLocalTwoPlayerMode({ kind: "two-player" })).toBe(true);
  expect(isLocalTwoPlayerMode({ kind: "extreme", level: 1, opponent: "two-player" })).toBe(true);
  expect(isLocalTwoPlayerMode({ kind: "portal", opponent: "two-player", creator: "Q" })).toBe(true);
  expect(isLocalTwoPlayerMode({ kind: "extreme", level: 1, opponent: "bot" })).toBe(false);
  expect(isLocalTwoPlayerMode({ kind: "santa", level: 1 })).toBe(false);
});

it("only requests device vibration when enabled", () => {
  const vibrate = vi.fn();
  vi.stubGlobal("navigator", { vibrate });
  try {
    triggerHaptics(false, 20);
    expect(vibrate).not.toHaveBeenCalled();
    triggerHaptics(true, 20);
    expect(vibrate).toHaveBeenCalledWith(20);
  } finally { vi.unstubAllGlobals(); }
});
