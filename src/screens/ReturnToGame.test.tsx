import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeScreen } from "./HomeScreen";
import { NewGameScreen } from "./NewGameScreen";
import { SettingsScreen } from "./SettingsScreen";

vi.mock("../GameContext", () => ({ useGame: () => game }));

const savedBoard = { id: "large", name: "My test board", width: 10, height: 10, squares: [] };

const game = {
  hasCurrentGame: false,
  activeProfile: null,
  store: { profiles: [], settings: { timerSeconds: 30, savedCustomGames: [savedBoard], savedBoardLayouts: [], portalCreatorDefault: "N", portalOpponentDefault: "bot", portalMaxDefault: 2 } },
  updateSetting: vi.fn()
};

function render(screen: ReactNode): string {
  return renderToStaticMarkup(<MemoryRouter>{screen}</MemoryRouter>);
}

describe("return to current game", () => {
  beforeEach(() => vi.stubGlobal("localStorage", { getItem: () => null }));
  afterEach(() => vi.unstubAllGlobals());
  it("does not offer a game before one is started", () => {
    game.hasCurrentGame = false;
    expect(render(<HomeScreen />)).not.toContain("Return to current game");
    expect(render(<SettingsScreen />)).not.toContain("Return to game");
    expect(render(<NewGameScreen />)).not.toContain("Return to current game");
  });

  it("links to the current game from Home and Settings", () => {
    game.hasCurrentGame = true;
    expect(render(<HomeScreen />)).toMatch(/href="\/play"[^>]*>▶ Return to current game<\/a>/);
    expect(render(<SettingsScreen />)).toMatch(/href="\/play"[^>]*>▶ Return to game<\/a>/);
  });
});


describe("new game navigation", () => {
  beforeEach(() => vi.stubGlobal("localStorage", { getItem: () => null }));
  afterEach(() => vi.unstubAllGlobals());

  it("provides a direct return link at the top and sticky bottom when a game exists", () => {
    game.hasCurrentGame = true;
    const markup = render(<NewGameScreen />);
    expect(markup.match(/href="\/play"[^>]*>Return to current game<\/a>/g)).toHaveLength(2);
    expect(markup).toContain('class="setup-action-bar has-current-game"');
  });
});

describe("custom variant setup", () => {
  beforeEach(() => vi.stubGlobal("localStorage", { getItem: () => null }));
  afterEach(() => vi.unstubAllGlobals());
  it.each(["santa", "extreme"] as const)("offers a saved board when starting %s", (modeKind) => {
    const markup = renderToStaticMarkup(<MemoryRouter initialEntries={[{ pathname: "/new", state: { modeKind, customGame: savedBoard } }]}><NewGameScreen /></MemoryRouter>);
    expect(markup).toContain("Standard board (8?8)");
    expect(markup).toMatch(/class="pill active"[^>]*>My test board/);
    expect(markup).toContain("Design board");
  });
});
