import { Link, useNavigate } from "react-router-dom";
import { TimerPicker } from "../components/TimerPicker";
import { triggerHaptics, useGame } from "../GameContext";
import { playSound } from "../engine/sound";

export function SettingsScreen() {
  const nav = useNavigate();
  const { store, updateSetting, hasCurrentGame } = useGame();
  const s = store.settings;
  const vibrationSupported = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

  const goBack = () => {
    if (window.history.length > 1) nav(-1);
    else nav("/");
  };

  return (
    <main className="screen setup-screen settings-screen">
      <div className="topbar">
        <a
          href="#"
          onClick={(e) => {
            e.preventDefault();
            goBack();
          }}
        >
          ← Back
        </a>
        <Link to="/">⌂ Home</Link>
        {hasCurrentGame && <Link to="/play">▶ Return to game</Link>}
      </div>
      <header className="setup-header">
        <h1>⚙ Settings</h1>
        <p>Personalize controls, sound, appearance, and game defaults.</p>
      </header>

      <section>
        <h3>Timer per move (default)</h3>
        <TimerPicker
          value={s.timerSeconds}
          onChange={(seconds) => updateSetting("timerSeconds", seconds)}
        />
      </section>

      <section>
        <h3>Move animation speed</h3>
        <div className="difficulty">
          {([
            { key: "normal" as const, label: "Normal" },
            { key: "slow" as const, label: "Slow" },
            { key: "very-slow" as const, label: "Very Slow" }
          ]).map((v) => (
            <button
              key={v.key}
              aria-pressed={v.key === s.animationSpeed}
              className={v.key === s.animationSpeed ? "pill active" : "pill"}
              onClick={() => updateSetting("animationSpeed", v.key)}
            >
              {v.label}
            </button>
          ))}
        </div>
        <p className="hint">Slow or Very Slow is easier to follow on smaller screens.</p>
      </section>

      <section>
        <h3>Board theme</h3>
        <div className="difficulty">
          {(["wood", "blue", "green", "neon"] as const).map((t) => (
            <button key={t}
              aria-pressed={t === s.theme}
              className={t === s.theme ? "pill active" : "pill"}
              onClick={() => updateSetting("theme", t)}>{t}</button>
          ))}
        </div>
      </section>

      <section>
        <h3>Piece set</h3>
        <div className="difficulty">
          {([
            { key: "classic" as const, label: "Classic" },
            { key: "modern" as const, label: "Modern" },
            { key: "neon" as const, label: "Neon" }
          ]).map((t) => (
            <button key={t.key}
              aria-pressed={t.key === s.pieceSet}
              className={t.key === s.pieceSet ? "pill active" : "pill"}
              onClick={() => updateSetting("pieceSet", t.key)}>{t.label}</button>
          ))}
        </div>
        <p className="hint">Classic = Unicode ♚ · Modern = crisp SVG · Neon = glow</p>
      </section>

      <section>
        <h3>Toggles</h3>
        <label><input type="checkbox" checked={s.sound} onChange={(e) => { updateSetting("sound", e.target.checked); if (e.target.checked) playSound("move"); }} /> Sound effects</label>
        <button type="button" className="pill" disabled={!s.sound} onClick={() => playSound("move", s.sound)}>Test sound</button>
        <label><input type="checkbox" checked={s.haptics} onChange={(e) => { updateSetting("haptics", e.target.checked); if (e.target.checked) triggerHaptics(true, 45); else triggerHaptics(true, 0); }} /> Vibration feedback</label>
        <button type="button" className="pill" disabled={!s.haptics || !vibrationSupported} onClick={() => triggerHaptics(s.haptics, [45, 30, 45])}>Test vibration</button>
        {!vibrationSupported && <p className="hint">Vibration is unavailable in this browser or on this device.</p>}
        <label><input type="checkbox" checked={s.autoFlip} onChange={(e) => updateSetting("autoFlip", e.target.checked)} /> Auto-flip board in local 2-player games</label>
        <label><input type="checkbox" checked={s.rotateBlackPiecesFixedBoard} disabled={s.autoFlip} onChange={(e) => updateSetting("rotateBlackPiecesFixedBoard", e.target.checked)} /> Rotate black pieces 180° on fixed local 2-player board</label>
        {s.autoFlip && <p className="hint">Turn off auto-flip to use fixed-board black-piece rotation.</p>}
        <p className="hint">Both orientation settings apply only to games with two human players. Bot games always face the human player.</p>
        <label><input type="checkbox" checked={s.showThreats} onChange={(e) => updateSetting("showThreats", e.target.checked)} /> Show threatened pieces</label>
        <label><input type="checkbox" checked={s.showMoveRatingPopup} onChange={(e) => updateSetting("showMoveRatingPopup", e.target.checked)} /> Show move rating popup</label>
        <p className="hint">Ratings appear after your moves in chess games. Speedruns keep the board clear for timed challenges.</p>
        <label><input type="checkbox" checked={s.explodeOnCapture} onChange={(e) => updateSetting("explodeOnCapture", e.target.checked)} /> 💥 Explode pieces on capture</label>
      </section>
    </main>
  );
}
