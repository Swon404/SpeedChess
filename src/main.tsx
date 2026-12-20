import { Component, StrictMode, type ReactNode } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { clearActiveSession } from "./engine/storage";
import "./styles.css";

const standalone =
  window.matchMedia("(display-mode: standalone)").matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const launchMarker = "speedchess.pwa-launched";
if (
  standalone
  && !sessionStorage.getItem(launchMarker)
  && window.location.hash
  && window.location.hash !== "#/"
) {
  sessionStorage.setItem(launchMarker, "1");
  window.location.replace(`${import.meta.env.BASE_URL}#/`);
}
if (standalone) {
  sessionStorage.setItem(launchMarker, "1");
  window.addEventListener("pagehide", () => sessionStorage.removeItem(launchMarker));
}

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  let refreshing = false;
  let reloadApproved = false;
  let activeRegistration: ServiceWorkerRegistration | null = null;
  const askToReload = () => {
    if (
      reloadApproved
      || !window.confirm("A new SpeedChess update is ready. Update now?")
    ) return;
    reloadApproved = true;
    const waiting = activeRegistration?.waiting;
    if (waiting) waiting.postMessage({ type: "SKIP_WAITING" });
    else window.location.reload();
  };
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
    scope: import.meta.env.BASE_URL
  }).then((registration) => {
    activeRegistration = registration;
    if (registration.waiting) askToReload();
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) {
          askToReload();
        }
      });
    });
    void registration.update();
  }).catch((error) => {
    console.error("SpeedChess service worker registration failed.", error);
  });
  window.addEventListener("focus", () => {
    if (!activeRegistration) return;
    void activeRegistration.update()
      .then(() => {
        if (activeRegistration?.waiting) askToReload();
      })
      .catch((error) => {
        console.error("SpeedChess could not check for updates.", error);
      });
  });
}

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
