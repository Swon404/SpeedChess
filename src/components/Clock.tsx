import { useGame } from "../GameContext";
import { FOUR_PLAYER_ORDER } from "../engine/board";

const TIMER_OPTIONS = [0, 10, 30, 60, 120] as const;

export function Clock() {
  const { timeLeft, state, store, players, mode, updateSetting } = useGame();
  const current = mode.kind === "santa" ? 0 : store.settings.timerSeconds;
  const off = current === 0;
  const secs = off || !isFinite(timeLeft) ? null : Math.max(0, timeLeft);
  const low = secs !== null && secs <= 5;

  const cycleTimer = () => {
    const i = TIMER_OPTIONS.indexOf(current as typeof TIMER_OPTIONS[number]);
    const next = TIMER_OPTIONS[(i + 1) % TIMER_OPTIONS.length];
    updateSetting("timerSeconds", next);
  };

  const label = off ? "⏱ off" : `⏱ ${current}s`;
  const fourPlayer = state.variant === "four-player";

  const renderBadge = (isMyTurn: boolean) => {
    if (off) return null;
    if (secs === null) return <span className="timer-badge idle">{current}s</span>;
    if (!isMyTurn) return <span className="timer-badge idle">{current}s</span>;
    return <strong className={`timer-badge active ${low ? "low" : ""}`}>{secs}s</strong>;
  };

  return (
    <div className="clock">
      <button className={`timer-control ${off ? "off" : "on"}`} onClick={cycleTimer} disabled={mode.kind === "santa"} title={mode.kind === "santa" ? "Santa Chess is untimed" : "Tap to change timer per move"}>
        {label}
      </button>
      {!fourPlayer && <><div className={`clock-side ${state.turn === "w" ? "active" : ""}`}>
        <span>♙ {players.w}</span>
        {renderBadge(state.turn === "w")}
      </div>
      <div className={`clock-side ${state.turn === "b" ? "active" : ""}`}>
        <span>♟ {players.b}</span>
        {renderBadge(state.turn === "b")}
      </div></>}
      {fourPlayer && (
        <div className="four-player-clock">
          {FOUR_PLAYER_ORDER.map((color) => {
            const names = {
              w: players.w,
              b: players.b,
              r: players.r ?? "Red",
              u: players.u ?? "Blue"
            };
            const eliminated = state.eliminatedColors?.includes(color);
            return (
              <div
                key={color}
                className={`clock-side player-${color} ${state.turn === color ? "active" : ""} ${eliminated ? "eliminated" : ""}`}
              >
                <span>{names[color]}</span>
                {eliminated ? <span className="timer-badge idle">Out</span> : renderBadge(state.turn === color)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
