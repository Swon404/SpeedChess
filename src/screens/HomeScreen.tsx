import { Link } from "react-router-dom";
import { useGame } from "../GameContext";

export function HomeScreen() {
  const { activeProfile, hasCurrentGame } = useGame();
  return (
    <div className="screen home">
      <h1>♞ SpeedChess</h1>
      <p className="tagline">A friendly chess game for learners.</p>
      <div className="who">
        {activeProfile
          ? <>Playing as <strong>{activeProfile.name}</strong> · <Link to="/profiles">switch</Link></>
          : <Link to="/profiles">Create a player to get started</Link>}
      </div>
      <div className="menu">
        {hasCurrentGame && <Link className="menu-btn resume-game" to="/play">▶ Return to current game</Link>}
        <Link className="menu-btn" to="/new">{hasCurrentGame ? "＋ New game" : "▶ Play"}</Link>
        <Link className="menu-btn" to="/speedruns">⏱ Speedruns</Link>
        <Link className="menu-btn" to="/puzzles">🧩 Puzzles</Link>
        <Link className="menu-btn" to="/learn">🧠 Learn</Link>
        <Link className="menu-btn" to="/leaderboard">🏆 Leaderboard</Link>
        <Link className="menu-btn" to="/profiles">👤 Players</Link>
        <Link className="menu-btn" to="/settings">⚙ Settings</Link>
      </div>
    </div>
  );
}
