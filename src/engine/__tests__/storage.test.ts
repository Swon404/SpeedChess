import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getPerformanceSummary,
  load,
  loadActiveSession,
  loadNewGameSetup,
  recordResult,
  saveNewGameSetup,
  saveActiveSession,
  updateSettings,
  type NewGameSetup,
  type Store
} from "../storage";
import { customBoardState, disappearingInitialState, extremeInitialState, fourPlayerInitialState, initialState, medusaInitialState } from "../board";

import { legalMovesFrom, makeMove } from "../rules";

function installStorage(raw?: string) {
  const values = new Map<string, string>();
  if (raw !== undefined) values.set("speedchess.v1", raw);
  const localStorageMock = {
    getItem(key: string) {
      return values.has(key) ? values.get(key)! : null;
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
    removeItem(key: string) {
      values.delete(key);
    }
  };
  Object.defineProperty(globalThis, "localStorage", {
    value: localStorageMock,
    configurable: true,
    writable: true
  });
}

function makeStore(): Store {
  return {
    profiles: [{
      id: "p1",
      name: "Stew",
      createdAt: 1,
      stats: {
        wins: 0,
        losses: 0,
        draws: 0,
        rating: 800,
        byBotLevel: {},
        puzzlesSolved: 0,
        streak: 0,
        badges: [],
        puzzleProgress: {},
        totalStars: 0,
        performanceHistory: []
      }
    }],
    settings: {
      activeProfileId: "p1",
      timerSeconds: 30,
      animationSpeed: "slow",
      rotateBlackPiecesFixedBoard: false,
      theme: "neon",
      pieceSet: "neon",
      sound: true,
      haptics: true,
      autoFlip: true,
      showThreats: false,
      showMoveRatingPopup: true,
      explodeOnCapture: false,
      portalCreatorDefault: "N",
      portalOpponentDefault: "bot",
      portalMaxDefault: 2,
      savedCustomPieces: [],
      savedBoardLayouts: [],
      savedCustomGames: []
    },
    savedGames: {}
  };
}

afterEach(() => {
  // @ts-expect-error test cleanup
  delete globalThis.localStorage;
});

describe("New Game setup", () => {
  it("remembers every setup choice", () => {
    installStorage();
    const setup: NewGameSetup = {
      kind: "four-player",
      level: 8,
      timer: 47,
      whiteName: "White",
      blackName: "Black",
      redName: "Red",
      blueName: "Blue",
      variantOpponent: "two-player",
      passRemovedSquares: true,
      fourBots: { w: true, b: false, r: true, u: false },
      portalCreator: "Q",
      portalOpponentKind: "two-player",
      portalMax: 3,
      customGameId: "board-1",
      customOpponent: "two-player"
    };
    saveNewGameSetup(setup);
    expect(loadNewGameSetup()).toEqual(setup);
  });

  it("ignores invalid fields while restoring valid ones", () => {
    installStorage();
    localStorage.setItem("speedchess.v1.new-game-setup", JSON.stringify({
      kind: "unknown", level: 21, timer: -1, whiteName: "Player",
      passRemovedSquares: true, fourBots: { w: true }, portalCreator: "P",
      portalMax: 4, customGameId: null
    }));
    expect(loadNewGameSetup()).toEqual({
      whiteName: "Player", passRemovedSquares: true, customGameId: null
    });
  });

  it("falls back when there is no setup or the saved JSON is malformed", () => {
    installStorage();
    expect(loadNewGameSetup()).toEqual({});
    localStorage.setItem("speedchess.v1.new-game-setup", "{");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(loadNewGameSetup()).toEqual({});
      expect(error).toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });
});

describe("storage performance history", () => {
  it("loads older profiles with default performance fields", () => {
    installStorage(JSON.stringify({
      profiles: [{
        id: "p1",
        name: "Old Profile",
        createdAt: 1,
        stats: {
          wins: 2,
          losses: 1,
          draws: 3,
          rating: 840,
          byBotLevel: {},
          puzzlesSolved: 0,
          streak: 1,
          badges: []
        }
      }],
      settings: {},
      savedGames: {}
    }));

    const store = load();
    expect(store.profiles[0].stats.totalStars).toBe(0);
    expect(store.profiles[0].stats.performanceHistory).toEqual([]);
  });

  it("loads custom timer values and replaces invalid settings", () => {
    installStorage(JSON.stringify({
      profiles: [],
      settings: { timerSeconds: 45 },
      savedGames: {}
    }));
    expect(load().settings.timerSeconds).toBe(45);

    installStorage(JSON.stringify({
      profiles: [],
      settings: { timerSeconds: -5 },
      savedGames: {}
    }));
    expect(load().settings.timerSeconds).toBe(0);
  });

  it("loads a valid shaped custom game mask", () => {
    const activeSquares = Array.from({ length: 8 }, () => Array(8).fill(true));
    activeSquares[3][3] = false;
    installStorage(JSON.stringify({
      profiles: [],
      settings: {
        savedCustomGames: [{
          id: "shape-1",
          name: "Cross",
          width: 8,
          height: 8,
          squares: [{ rank: 0, file: 4, type: "K" }],
          activeSquares
        }]
      },
      savedGames: {}
    }));
    expect(load().settings.savedCustomGames[0].activeSquares?.[3][3]).toBe(false);
  });

  it("records stars and summarizes overall, weekly, and monthly ratings", () => {
    installStorage();
    const now = Date.UTC(2026, 4, 12);
    const store = makeStore();

    recordResult(store, "p1", { kind: "bot", level: 3 }, "win", {
      playedAt: now,
      stars: 5,
      score: 96,
      moveGrades: [5, 4, 5]
    });
    recordResult(store, "p1", { kind: "human" }, "draw", {
      playedAt: now - 8 * 24 * 60 * 60 * 1000,
      stars: 2,
      score: 61,
      moveGrades: [2, 3, 1]
    });
    recordResult(store, "p1", { kind: "human" }, "loss", {
      playedAt: now - 40 * 24 * 60 * 60 * 1000,
      stars: 1,
      score: 28,
      moveGrades: [1, 0, 2]
    });
    recordResult(store, "p1", { kind: "bot", level: 12 }, "win", {
      playedAt: now - 2 * 24 * 60 * 60 * 1000,
      stars: 3,
      score: 70,
      moveGrades: [3, 3, 4]
    });

    const stats = store.profiles[0].stats;
    const all = getPerformanceSummary(stats, "all", now);
    const human = getPerformanceSummary(stats, "human", now);
    const bot = getPerformanceSummary(stats, "bot", now);

    expect(stats.totalStars).toBe(11);
    expect(all.overall.games).toBe(4);
    expect(all.overall.rating).toBe(63);
    expect(all.last7Days.games).toBe(2);
    expect(all.last7Days.rating).toBe(80);
    expect(all.last30Days.games).toBe(3);
    expect(all.last30Days.rating).toBe(74);
    expect(all.last30Days.stars).toBe(10);
    expect(human.overall.games).toBe(2);
    expect(human.last7Days.games).toBe(0);
    expect(human.last30Days.games).toBe(1);
    expect(human.last30Days.rating).toBe(61);
    expect(bot.overall.games).toBe(2);
    expect(bot.overall.rating).toBe(80);
  });
});

describe("active session recovery", () => {
  it("restores variant options and Medusa identities", () => {
    installStorage();
    const state = medusaInitialState();
    state.stoneSquares = [{ file: 2, rank: 2, piece: { type: "Q", color: "b" } }];
    localStorage.setItem("speedchess.v1.active", JSON.stringify({
      mode: { kind: "medusa", level: 2, opponent: "two-player" },
      players: { w: "White", b: "Black" }, stack: [state], timeLeft: null, savedAt: 123
    }));
    const restored = loadActiveSession();
    expect(restored?.mode).toEqual({ kind: "medusa", level: 2, opponent: "two-player" });
    expect(restored?.stack[0].board[0][1]?.medusaHome).toEqual({ file: 1, rank: 0 });
    expect(restored?.stack[0].stoneSquares?.[0].piece?.type).toBe("Q");
  });

  it("restores disappearing-square and four-player bot settings", () => {
    installStorage();
    const state = disappearingInitialState(42, true);
    localStorage.setItem("speedchess.v1.active", JSON.stringify({
      mode: { kind: "disappearing", level: 1, opponent: "two-player", passRemovedSquares: true },
      players: { w: "White", b: "Black" }, stack: [state], timeLeft: null, savedAt: 123
    }));
    expect(loadActiveSession()?.stack[0].passRemovedSquares).toBe(true);
    localStorage.setItem("speedchess.v1.active", JSON.stringify({
      mode: { kind: "four-player", bots: { w: 1, u: 1, b: 2, r: 3 } },
      players: { w: "White", b: "Black", u: "Blue", r: "Red" }, stack: [fourPlayerInitialState()], timeLeft: null, savedAt: 123
    }));
    expect(loadActiveSession()?.mode).toEqual({ kind: "four-player", bots: { w: 1, u: 1, b: 2, r: 3 } });
  });

  it("migrates older game states with missing runtime arrays", () => {
    installStorage();
    const state = initialState() as typeof initialState extends () => infer T ? T : never;
    const legacyState = { ...state, forfeits: undefined, positionKeys: undefined };
    localStorage.setItem("speedchess.v1.active", JSON.stringify({
      mode: { kind: "two-player" },
      players: { w: "White", b: "Black" },
      stack: [legacyState],
      timeLeft: 12,
      savedAt: 123
    }));

    const session = loadActiveSession();
    expect(session?.stack[0].forfeits).toEqual([]);
    expect(session?.stack[0].positionKeys).toEqual([]);
    expect(session?.timeLeft).toBe(12);
  });

  it("discards malformed saved games instead of crashing startup", () => {
    installStorage();
    localStorage.setItem("speedchess.v1.active", JSON.stringify({
      mode: { kind: "two-player" },
      players: { w: "White", b: "Black" },
      stack: [{ board: [], turn: "w" }],
      timeLeft: null,
      savedAt: 123
    }));

    expect(loadActiveSession()).toBeNull();
    expect(localStorage.getItem("speedchess.v1.active")).toBeNull();
  });
});

it("restores the legal moves of an old Santa Chess session as normal chess", () => {
  installStorage();
  const initial = initialState();
  initial.variant = "antichess";
  const first = makeMove(initial, legalMovesFrom(initial, { file: 3, rank: 1 }).find((move) => move.to.rank === 3)!);
  const second = makeMove(first, legalMovesFrom(first, { file: 6, rank: 7 }).find((move) => move.to.file === 7 && move.to.rank === 5)!);
  saveActiveSession({ mode: { kind: "santa", level: 1 }, players: { w: "Player", b: "Santa" }, stack: [initial, first, second], timeLeft: 10, savedAt: 1 });
  const restored = loadActiveSession()!;
  expect(restored.mode.kind).toBe("santa");
  expect(restored.timeLeft).toBeNull();
  expect(restored.stack).toHaveLength(3);
  expect(restored.stack[2].variant).toBeUndefined();
  expect(restored.stack[2].board).toEqual(second.board);
  expect(legalMovesFrom(restored.stack[2], { file: 4, rank: 1 }).length).toBeGreaterThan(0);
});


it("restores an Extreme Chess setup and active game", () => {
  installStorage();
  saveNewGameSetup({
    kind: "extreme", level: 8, timer: 30, whiteName: "Player", blackName: "Bot", redName: "", blueName: "",
    variantOpponent: "bot", passRemovedSquares: false, fourBots: { w: false, b: false, r: false, u: false },
    portalCreator: "N", portalOpponentKind: "bot", portalMax: 2, customGameId: null, customOpponent: "bot"
  });
  expect(loadNewGameSetup()).toMatchObject({ kind: "extreme", level: 8 });
  const state = extremeInitialState();
  saveActiveSession({ mode: { kind: "extreme", level: 8, opponent: "bot" }, players: { w: "Player", b: "Bot" }, stack: [state], timeLeft: null, savedAt: 1 });
  const restored = loadActiveSession();
  expect(restored?.mode).toEqual({ kind: "extreme", level: 8, opponent: "bot" });
  expect(restored?.stack[0].variant).toBe("extreme");
  expect(legalMovesFrom(restored!.stack[0], { file: 3, rank: 1 })).toHaveLength(4);
});


it.each(["santa", "extreme"] as const)("resumes a custom %s board with its layout and rules", (kind) => {
  installStorage();
  const layout = { id: "larger", name: "Larger board", width: 10, height: 10, squares: [
    { file: 4, rank: 0, type: "K" as const }, { file: 0, rank: 0, type: "R" as const }
  ] };
  const initial = customBoardState(layout, kind === "extreme" ? "extreme" : undefined);
  const mode = kind === "extreme" ? { kind, level: 5, opponent: "bot" as const } : { kind, level: 1 };
  saveActiveSession({ mode, players: { w: "Player", b: "Bot" }, stack: [initial], customGame: layout, timeLeft: null, savedAt: 1 });
  const restored = loadActiveSession();
  expect(restored?.mode).toEqual(mode);
  expect(restored?.customGame).toMatchObject(layout);
  expect(restored?.stack[0].board).toEqual(initial.board);
  expect(restored?.stack[0].variant).toBe(kind === "extreme" ? "extreme" : undefined);
});


it("persists each game toggle both on and off", () => {
  installStorage();
  const store = makeStore();
  const keys = ["sound", "haptics", "autoFlip", "rotateBlackPiecesFixedBoard", "showThreats", "showMoveRatingPopup", "explodeOnCapture"] as const;
  for (const value of [true, false]) {
    updateSettings(store, Object.fromEntries(keys.map((key) => [key, value])));
    const restored = load();
    for (const key of keys) expect(restored.settings[key]).toBe(value);
  }
});
