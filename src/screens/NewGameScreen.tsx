import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { TimerPicker } from "../components/TimerPicker";
import type { Color, PieceType } from "../engine/board";
import { useGame } from "../GameContext";
import { deleteCustomGame, loadNewGameSetup, saveNewGameSetup, type NewGameKind, type SavedCustomGame } from "../engine/storage";

export function NewGameScreen() {
  const nav = useNavigate();
  const location = useLocation();
  const { newGame, store, updateSetting, addProfile, setActiveProfile, activeProfile, hasCurrentGame, result, state } = useGame();
  const [confirmReplace, setConfirmReplace] = useState(false);

  const [savedSetup] = useState(loadNewGameSetup);
  const incoming = location.state as { customGame?: SavedCustomGame | null; modeKind?: "santa" | "extreme" } | null;
  const [designerGame] = useState(() => incoming?.customGame);
  const [kind, setKind] = useState<NewGameKind>(() => {
    if (incoming?.modeKind) return incoming.modeKind;
    if (designerGame && savedSetup.kind !== "santa" && savedSetup.kind !== "extreme") return "custom";
    return savedSetup.kind ?? "bot";
  });
  const [level, setLevel] = useState<number>(savedSetup.level ?? 1);
  const [timer, setTimer] = useState<number>(savedSetup.timer ?? store.settings.timerSeconds);
  const [timerValid, setTimerValid] = useState(true);
  const [whiteName, setWhiteName] = useState<string>(savedSetup.whiteName ?? activeProfile?.name ?? "");
  const [blackName, setBlackName] = useState<string>(savedSetup.blackName ?? "");
  const [redName, setRedName] = useState<string>(savedSetup.redName ?? "");
  const [blueName, setBlueName] = useState<string>(savedSetup.blueName ?? "");
  const [variantOpponent, setVariantOpponent] = useState<"bot" | "two-player">(savedSetup.variantOpponent ?? "bot");
  const [passRemovedSquares, setPassRemovedSquares] = useState(savedSetup.passRemovedSquares ?? false);
  const [fourBots, setFourBots] = useState<Record<Color, boolean>>(savedSetup.fourBots ?? { w: false, b: false, r: false, u: false });

  // Portal Chess sub-options
  const [portalCreator, setPortalCreator] = useState<PieceType>(savedSetup.portalCreator ?? store.settings.portalCreatorDefault);
  const [portalOpponentKind, setPortalOpponentKind] = useState<"two-player" | "bot">(savedSetup.portalOpponentKind ?? store.settings.portalOpponentDefault);
  const [portalMax, setPortalMax] = useState<1 | 2 | 3>(savedSetup.portalMax ?? store.settings.portalMaxDefault);

  // Custom Game sub-options, including boards saved in previous app versions.
  const savedBoards: SavedCustomGame[] = [
    ...store.settings.savedCustomGames,
    ...store.settings.savedBoardLayouts.filter((layout) => !store.settings.savedCustomGames.some((game) => game.id === layout.id))
  ];
  const [customGame, setCustomGame] = useState<SavedCustomGame | null>(
    () => incoming && "customGame" in incoming ? incoming.customGame ?? null
      : savedBoards.find((game) => game.id === savedSetup.customGameId) ?? null
  );
  const variantBoards = customGame && !savedBoards.some((game) => game.id === customGame.id)
    ? [...savedBoards, customGame] : savedBoards;
  const [customOpponent, setCustomOpponent] = useState<"two-player" | "bot">(savedSetup.customOpponent ?? "bot");

  useEffect(() => {
    saveNewGameSetup({
      kind, level, timer, whiteName, blackName, redName, blueName,
      variantOpponent, passRemovedSquares, fourBots, portalCreator,
      portalOpponentKind, portalMax, customGameId: customGame?.id ?? null, customOpponent
    });
  }, [kind, level, timer, whiteName, blackName, redName, blueName, variantOpponent,
    passRemovedSquares, fourBots, portalCreator, portalOpponentKind, portalMax, customGame, customOpponent]);

  const maxLevel = kind === "santa" ? 5 : kind === "bot" || kind === "extreme" || kind === "antichess" || kind === "double-king" || kind === "medusa" || kind === "lava" || kind === "water" || kind === "disappearing" ? 20 : 10;
  useEffect(() => {
    if (level > maxLevel) setLevel(maxLevel);
  }, [level, maxLevel]);

  const ensureProfile = (name: string): string => {
    const trimmed = name.trim();
    if (!trimmed) return "";
    const existing = store.profiles.find(
      (p) => p.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) return existing.name;
    const created = addProfile(trimmed);
    return created.name;
  };

  const handleDeleteCustomGame = (id: string) => {
    const updated = { ...store, settings: { ...store.settings } };
    deleteCustomGame(updated, id);
    updateSetting("savedCustomGames", updated.settings.savedCustomGames);
    if (customGame?.id === id) setCustomGame(null);
  };

  const start = () => {
    if (!timerValid && kind !== "santa") return;
    if (kind === "custom" && !customGame) {
      alert("Please design or select a custom game first.");
      return;
    }
    if (hasCurrentGame && result.kind === "ongoing" && state.history.length > 0) {
      setConfirmReplace(true);
      return;
    }
    startNewGame(false);
  };

  const startNewGame = (replaceConfirmed: boolean) => {
    setConfirmReplace(false);
    const launch = (gameMode: Parameters<typeof newGame>[0], names: Parameters<typeof newGame>[1], options?: Parameters<typeof newGame>[2]) => {
      if (newGame(gameMode, names, { ...options, replaceConfirmed })) nav("/play");
    };
    const timerOptions = { timerSeconds: timer };

    if (kind !== "santa") updateSetting("timerSeconds", timer);
    updateSetting("portalCreatorDefault", portalCreator);
    updateSetting("portalOpponentDefault", portalOpponentKind);
    updateSetting("portalMaxDefault", portalMax);

    const w = kind === "four-player" && fourBots.w ? `White Bot Lv ${level}` : ensureProfile(whiteName || "Player 1");
    const wProf = store.profiles.find((p) => p.name.toLowerCase() === w.toLowerCase());
    if (wProf) setActiveProfile(wProf.id);

    if (kind === "two-player") {
      const b = ensureProfile(blackName || "Player 2");
      launch({ kind: "two-player" }, { w, b }, timerOptions);
    } else if (kind === "bot") {
      launch({ kind: "bot", level }, { w, b: `Bot Lv ${level}` }, timerOptions);
    } else if (kind === "santa") {
      launch({ kind: "santa", level: Math.min(level, 5) }, { w, b: "Santa" }, { customGame });
    } else if (kind === "extreme") {
      launch({ kind: "extreme", level, opponent: variantOpponent }, { w, b: variantOpponent === "bot" ? `Bot Lv ${level}` : ensureProfile(blackName || "Player 2") }, { ...timerOptions, customGame });
    } else if (kind === "antichess") {
      launch({ kind: "antichess", level, opponent: variantOpponent }, { w, b: variantOpponent === "bot" ? `Bot Lv ${level}` : ensureProfile(blackName || "Player 2") }, timerOptions);
    } else if (kind === "double-king") {
      launch({ kind: "double-king", level, opponent: variantOpponent }, { w, b: variantOpponent === "bot" ? `Bot Lv ${level}` : ensureProfile(blackName || "Player 2") }, timerOptions);
    } else if (kind === "medusa") {
      launch({ kind: "medusa", level, opponent: variantOpponent }, { w, b: variantOpponent === "bot" ? `Bot Lv ${level}` : ensureProfile(blackName || "Player 2") }, timerOptions);
    } else if (kind === "lava") {
      launch({ kind: "lava", level, opponent: variantOpponent }, { w, b: variantOpponent === "bot" ? `Bot Lv ${level}` : ensureProfile(blackName || "Player 2") }, timerOptions);
    } else if (kind === "water") {
      launch({ kind: "water", level, opponent: variantOpponent }, { w, b: variantOpponent === "bot" ? `Bot Lv ${level}` : ensureProfile(blackName || "Player 2") }, timerOptions);
    } else if (kind === "disappearing") {
      launch({ kind: "disappearing", level, opponent: variantOpponent, passRemovedSquares }, { w, b: variantOpponent === "bot" ? `Bot Lv ${level}` : ensureProfile(blackName || "Player 2") }, timerOptions);
    } else if (kind === "four-player") {
      const b = fourBots.b ? `Black Bot Lv ${level}` : ensureProfile(blackName || "Black");
      const r = fourBots.r ? `Red Bot Lv ${level}` : ensureProfile(redName || "Red");
      const u = fourBots.u ? `Blue Bot Lv ${level}` : ensureProfile(blueName || "Blue");
      const bots: Partial<Record<Color, number>> = {};
      for (const color of ["w", "u", "b", "r"] as const) if (fourBots[color]) bots[color] = level;
      launch({ kind: "four-player", bots }, { w, b, r, u }, timerOptions);
    } else if (kind === "portal") {
      if (portalOpponentKind === "two-player") {
        const b = ensureProfile(blackName || "Player 2");
        launch({ kind: "portal", opponent: "two-player", creator: portalCreator, portalMax }, { w, b }, timerOptions);
      } else {
        launch({ kind: "portal", opponent: { kind: "bot", level }, creator: portalCreator, portalMax }, { w, b: `Bot Lv ${level}` }, timerOptions);
      }
    } else {
      // Custom Game mode
      if (!customGame) { alert("Please design or select a custom game first."); return; }
      const hasCustomPieces = Boolean(customGame.customPieceDef || customGame.customPieces?.length);
      const customPiece = customGame.customPieceDef ?? customGame.customPieces?.[0]?.def;
      if (!hasCustomPieces) {
        // No custom piece — start as normal bot/two-player with custom layout
        if (customOpponent === "two-player") {
          const b = ensureProfile(blackName || "Player 2");
          launch({ kind: "two-player" }, { w, b }, { customGame, ...timerOptions });
        } else {
          launch({ kind: "bot", level }, { w, b: `Bot Lv ${level}` }, { customGame, ...timerOptions });
        }
      } else {
        if (customOpponent === "two-player") {
          const b = ensureProfile(blackName || "Player 2");
          launch({ kind: "custom", customPiece, opponent: "two-player" }, { w, b }, { customGame, ...timerOptions });
        } else {
          launch({ kind: "custom", customPiece, opponent: { kind: "bot", level } }, { w, b: `Bot Lv ${level}` }, { customGame, ...timerOptions });
        }
      }
    }
  };

  const isVariant = kind === "extreme" || kind === "antichess" || kind === "double-king" || kind === "medusa" || kind === "lava" || kind === "water" || kind === "disappearing";
  const showBlackName =
    kind === "two-player" ||
    (isVariant && variantOpponent === "two-player") ||
    (kind === "portal" && portalOpponentKind === "two-player") ||
    (kind === "custom" && customOpponent === "two-player");
  const showLevel =
    kind === "santa" || kind === "bot" ||
    (isVariant && variantOpponent === "bot") ||
    (kind === "four-player" && Object.values(fourBots).some(Boolean)) ||
    (kind === "portal" && portalOpponentKind === "bot") ||
    (kind === "custom" && customOpponent === "bot");

  return (
    <main className="screen setup-screen">
      <div className="topbar new-game-topbar">
        <Link to="/">&#8592; Home</Link>
        {hasCurrentGame && <Link to="/play">Return to current game</Link>}
        <Link to="/settings">&#9881; Settings</Link>
      </div>
      <header className="setup-header">
        <h1>New Game</h1>
        <p>Choose a mode, players, difficulty, and timer.</p>
      </header>

      {/* Mode selector */}
      <fieldset className="setup-section">
        <legend>Mode</legend>
        <div className="mode-card-grid">
          {([
            ["bot", "Play the bot", "Play against a selected difficulty"],
            ["santa", "🎅 Santa Chess", "Santa offers presents. Get checkmated before he does!"],
            ["extreme", "Extreme Chess", "Jump over pieces with supercharged movement"],
            ["antichess", "Antichess", "Lose every piece to win"],
            ["double-king", "Double King", "Defeat both red and blue kings"],
            ["medusa", "Medusa", "Knights turn captured squares to stone"],
            ["lava", "Lava", "Captured squares turn to lava"],
            ["water", "Water Chess", "Move within three turns or disappear"],
            ["disappearing", "Disappearing Squares", "A random square vanishes every three moves"],
            ["four-player", "Four-player", "Clockwise local free-for-all on a 14×14 cross board"],
            ["two-player", "Two players", "Pass-and-play on one device"],
            ["portal", "Portal Chess", "Create and use portals"],
            ["custom", "Custom Game", "Use your designed board"]
          ] as const).map(([value, label, description]) => (
            <label key={value} className={`mode-card${kind === value ? " selected" : ""}`}>
              <input
                type="radio"
                name="game-mode"
                checked={kind === value}
                onChange={() => setKind(value)}
              />
              <strong>{label}</strong>
              <small>{description}</small>
            </label>
          ))}
        </div>
      </fieldset>

      {(kind === "santa" || kind === "extreme") && (
        <fieldset className="setup-section">
          <legend>Board</legend>
          <div className="difficulty">
            <button className={customGame ? "pill" : "pill active"} onClick={() => setCustomGame(null)}>Standard board (8?8)</button>
            {variantBoards.map((board) => (
              <button key={board.id} className={customGame?.id === board.id ? "pill active" : "pill"} onClick={() => setCustomGame(board)}>
                {board.name} ({board.width ?? 8}?{board.height ?? 8})
              </button>
            ))}
          </div>
          <p className="hint">Choose a saved board or design a new one. Custom pieces keep their designed moves.</p>
          <Link to="/board-designer" className="pill">&#9998; Design board</Link>
        </fieldset>
      )}
      {kind === "extreme" && (
        <section className="setup-section">
          <h3>Extreme movement</h3>
          <ul>
            <li>Pawns can jump up to four squares forward on their first move, then move one square as usual.</li>
            <li>Knights combine their normal L-shaped jumps with a rook's straight-line moves.</li>
            <li>Bishops and rooks jump over pieces along their usual lines.</li>
            <li>Queens jump along straight lines, diagonals and knight moves.</li>
            <li>Kings can jump one or two squares in any straight or diagonal direction.</li>
          </ul>
          <p className="hint">Capture only on the landing square. Normal check and checkmate apply, with castling disabled.</p>
        </section>
      )}
      {isVariant && (
        <fieldset className="setup-section">
          <legend>Opponent</legend>
          <label><input type="radio" name="variant-opponent" checked={variantOpponent === "bot"} onChange={() => setVariantOpponent("bot")} /> Play the bot</label>
          <label><input type="radio" name="variant-opponent" checked={variantOpponent === "two-player"} onChange={() => setVariantOpponent("two-player")} /> Two players on this device</label>
        </fieldset>
      )}
      {kind === "disappearing" && (
        <fieldset className="setup-section">
          <legend>Disappeared squares</legend>
          <label><input type="checkbox" checked={passRemovedSquares} onChange={(event) => setPassRemovedSquares(event.target.checked)} /> Sliding pieces can cross disappeared squares</label>
          <p className="hint">No piece can land on a disappeared square.</p>
        </fieldset>
      )}
      {kind === "four-player" && (
        <fieldset className="setup-section">
          <legend>Four-player free-for-all</legend>
          {([
            ["w", "White", whiteName, setWhiteName],
            ["u", "Blue", blueName, setBlueName],
            ["b", "Black", blackName, setBlackName],
            ["r", "Red", redName, setRedName]
          ] as const).map(([color, label, name, setName]) => (
            <div key={color}>
              <label>{label} player
                <select value={fourBots[color] ? "bot" : "human"} onChange={(event) => setFourBots({ ...fourBots, [color]: event.target.value === "bot" })}>
                  <option value="human">Human</option><option value="bot">Bot</option>
                </select>
              </label>
              {!fourBots[color] && <input className="name-input" aria-label={`${label} name`} placeholder={label} value={name} onChange={(event) => setName(event.target.value)} maxLength={24} />}
            </div>
          ))}
          {Object.values(fourBots).every(Boolean) && <p className="hint">All four bots will play automatically.</p>}
        </fieldset>
      )}

      {/* Portal sub-options */}
      {kind === "portal" && (
        <>
          <fieldset className="setup-section">
            <legend>Portal opponent</legend>
            <label><input type="radio" checked={portalOpponentKind === "bot"} onChange={() => setPortalOpponentKind("bot")} /> Play the bot</label>
            <label><input type="radio" checked={portalOpponentKind === "two-player"} onChange={() => setPortalOpponentKind("two-player")} /> Two players</label>
          </fieldset>
          <section>
            <h3>Nominated piece (creates portals)</h3>
            <div className="difficulty">
              {(["Q", "R", "B", "N", "K"] as PieceType[]).map((p) => (
                <button key={p} className={p === portalCreator ? "pill active" : "pill"} onClick={() => setPortalCreator(p)}>
                  {p === "Q" ? "Queen" : p === "R" ? "Rook" : p === "B" ? "Bishop" : p === "N" ? "Knight" : "King"}
                </button>
              ))}
            </div>
          </section>
          <section>
            <h3>Active portals per player</h3>
            <div className="difficulty">
              {([1, 2, 3] as const).map((n) => (
                <button key={n} className={n === portalMax ? "pill active" : "pill"} onClick={() => setPortalMax(n)}>{n}</button>
              ))}
            </div>
          </section>
        </>
      )}

      {/* Custom Game sub-options */}
      {kind === "custom" && (
        <>
          <section>
            <h3>Custom game</h3>
            {store.settings.savedCustomGames.length > 0 ? (
              <div className="difficulty">
                {store.settings.savedCustomGames.map((g) => (
                  <span key={g.id} style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                    <button
                      className={`pill${customGame?.id === g.id ? " active" : ""}`}
                      onClick={() => setCustomGame(g)}
                    >
                      {g.name}
                      {g.customPieceDef || g.customPieces?.length ? " &#127918;" : ""}
                    </button>
                    <button
                      className="pill"
                      style={{ color: "var(--accent-red, #f55)" }}
                      onClick={() => handleDeleteCustomGame(g.id)}
                      aria-label={`Delete ${g.name}`}
                    >
                      &#128465;
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="hint">No saved custom games yet. Design one below!</p>
            )}
            {customGame && (
              <p className="hint">
                Selected: <strong>{customGame.name}</strong>
                {customGame.customPieces?.length
                  ? ` with ${customGame.customPieces.length} custom piece${customGame.customPieces.length === 1 ? "" : "s"}`
                  : customGame.customPieceDef
                    ? ` with custom piece (${customGame.customPieceDef.label})`
                    : ""}
              </p>
            )}
            <div style={{ marginTop: 8 }}>
              <Link to="/board-designer" className="pill">&#9998; Design board</Link>
            </div>
          </section>
          <section>
            <h3>Opponent</h3>
            <label><input type="radio" checked={customOpponent === "bot"} onChange={() => setCustomOpponent("bot")} /> Play the bot</label>
            <label><input type="radio" checked={customOpponent === "two-player"} onChange={() => setCustomOpponent("two-player")} /> Two players</label>
          </section>
        </>
      )}

      {/* White player name */}
      {kind !== "four-player" && <section>
        <h3>&#9817; White player</h3>
        <input
          className="name-input"
          type="text"
          placeholder="Enter name"
          value={whiteName}
          onChange={(e) => setWhiteName(e.target.value)}
          maxLength={24}
        />
        {store.profiles.length > 0 && (
          <div className="difficulty" style={{ marginTop: 6 }}>
            {store.profiles.map((p) => (
              <button key={p.id} className={p.name === whiteName ? "pill active" : "pill"} onClick={() => setWhiteName(p.name)}>{p.name}</button>
            ))}
          </div>
        )}
      </section>}

      {/* Black player name */}
      {showBlackName && (
        <section>
          <h3>&#9823; Black player</h3>
          <input
            className="name-input"
            type="text"
            placeholder="Enter name"
            value={blackName}
            onChange={(e) => setBlackName(e.target.value)}
            maxLength={24}
          />
          {store.profiles.length > 0 && (
            <div className="difficulty" style={{ marginTop: 6 }}>
              {store.profiles.map((p) => (
                <button key={p.id} className={p.name === blackName ? "pill active" : "pill"} onClick={() => setBlackName(p.name)}>{p.name}</button>
              ))}
            </div>
          )}

          <p className="hint">New names are saved as profiles so stats track over time.</p>
        </section>
      )}

      {/* Bot difficulty */}
      {showLevel && (
        <section>
          <h3>{kind === "santa" ? "Santa difficulty" : "Bot difficulty"}</h3>
          {kind === "santa" && <p className="hint">Get checkmated to win. Level 1 helps checkmate you, level 2 sometimes helps, and levels 3-5 make Santa increasingly determined to lose.</p>}
          {kind === "bot" || kind === "extreme" || kind === "antichess" || kind === "double-king" || kind === "medusa" || kind === "lava" || kind === "water" || kind === "disappearing" ? (
            <div className="bot-level-groups">
              <div className="bot-level-group">
                <div className="bot-level-label">Learn</div>
                <div className="bot-level-grid learn-grid">
                  {Array.from({ length: 5 }, (_, i) => i + 1).map((lv) => (
                    <button key={lv} className={lv === level ? "pill active" : "pill"} onClick={() => setLevel(lv)}>{lv}</button>
                  ))}
                </div>
              </div>
              <div className="bot-level-group">
                <div className="bot-level-label">Challenge</div>
                <div className="bot-level-grid challenge-grid">
                  {Array.from({ length: 15 }, (_, i) => i + 6).map((lv) => (
                    <button key={lv} className={lv === level ? "pill active" : "pill"} onClick={() => setLevel(lv)}>{lv}</button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="difficulty">
              {Array.from({ length: maxLevel }, (_, i) => i + 1).map((lv) => (
                <button key={lv} className={lv === level ? "pill active" : "pill"} onClick={() => setLevel(lv)}>{lv}</button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Timer */}
      {kind !== "santa" && <section>
        <h3>Timer per move</h3>
        <TimerPicker
          value={timer}
          onChange={setTimer}
          onValidityChange={setTimerValid}
        />
        <p className="hint">If time runs out, that move is forfeited and the opponent plays.</p>
      </section>}

      <div className={`setup-action-bar${hasCurrentGame ? " has-current-game" : ""}`}>
        {hasCurrentGame && <Link className="setup-return-game" to="/play">Return to current game</Link>}
        <button className="primary" onClick={start} disabled={kind !== "santa" && !timerValid}>Start game</button>
      </div>
      {confirmReplace && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="replace-game-title" aria-describedby="replace-game-detail">
          <div className="modal replace-game-modal">
            <h2 id="replace-game-title">Start a new game?</h2>
            <p id="replace-game-detail">Starting a new game will replace your current game.</p>
            <Link className="setup-return-game" to="/play">Return to current game</Link>
            <button className="primary" onClick={() => startNewGame(true)}>Start new game</button>
            <button onClick={() => setConfirmReplace(false)}>Keep editing setup</button>
          </div>
        </div>
      )}
    </main>
  );
}
