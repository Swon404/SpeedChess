import { Component, StrictMode, type ReactNode } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { clearActiveSession } from "./engine/storage";
import "./styles.css";

interface ErrorBoundaryState {
  failed: boolean;
}

class StartupBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error("SpeedChess could not start.", error);
  }

  restartWithoutSavedGame = () => {
    clearActiveSession();
    window.location.reload();
  };

  render() {
    if (this.state.failed) {
      return (
        <main className="screen startup-error">
          <h1>SpeedChess needs a quick restart</h1>
          <p>Your saved player data is safe. The current in-progress game may be damaged.</p>
          <button className="primary" onClick={this.restartWithoutSavedGame}>
            Restart without saved game
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StartupBoundary>
      <App />
    </StartupBoundary>
  </StrictMode>
);
