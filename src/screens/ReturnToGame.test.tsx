import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { HomeScreen } from "./HomeScreen";
import { SettingsScreen } from "./SettingsScreen";

vi.mock("../GameContext", () => ({ useGame: () => game }));

const game = {
  hasCurrentGame: false,
  activeProfile: null,
  store: { settings: { timerSeconds: 30 } },
  updateSetting: vi.fn()
};

function render(screen: ReactNode): string {
  return renderToStaticMarkup(<MemoryRouter>{screen}</MemoryRouter>);
}

describe("return to current game", () => {
  it("does not offer a game before one is started", () => {
    game.hasCurrentGame = false;
    expect(render(<HomeScreen />)).not.toContain("Return to current game");
    expect(render(<SettingsScreen />)).not.toContain("Return to game");
  });

  it("links to the current game from Home and Settings", () => {
    game.hasCurrentGame = true;
    expect(render(<HomeScreen />)).toMatch(/href="\/play"[^>]*>▶ Return to current game<\/a>/);
    expect(render(<SettingsScreen />)).toMatch(/href="\/play"[^>]*>▶ Return to game<\/a>/);
  });
});
