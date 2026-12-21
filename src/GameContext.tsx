import {
  createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState
} from "react";
import {
  Color, CustomPieceDef, GameState, Move, PieceType, Square, cloneState, customBoardState, disappearingInitialState, doubleKingInitialState, extremeInitialState, fourPlayerInitialState, initialState, lavaInitialState, medusaInitialState, waterInitialState, pieceAt, positionKey, kingsOf
} from "./engine/board";
import {
  forfeitMove, gameResult, inCheck, legalMovesFrom, makeMove, santaGameResult
} from "./engine/rules";
import {
  createBotSeed,
  createSpeedrunState,
  activeSpeedrunElapsedMs as calculateActiveSpeedrunElapsedMs,
  queenChaseTarget,
  leaderboardFor,
  speedrunResult,
  startSpeedrunClock,
  stopSpeedrunClock,
  type RecordedRunMove,
  type SpeedrunCategory,
  type SpeedrunClock,
  type SpeedrunResult
} from "./engine/speedrun";
import { toSAN } from "./engine/notation";
import { chooseBotMove } from "./engine/bot";
import { CAPTURE_EXPLOSION_MS, slideDurationMs } from "./engine/animation";
import {
  evaluateMoveFeedback,
  evaluateMoveFeedbackWithEngine,
  type GamePerformanceSummary,
  type MoveFeedback,
  summarizeMoveGrades
} from "./engine/performance";
import { playSound, unlockSound } from "./engine/sound";
import {
  load, Profile, recordResult, saveActiveGame, SavedBoardLayout, SavedCustomGame, Settings, Store, updateSettings,
  createProfile, deleteProfile, renameProfile,
  loadActiveSession, saveActiveSession, clearActiveSession,
  loadSpeedrunRecords, saveSpeedrunRecord,
  recordPuzzleSolved as storeRecordPuzzleSolved,
  recordPuzzleAttempt as storeRecordPuzzleAttempt
} from "./engine/storage";

type Mode =
  | { kind: "two-player" }
  | { kind: "bot"; level: number }
  | { kind: "santa"; level: number }
  | { kind: "extreme" | "antichess" | "double-king" | "medusa" | "lava" | "water" | "disappearing"; level: number; opponent?: "bot" | "two-player"; passRemovedSquares?: boolean }
  | { kind: "four-player"; bots?: Partial<Record<Color, number>> }
  | { kind: "portal"; opponent: "two-player" | { kind: "bot"; level: number }; creator: PieceType; portalMax?: number }
  | { kind: "custom"; customPiece?: CustomPieceDef; opponent: "two-player" | { kind: "bot"; level: number } }
  | { kind: "speedrun"; category: SpeedrunCategory; botSeed: number };
export interface Players { w: string; b: string; r?: string; u?: string; }

interface RatedMoveFeedback extends MoveFeedback {
  color: Color;
  moveNumber: number;
  playerName: string;
}

export interface RatedMoveEntry extends RatedMoveFeedback {
  san: string;
}

type CachedRatedMoveEntry = Omit<RatedMoveEntry, "playerName">;

function sameMove(a: Move, b: Move): boolean {
  return (
    a.from.file === b.from.file &&
    a.from.rank === b.from.rank &&
    a.to.file === b.to.file &&
    a.to.rank === b.to.rank &&
    a.promotion === b.promotion &&
    a.portalTo?.file === b.portalTo?.file &&
    a.portalTo?.rank === b.portalTo?.rank
  );
}

function pendingRatedMove(move: Move, moveNumber: number, san: string): CachedRatedMoveEntry {
  return {
    grade: 2,
    label: "Rating",
    title: "Rating move",
    emoji: "",
    sound: null,
    score: 50,
    loss: 0,
    color: move.color,
    moveNumber,
    san
  };
}

interface PlayerGamePerformance extends GamePerformanceSummary {
  color: Color;
  playerName: string;
  addedStars: number;
  totalStars: number | null;
  mode: "bot" | "human";
}

interface NewGameOptions {
  replaceConfirmed?: boolean;
  timerSeconds?: number;
  boardLayout?: SavedBoardLayout | null;
  customGame?: SavedCustomGame | null;
}

/** Build the initial state for Portal Chess (creator-type portals). */
function portalInitialState(creator: PieceType, portalMax = 2): GameState {
  const s = initialState();
  s.portals = { w: [], b: [], max: portalMax };
  s.portalCreators = { w: creator, b: creator };
  s.portalAdjacencyRule = false;
  return s;
}

/** Swap all instances of `replaces` on the board to X1 and attach the def. */
function withCustomPiece(state: GameState, def: CustomPieceDef, replaces: PieceType): GameState {
  const ns = cloneState(state);
  const legacyCustomId = "legacy-x1";
  ns.customPiece = def;
  ns.customPieces = { [legacyCustomId]: def };
  ns.replaces = replaces;
  for (let r = 0; r < ns.board.length; r++) {
    for (let f = 0; f < (ns.board[r]?.length ?? 0); f++) {
      const p = ns.board[r][f];
      if (p && p.type === replaces) {
        ns.board[r][f] = { type: "X1", color: p.color, customId: legacyCustomId };
      }
    }
  }
  // Recompute positionKey after board change
  ns.positionKeys = [positionKey(ns)];
  return ns;
}

interface GameCtx {
  store: Store;
  activeProfile: Profile | null;
  hasCurrentGame: boolean;
  state: GameState;
  gameHistory: GameState[];
  mode: Mode;
  activeCustomGame: SavedCustomGame | null;
  players: Players;
  selected: Square | null;
  legalFromSelected: Move[];
  timeLeft: number; // seconds remaining for current move (Infinity if off)
  isBotThinking: boolean;
  result: ReturnType<typeof gameResult> | SpeedrunResult;
  speedrunElapsedMs: number;
  speedrunStarted: boolean;
  speedrunRank: number | null;
  queenChaseTarget: Square | null;
  queenChaseHits: number;
  queenChaseRemainingMs: number;

  paused: boolean;
  togglePause(): void;

  select(sq: Square | null): void;
  tryMove(from: Square, to: Square, promotion?: "Q" | "R" | "B" | "N" | "K", portalTo?: Square): boolean;
  lastMoveReplayNonce: number;
  replayLastMove(): void;
  undo(): void;
  newGame(mode: Mode, players?: Partial<Players>, opts?: NewGameOptions): boolean;
  newSpeedrun(category: SpeedrunCategory, playerName?: string): void;
  forfeit(): void;

  // puzzles
  loadPosition(state: GameState, players?: Partial<Players>, opts?: { noTimer?: boolean }): void;
  recordPuzzleSolved(puzzleId: string): void;
  recordPuzzleAttempt(puzzleId: string): void;

  // hint
  hint: Move | null;
  requestHint(): void;
  clearHint(): void;

  moveFeedback: RatedMoveFeedback | null;
  clearMoveFeedback(): void;
  ratedMoves: RatedMoveEntry[];
  gamePerformance: { w: PlayerGamePerformance | null; b: PlayerGamePerformance | null };

  // profile & settings
  setActiveProfile(id: string | null): void;
  addProfile(name: string): Profile;
  removeProfile(id: string): void;
  renamePlayer(id: string, name: string): void;
  updateSetting<K extends keyof Settings>(key: K, value: Settings[K]): void;
}

/** Returns the bot level if the mode is bot-driven (incl. portal+bot, custom+bot), else null. */
function botLevelOf(m: Mode): number | null {
  if (m.kind === "extreme" || m.kind === "antichess" || m.kind === "double-king" || m.kind === "medusa" || m.kind === "lava" || m.kind === "water" || m.kind === "disappearing") return m.opponent === "two-player" ? null : m.level;
  if (m.kind === "speedrun") {
    if (m.category.kind === "checkmate") return m.category.botLevel;
    if (m.category.kind === "pawn-army") return m.category.botLevel;
    return null;
  }
  if (m.kind === "bot" || m.kind === "santa") return m.level;
  if (m.kind === "portal" && typeof m.opponent !== "string" && m.opponent.kind === "bot") {
    return m.opponent.level;
  }
  if (m.kind === "custom" && typeof m.opponent !== "string" && m.opponent.kind === "bot") {
    return m.opponent.level;
  }
  return null;
}

export function isLocalTwoPlayerMode(mode: Mode): boolean {
  return mode.kind === "two-player" || ("opponent" in mode && mode.opponent === "two-player");
}

function botLevelForColor(mode: Mode, color: Color): number | null {
  if (mode.kind === "four-player") return mode.bots?.[color] ?? null;
  return color === "b" ? botLevelOf(mode) : null;
}

export function triggerHaptics(enabled: boolean, pattern: number | number[]) {
  if (!enabled || typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore unsupported or blocked vibration requests.
  }
}

const Ctx = createContext<GameCtx | null>(null);

export function useGame(): GameCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useGame must be used within GameProvider");
  return v;
}

type Action =
  | { type: "set-state"; state: GameState }
  | { type: "make"; move: Move; san: string }
  | { type: "undo" }
  | { type: "new"; initial: GameState }
  | { type: "forfeit" };

function reducer(stack: GameState[], action: Action): GameState[] {
  switch (action.type) {
    case "set-state": return [action.state];
    case "make": {
      const cur = stack[stack.length - 1];
      const next = makeMove(cur, { ...action.move, san: action.san });
      return [...stack, next];
    }
    case "undo": {
      if (stack.length <= 1) return stack;
      return stack.slice(0, -1);
    }
    case "new": return [action.initial];
    case "forfeit": {
      const cur = stack[stack.length - 1];
      return [...stack, forfeitMove(cur)];
    }
  }
}

export function GameProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<Store>(() => load());
  // Resume any in-progress game from localStorage on first mount.
  const restored = useMemo(() => loadActiveSession(), []);
  const [hasCurrentGame, setHasCurrentGame] = useState(Boolean(restored));
  const [mode, setMode] = useState<Mode>(restored?.mode ?? { kind: "two-player" });
  const [activeCustomGame, setActiveCustomGame] = useState<SavedCustomGame | null>(restored?.customGame ?? null);
  const [players, setPlayers] = useState<Players>(restored?.players ?? { w: "White", b: "Black" });
  const [stack, dispatch] = useReducer(
    reducer,
    undefined,
    () => (restored?.stack && restored.stack.length > 0 ? restored.stack : [initialState()])
  );
  const state = stack[stack.length - 1];
  const [selected, setSelected] = useState<Square | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(() => {
    if (restored?.mode.kind === "santa") return Infinity;
    if (restored && restored.timeLeft !== null && Number.isFinite(restored.timeLeft)) {
      return restored.timeLeft as number;
    }
    const t = store.settings.timerSeconds;
    return t > 0 ? t : Infinity;
  });
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [hint, setHint] = useState<Move | null>(null);
  const [paused, setPaused] = useState(false);
  const [lastMoveReplayNonce, setLastMoveReplayNonce] = useState(0);
  const [moveFeedback, setMoveFeedback] = useState<RatedMoveFeedback | null>(null);
  const [gamePerformance, setGamePerformance] = useState<{ w: PlayerGamePerformance | null; b: PlayerGamePerformance | null }>(blankGamePerformance());
  const [ratedMovesVersion, setRatedMovesVersion] = useState(0);
  const [speedrunElapsed, setSpeedrunElapsed] = useState(0);
  const [speedrunStarted, setSpeedrunStarted] = useState(false);
  const [speedrunRank, setSpeedrunRank] = useState<number | null>(null);
  const [queenTarget, setQueenTarget] = useState<Square | null>(null);
  const [queenHits, setQueenHits] = useState(0);
  const [queenRemainingMs, setQueenRemainingMs] = useState(10000);
  const queenDeadlineRef = useRef<number | null>(null);
  const speedrunBotWaitMsRef = useRef(0);
  const speedrunBotWaitStartedRef = useRef<number | null>(null);
  const speedrunClockRef = useRef<SpeedrunClock>({ startedAt: null, stoppedAt: null });
  const speedrunInitialStateRef = useRef<GameState | null>(null);
  const speedrunMovesRef = useRef<RecordedRunMove[]>([]);
  const speedrunCompletedRef = useRef(false);
  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; }, [state]);
  // Track latest store for callbacks that need the freshest settings.
  const storeRef = useRef(store);
  useEffect(() => { storeRef.current = store; }, [store]);
  const moveFeedbackTimeoutRef = useRef<number | null>(null);
  const moveGradesRef = useRef<{ w: number[]; b: number[] }>({ w: [], b: [] });
  const queuedMoveSoundRef = useRef<"blunder" | "grandmaster" | null>(null);
  const ratedMoveCacheRef = useRef<Array<CachedRatedMoveEntry | null>>([]);

  const activeSpeedrunElapsedMs = useCallback((now: number): number =>
    calculateActiveSpeedrunElapsedMs(
      speedrunClockRef.current,
      now,
      speedrunBotWaitMsRef.current,
      speedrunBotWaitStartedRef.current
    ), []);

  const syncMoveGradesFromCache = useCallback((cache: Array<CachedRatedMoveEntry | null>, historyLength: number) => {
    const grades: { w: number[]; b: number[] } = { w: [], b: [] };
    for (let index = 0; index < historyLength; index++) {
      const entry = cache[index];
      if (!entry) continue;
      if (entry.color === "w" || entry.color === "b") {
        grades[entry.color].push(entry.grade);
      }
    }
    moveGradesRef.current = grades;
  }, []);

  const updateRatedMoveCache = useCallback((index: number, entry: CachedRatedMoveEntry | null, historyLength: number) => {
    const next = ratedMoveCacheRef.current.slice(0, Math.max(ratedMoveCacheRef.current.length, index + 1));
    next[index] = entry;
    ratedMoveCacheRef.current = next;
    syncMoveGradesFromCache(next, historyLength);
    setRatedMovesVersion((version) => version + 1);
  }, [syncMoveGradesFromCache]);

  const publishMoveFeedback = useCallback((feedback: MoveFeedback, color: Color, moveNumber: number, playerName: string) => {
    if (!storeRef.current.settings.showMoveRatingPopup) return;
    if (moveFeedbackTimeoutRef.current !== null) window.clearTimeout(moveFeedbackTimeoutRef.current);
    setMoveFeedback({
      ...feedback,
      color,
      moveNumber,
      playerName
    });
    moveFeedbackTimeoutRef.current = window.setTimeout(() => {
      setMoveFeedback(null);
      moveFeedbackTimeoutRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => () => {
    if (moveFeedbackTimeoutRef.current !== null) window.clearTimeout(moveFeedbackTimeoutRef.current);
  }, []);

  const activeProfile = useMemo(
    () => store.profiles.find((p) => p.id === store.settings.activeProfileId) ?? null,
    [store]
  );

  const ratedMoves = useMemo<RatedMoveEntry[]>(() => {
    const cache = ratedMoveCacheRef.current.slice(0, state.history.length);
    for (let index = 0; index < state.history.length; index++) {
      if (cache[index]) continue;
      const after = stack[index + 1];
      const move = after?.history[index];
      if (!move || move.from.file < 0) {
        cache[index] = null;
        continue;
      }
      cache[index] = pendingRatedMove(move, index + 1, move.san ?? "");
    }
    ratedMoveCacheRef.current = cache;
    return cache.flatMap((entry) => {
      if (!entry) return [];
      return [{
        ...entry,
        playerName: entry.color === "w" ? players.w : players.b
      }];
    });
  }, [stack, state.history.length, players, ratedMovesVersion]);

  const result = useMemo(() => {
    if (mode.kind === "santa") return santaGameResult(state);
    if (mode.kind !== "speedrun") return gameResult(state);
    if (
      mode.category.kind === "queen-chase"
      && speedrunStarted
      && queenRemainingMs <= 0
    ) return { kind: "speedrun-complete", winner: "w" } as const;
    return speedrunResult(mode.category, state);
  }, [mode, state, speedrunStarted, queenRemainingMs]);

  useEffect(() => {
    if (mode.kind !== "speedrun" || !speedrunStarted || result.kind !== "ongoing") return;
    const id = window.setInterval(() => {
      setSpeedrunElapsed(activeSpeedrunElapsedMs(performance.now()));
    }, 50);
    return () => window.clearInterval(id);
  }, [mode.kind, speedrunStarted, result.kind, activeSpeedrunElapsedMs]);

  useEffect(() => {
    if (
      mode.kind !== "speedrun"
      || mode.category.kind !== "queen-chase"
      || !speedrunStarted
      || result.kind !== "ongoing"
    ) return;
    const id = window.setInterval(() => {
      const remaining = queenDeadlineRef.current === null
        ? 10000
        : Math.max(0, queenDeadlineRef.current - performance.now());
      setQueenRemainingMs(remaining);
    }, 25);
    return () => window.clearInterval(id);
  }, [mode, speedrunStarted, result.kind]);

  useEffect(() => {
    if (mode.kind !== "speedrun") return;
    const existing = speedrunMovesRef.current.length;
    if (state.history.length <= existing) return;
    const now = performance.now();
    const elapsed = activeSpeedrunElapsedMs(now);
    for (let index = existing; index < state.history.length; index++) {
      speedrunMovesRef.current.push({
        move: state.history[index],
        elapsedMs: elapsed,
        targetAfter: mode.kind === "speedrun" && mode.category.kind === "queen-chase"
          ? queenTarget ?? undefined
          : undefined,
        timeAfterMs: mode.kind === "speedrun" && mode.category.kind === "queen-chase"
          ? queenRemainingMs
          : undefined
      });
    }
  }, [mode, state.history, queenTarget, queenRemainingMs, activeSpeedrunElapsedMs]);

  useEffect(() => {
    if (
      mode.kind !== "speedrun"
      || result.kind !== "speedrun-complete"
      || speedrunCompletedRef.current
      || !speedrunInitialStateRef.current
    ) return;
    speedrunCompletedRef.current = true;
    const now = performance.now();
    speedrunClockRef.current = stopSpeedrunClock(speedrunClockRef.current, now);
    const elapsed = activeSpeedrunElapsedMs(now);
    setSpeedrunElapsed(elapsed);
    const recorded = speedrunMovesRef.current;
    if (recorded.length < state.history.length) {
      for (let index = recorded.length; index < state.history.length; index++) {
        recorded.push({ move: state.history[index], elapsedMs: elapsed });
      }
    }
    const completedRun = {
      id: crypto.randomUUID(),
      profileId: activeProfile?.id ?? null,
      playerName: players.w,
      category: mode.category,
      elapsedMs: elapsed,
      moveCount: state.history.length,
      completedAt: Date.now(),
      initialState: speedrunInitialStateRef.current,
      moves: recorded.slice(),
      botSeed: botLevelOf(mode) === null ? undefined : mode.botSeed,
      boardTheme: storeRef.current.settings.theme,
      pieceSet: storeRef.current.settings.pieceSet
    };
    saveSpeedrunRecord(completedRun);
    setSpeedrunRank(
      leaderboardFor(
        loadSpeedrunRecords(),
        mode.category
      ).findIndex((run) => run.id === completedRun.id) + 1
    );
  }, [mode, result.kind, state.history, activeProfile, players.w, activeSpeedrunElapsedMs]);

  // Clear hint whenever the position changes.
  useEffect(() => { setHint(null); }, [state.history.length]);

  // Browsers require a user gesture before Web Audio can play.
  useEffect(() => {
    if (!store.settings.sound) return;
    const unlock = () => unlockSound(storeRef.current.settings.sound);
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("pointerup", unlock, true);
    window.addEventListener("keydown", unlock, true);
    return () => {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("pointerup", unlock, true);
      window.removeEventListener("keydown", unlock, true);
    };
  }, [store.settings.sound]);

  // Sound effects for moves and game end.
  const soundedLenRef = useRef<number>(state.history.length);
  useEffect(() => {
    if (!store.settings.sound) { soundedLenRef.current = state.history.length; return; }
    if (state.history.length > soundedLenRef.current) {
      const lastMove = state.history[state.history.length - 1];
      const isCheck = result.kind === "ongoing" && isInCheckNow(state);
      const outcome = describeGameOutcome(mode, result, players);
      if (lastMove?.captured && store.settings.explodeOnCapture) playSound("boom");
      if (outcome) {
        queuedMoveSoundRef.current = null;
        playSound(outcome.tone);
      } else if (queuedMoveSoundRef.current && lastMove) {
        playSound(queuedMoveSoundRef.current);
        queuedMoveSoundRef.current = null;
      } else if (isCheck) {
        playSound("check");
      } else if (lastMove?.isPortalEntry) {
        playSound("teleport");
      } else if (lastMove?.captured) {
        if (!store.settings.explodeOnCapture) playSound("capture");
      } else {
        playSound("move");
      }
    }
    soundedLenRef.current = state.history.length;
  }, [state, result, mode, players, store.settings.sound, store.settings.explodeOnCapture]);

  const hapticsLenRef = useRef<number>(state.history.length);
  useEffect(() => {
    if (!store.settings.haptics) {
      hapticsLenRef.current = state.history.length;
      return;
    }
    if (state.history.length > hapticsLenRef.current) {
      const lastMove = state.history[state.history.length - 1];
      const isCheck = result.kind === "ongoing" && isInCheckNow(state);
      if (result.kind === "checkmate" || result.kind === "timeout") {
        triggerHaptics(true, [60, 40, 90]);
      } else if (result.kind !== "ongoing") {
        triggerHaptics(true, [45, 30, 45]);
      } else if (isCheck) {
        triggerHaptics(true, [35, 25, 55]);
      } else if (lastMove?.captured) {
        triggerHaptics(true, 45);
      } else if (lastMove?.isPortalEntry) {
        triggerHaptics(true, [18, 20, 18]);
      } else {
        triggerHaptics(true, 20);
      }
    }
    hapticsLenRef.current = state.history.length;
  }, [state, result, store.settings.haptics]);

  // Persist active session so a refresh / PWA relaunch resumes the game.
  useEffect(() => {
    if (!hasCurrentGame) return;
    if (mode.kind === "speedrun") {
      clearActiveSession();
      return;
    }
    if (result.kind !== "ongoing") {
      clearActiveSession();
      return;
    }
    saveActiveSession({
      mode,
      customGame: activeCustomGame,
      players,
      stack,
      timeLeft: Number.isFinite(timeLeft) ? timeLeft : null,
      savedAt: Date.now()
    });
  }, [hasCurrentGame, stack, mode, activeCustomGame, players, timeLeft, result.kind]);

  // Reset timer on each turn change (but not on initial mount — we may have
  // just restored a mid-game timeLeft from localStorage).
  const lastHistLenRef = useRef<number>(state.history.length);
  const lastTimerSettingRef = useRef<number>(store.settings.timerSeconds);
  const noTimerRef = useRef<boolean>(false);
  useEffect(() => {
    const t = store.settings.timerSeconds;
    const histChanged = state.history.length !== lastHistLenRef.current;
    const settingChanged = t !== lastTimerSettingRef.current;
    lastHistLenRef.current = state.history.length;
    lastTimerSettingRef.current = t;
    if (noTimerRef.current || mode.kind === "santa") {
      setTimeLeft(Infinity);
      return;
    }
    if (histChanged || settingChanged) {
      setTimeLeft(t > 0 ? t : Infinity);
    }
  }, [state.history.length, store.settings.timerSeconds, mode.kind]);

  // Tick timer
  useEffect(() => {
    if (!hasCurrentGame) return;
    if (mode.kind === "speedrun" || mode.kind === "santa") return;
    if (result.kind !== "ongoing") return;
    if (paused) return;
    if (!Number.isFinite(timeLeft)) return;
    if (isBotThinking) return;
    if (timeLeft <= 0) {
      dispatch({ type: "forfeit" });
      return;
    }
    const id = setTimeout(() => setTimeLeft((t) => t - 1), 1000);
    return () => clearTimeout(id);
  }, [hasCurrentGame, timeLeft, isBotThinking, result.kind, paused, mode.kind]);

  // Bot move
  useEffect(() => {
    const lvl = botLevelForColor(mode, state.turn);
    if (lvl === null) return;
    if (result.kind !== "ongoing") return;
    if (paused) return;
    let cancelled = false;
    if (mode.kind === "speedrun" && speedrunBotWaitStartedRef.current === null) {
      speedrunBotWaitStartedRef.current = performance.now();
    }
    setIsBotThinking(true);
    let startTimer: number | undefined;
    const startBot = async () => {
      try {
        const hasCustomPieces = Boolean(state.customPiece || (state.customPieces && Object.keys(state.customPieces).length > 0));
        const move = await chooseBotMove(state, lvl, {
          allowExternal:           mode.kind === "bot" && !hasCustomPieces,
          seed: mode.kind === "speedrun" ? mode.botSeed : undefined,
          forceLastPawnCapture:
            mode.kind === "speedrun" && mode.category.kind === "pawn-army",
          santa: mode.kind === "santa",
          fast: mode.kind === "speedrun",
          maxThinkMs: mode.kind === "speedrun" ? 120 : undefined
        });
        if (cancelled) return;
        if (move) {
          const moveIndex = state.history.length;
          const san = toSAN(state, move);
          if (mode.kind === "four-player" || mode.kind === "santa" || mode.kind === "extreme") {
            dispatch({ type: "make", move, san });
            return;
          }
          updateRatedMoveCache(moveIndex, pendingRatedMove(move, moveIndex + 1, san), moveIndex + 1);
          dispatch({ type: "make", move, san });
          window.setTimeout(() => {
            if (cancelled) return;
            const liveMove = stateRef.current.history[moveIndex];
            if (!liveMove || !sameMove(liveMove, move)) return;
            const feedback = evaluateMoveFeedback(state, move);
            updateRatedMoveCache(moveIndex, {
              ...feedback,
              color: move.color,
              moveNumber: moveIndex + 1,
              san
            }, stateRef.current.history.length);
            if (!state.portals && !state.variant && !state.activeSquares) {
              void evaluateMoveFeedbackWithEngine(state, move).then((engineFeedback) => {
                const currentMove = stateRef.current.history[moveIndex];
                if (!currentMove || !sameMove(currentMove, move)) return;
                updateRatedMoveCache(moveIndex, {
                  ...engineFeedback,
                  color: move.color,
                  moveNumber: moveIndex + 1,
                  san
                }, stateRef.current.history.length);
              }).catch(() => {
                // Keep the local evaluator result when Stockfish is unavailable.
              });
            }
          }, 0);
        }
      } finally {
        if (mode.kind === "speedrun" && speedrunBotWaitStartedRef.current !== null) {
          speedrunBotWaitMsRef.current +=
            performance.now() - speedrunBotWaitStartedRef.current;
          speedrunBotWaitStartedRef.current = null;
        }
        // Always clear the thinking flag so the timer can resume ticking on
        // the human's next turn, even if this effect was cancelled mid-flight.
        setIsBotThinking(false);
      }
    };
    const lastMove = state.history[state.history.length - 1];
    const returnedPiece = lastMove && state.board[lastMove.to.rank]?.[lastMove.to.file];
    const showLavaReturn = state.variant === "lava" && lastMove?.captured
      && returnedPiece?.color === lastMove.color && storeRef.current.settings.timerSeconds === 0
      && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const allBots = mode.kind === "four-player"
      && (["w", "u", "b", "r"] as const).every((color) => mode.bots?.[color] !== undefined);
    const showCaptureExplosion = mode.kind !== "speedrun" && lastMove?.captured && storeRef.current.settings.explodeOnCapture;
    if (showLavaReturn || allBots || showCaptureExplosion) {
      const isMobile = window.matchMedia("(max-width: 640px)").matches;
      const slideMs = slideDurationMs(storeRef.current.settings.animationSpeed, isMobile);
      const animationMs = storeRef.current.settings.timerSeconds > 0 && mode.kind !== "santa" ? 0 : slideMs;
      const delay = Math.max(allBots ? 500 : 0, showLavaReturn ? slideMs : 0, showCaptureExplosion ? animationMs + CAPTURE_EXPLOSION_MS : 0);
      startTimer = window.setTimeout(() => {
        startTimer = undefined;
        void startBot();
      }, delay);
    } else {
      void startBot();
    }
    return () => {
      cancelled = true;
      if (startTimer !== undefined) {
        window.clearTimeout(startTimer);
        setIsBotThinking(false);
      }
    };
  }, [state, mode, result.kind, paused]);

  // Auto-record result when game ends
  const recordedRef = useRef<number>(-1);
  useEffect(() => {
    if (mode.kind === "speedrun" || mode.kind === "four-player") return;
    if (result.kind === "ongoing") return;
    if (recordedRef.current === stack.length) return;
    recordedRef.current = stack.length;
    const winner =
    result.kind === "checkmate" || result.kind === "timeout" || result.kind === "antichess"
        ? result.winner
        : null;
    const updated = cloneStore(storeRef.current);
    const timerSeconds = mode.kind === "santa" ? 0 : storeRef.current.settings.timerSeconds;
    const lvl = botLevelOf(mode);
    const summaries = {
      w: isHumanControlledColor(mode, "w") ? summarizeMoveGrades(moveGradesRef.current.w) : null,
      b: isHumanControlledColor(mode, "b") ? summarizeMoveGrades(moveGradesRef.current.b) : null
    };
    const nextPerformance = blankGamePerformance();
    if (lvl !== null) {
      const outcome: "win" | "loss" | "draw" =
        winner === null ? "draw" : winner === "w" ? "win" : "loss";
      if (activeProfile && summaries.w) {
        recordResult(updated, activeProfile.id, { kind: "bot", level: lvl }, outcome, {
          stars: summaries.w.stars,
          score: summaries.w.score,
          moveGrades: moveGradesRef.current.w,
          timerSeconds
        });
        saveActiveGame(updated, activeProfile.id, null);
        const refreshed = updated.profiles.find((p) => p.id === activeProfile.id) ?? null;
        nextPerformance.w = toPlayerGamePerformance("w", players.w, summaries.w, refreshed?.stats.totalStars ?? null, "bot");
      } else if (summaries.w) {
        nextPerformance.w = toPlayerGamePerformance("w", players.w, summaries.w, null, "bot");
      }
    } else {
      // two-player: record vs each named profile if found
      const wProf = updated.profiles.find((p) => p.name === players.w);
      const bProf = updated.profiles.find((p) => p.name === players.b);
      const wOutcome: "win" | "loss" | "draw" = winner === null ? "draw" : winner === "w" ? "win" : "loss";
      const bOutcome: "win" | "loss" | "draw" = winner === null ? "draw" : winner === "b" ? "win" : "loss";
      if (wProf && summaries.w) {
        recordResult(updated, wProf.id, { kind: "human" }, wOutcome, {
          stars: summaries.w.stars,
          score: summaries.w.score,
          moveGrades: moveGradesRef.current.w,
          timerSeconds
        });
      }
      if (bProf && summaries.b) {
        recordResult(updated, bProf.id, { kind: "human" }, bOutcome, {
          stars: summaries.b.stars,
          score: summaries.b.score,
          moveGrades: moveGradesRef.current.b,
          timerSeconds
        });
      }
      if (summaries.w) nextPerformance.w = toPlayerGamePerformance("w", players.w, summaries.w, wProf?.stats.totalStars ?? null, "human");
      if (summaries.b) nextPerformance.b = toPlayerGamePerformance("b", players.b, summaries.b, bProf?.stats.totalStars ?? null, "human");
      if (activeProfile) saveActiveGame(updated, activeProfile.id, null);
    }
    setStore(updated);
    storeRef.current = updated;
    setGamePerformance(nextPerformance);
  }, [result, mode, activeProfile, stack.length, players]);

  // Persist active game
  useEffect(() => {
    if (mode.kind === "speedrun" || mode.kind === "four-player") return;
    if (!activeProfile) return;
    if (result.kind !== "ongoing") return;
    const updated = cloneStore(storeRef.current);
    saveActiveGame(updated, activeProfile.id, {
      state,
      mode: botLevelOf(mode) !== null ? "bot" : "two-player",
      botLevel: botLevelOf(mode) ?? undefined,
      players: { w: players.w, b: players.b },
      timerSeconds: storeRef.current.settings.timerSeconds,
      startedAt: Date.now()
    });
    setStore(updated);
    storeRef.current = updated;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.history.length]);

  const legalFromSelected = useMemo(() => {
    if (!selected) return [];
    return legalMovesFrom(state, selected);
  }, [selected, state]);

  const select = useCallback((sq: Square | null) => {
    if (!sq) { setSelected(null); return; }
    if (!isHumanControlledColor(mode, state.turn)) return;
    const p = pieceAt(state, sq);
    if (p && p.color === state.turn) setSelected(sq);
    else setSelected(null);
  }, [state, mode]);

  const tryMove = useCallback((from: Square, to: Square, promotion?: "Q" | "R" | "B" | "N" | "K", portalTo?: Square): boolean => {
    if (paused) return false;
    if (!isHumanControlledColor(mode, state.turn)) return false;
    const mover = state.turn;
    const candidates = legalMovesFrom(state, from).filter(
      (m) => m.to.file === to.file && m.to.rank === to.rank
    );
    if (candidates.length === 0) return false;
    let move = candidates[0];
    if (portalTo) {
      const portalMatch = candidates.find(
        (m) => m.isPortalEntry && m.portalTo && m.portalTo.file === portalTo.file && m.portalTo.rank === portalTo.rank
      );
      if (portalMatch) move = portalMatch;
    } else if (candidates.some((m) => m.promotion)) {
      move = candidates.find((m) => m.promotion === (promotion ?? "Q")) ?? candidates[0];
    }
    if (mode.kind === "speedrun" && !speedrunStarted) {
      speedrunClockRef.current = startSpeedrunClock(speedrunClockRef.current, performance.now());
      setSpeedrunStarted(true);
      if (mode.category.kind === "queen-chase") {
        queenDeadlineRef.current = performance.now() + 10000;
      }
    }
    if (
      mode.kind === "speedrun"
      && mode.category.kind === "queen-chase"
      && queenTarget
      && to.file === queenTarget.file
      && to.rank === queenTarget.rank
    ) {
      const now = performance.now();
      const nextHits = queenHits + 1;
      const queen = { file: to.file, rank: to.rank };
      const nextTarget = queenChaseTarget(mode.botSeed, nextHits, queen);
      queenDeadlineRef.current = Math.max(
        now,
        queenDeadlineRef.current ?? now + queenRemainingMs
      ) + 1000;
      setQueenRemainingMs(Math.max(0, queenDeadlineRef.current - now));
      setQueenHits(nextHits);
      setQueenTarget(nextTarget);
    }
    const moveIndex = state.history.length;
    const san = toSAN(state, move);
    const shouldRateMove =
      mode.kind !== "speedrun" && isHumanControlledColor(mode, mover);
    if (shouldRateMove) {
      updateRatedMoveCache(moveIndex, pendingRatedMove(move, moveIndex + 1, san), moveIndex + 1);
    }
    dispatch({ type: "make", move, san });
    setSelected(null);
    if (shouldRateMove) {
      window.setTimeout(() => {
        const liveMove = stateRef.current.history[moveIndex];
        if (!liveMove || !sameMove(liveMove, move)) return;
        const feedback = evaluateMoveFeedback(state, move, mode.kind === "santa");
        updateRatedMoveCache(moveIndex, {
          ...feedback,
          color: mover,
          moveNumber: moveIndex + 1,
          san
        }, stateRef.current.history.length);
        publishMoveFeedback(feedback, mover, moveIndex + 1, players[mover] ?? mover);
        if (feedback.sound && storeRef.current.settings.showMoveRatingPopup) playSound(feedback.sound, storeRef.current.settings.sound);
        if (mode.kind !== "santa" && !state.portals && !state.variant && !state.activeSquares && !state.customPiece && !state.customPieces) {
          void evaluateMoveFeedbackWithEngine(state, move).then((engineFeedback) => {
            const currentMove = stateRef.current.history[moveIndex];
            if (!currentMove || !sameMove(currentMove, move)) return;
            updateRatedMoveCache(moveIndex, {
              ...engineFeedback,
              color: mover,
              moveNumber: moveIndex + 1,
              san
            }, stateRef.current.history.length);
            setMoveFeedback((current) => {
              if (!current || current.color !== mover || current.moveNumber !== moveIndex + 1) return current;
              return {
                ...engineFeedback,
                color: mover,
                moveNumber: moveIndex + 1,
                playerName: players[mover] ?? mover
              };
            });
          }).catch(() => {
            // Keep the local evaluator result when Stockfish is unavailable.
          });
        }
      }, 0);
    }
    return true;
  }, [
    state, paused, mode, players, publishMoveFeedback, updateRatedMoveCache,
    speedrunStarted, queenTarget, queenHits, queenRemainingMs
  ]);

  const replayLastMove = useCallback(() => {
    if (state.history.length === 0) return;
    setLastMoveReplayNonce((n) => n + 1);
  }, [state.history.length]);

  const undo = useCallback(() => {
    if (mode.kind === "speedrun") return;
    let undoCount = botLevelOf(mode) !== null ? 2 : 1;
    if (mode.kind === "four-player") {
      if ((["w", "u", "b", "r"] as const).every((color) => !isHumanControlledColor(mode, color))) {
        setPaused(true);
      } else {
        undoCount = 0;
        for (let i = state.history.length - 1; i >= 0; i--) {
          undoCount++;
          if (isHumanControlledColor(mode, state.history[i].color)) break;
        }
      }
    }
    const nextHistoryLength = Math.max(0, state.history.length - undoCount);
    const nextCache = ratedMoveCacheRef.current.slice(0, nextHistoryLength);
    ratedMoveCacheRef.current = nextCache;
    syncMoveGradesFromCache(nextCache, nextHistoryLength);
    setRatedMovesVersion((version) => version + 1);
    // Undo twice if playing a bot and it's the human's turn (to remove bot reply + own move).
    for (let i = 0; i < undoCount; i++) dispatch({ type: "undo" });
    setSelected(null);
    queuedMoveSoundRef.current = null;
    setMoveFeedback(null);
    setGamePerformance(blankGamePerformance());
  }, [mode, state.history, syncMoveGradesFromCache]);

  const newGame = useCallback((m: Mode, p?: Partial<Players>, opts?: NewGameOptions) => {
    const suppliedLayout = opts?.customGame ?? opts?.boardLayout;
    const customBase = suppliedLayout ? customBoardState(suppliedLayout, m.kind === "extreme" ? "extreme" : undefined) : null;
    if (customBase && (m.kind === "extreme" || m.kind === "santa")) {
      if (kingsOf(customBase, "w").length !== 1 || kingsOf(customBase, "b").length !== 1) {
        window.alert("This board needs exactly one king on each side.");
        return false;
      }
      if (inCheck(customBase, "b")) {
        window.alert("Black starts in check on this board. Move the pieces or kings in Board Designer so Black can start safely when White moves first.");
        return false;
      }
    }
    if (
      !opts?.replaceConfirmed &&
      result.kind === "ongoing" &&
      state.history.length > 0 &&
      typeof window !== "undefined" &&
      !window.confirm("Start a new game? Your current game will be replaced. Cancel to keep your current game.")
    ) {
      return false;
    }
    clearActiveSession();
    setHasCurrentGame(true);
    noTimerRef.current = false;
    if (opts?.timerSeconds !== undefined && opts.timerSeconds !== storeRef.current.settings.timerSeconds) {
      const updated = cloneStore(storeRef.current);
      updateSettings(updated, { timerSeconds: opts.timerSeconds });
      setStore(updated);
      storeRef.current = updated;
    }
    setMode(m);
    const defaultW = activeProfile?.name ?? "White";
    const defaultB =
      botLevelOf(m) !== null
        ? `Bot Lv ${botLevelOf(m)}`
        : m.kind === "portal" && typeof m.opponent !== "string" && m.opponent.kind === "bot"
          ? `Bot Lv ${m.opponent.level}`
          : m.kind === "custom" && typeof m.opponent !== "string" && m.opponent.kind === "bot"
            ? `Bot Lv ${m.opponent.level}`
            : "Player 2";
    setPlayers({
      w: p?.w ?? defaultW,
      b: m.kind === "santa" ? "Santa" : p?.b ?? defaultB,
      r: p?.r ?? "Red",
      u: p?.u ?? "Blue"
    });
    // Build initial board state
    let base: GameState;
    if (customBase) {
      base = customBase;
      if (m.kind === "portal") {
        base.portals = { w: [], b: [], max: m.portalMax ?? 2 };
        base.portalCreators = { w: m.creator, b: m.creator };
        base.portalAdjacencyRule = false;
      }
    } else if (m.kind === "extreme") {
      base = extremeInitialState();
    } else if (m.kind === "double-king") {
      base = doubleKingInitialState();
    } else if (m.kind === "medusa") {
      base = medusaInitialState();
    } else if (m.kind === "lava") {
      base = lavaInitialState();
    } else if (m.kind === "water") {
      base = waterInitialState();
    } else if (m.kind === "disappearing") {
      base = disappearingInitialState(undefined, m.passRemovedSquares);
    } else if (m.kind === "four-player") {
      base = fourPlayerInitialState();
    } else if (m.kind === "portal") {
      base = portalInitialState(m.creator, m.portalMax ?? 2);
    } else {
      base = initialState();
    }
    // For custom mode, X1 pieces are already on the board from the designer
    const fresh = m.kind === "custom" && !opts?.customGame
      ? withCustomPiece(base, m.customPiece!, (m as any).replaces ?? "N")
      : base;
    if (m.kind === "antichess") fresh.variant = "antichess";
    setActiveCustomGame(opts?.customGame ?? null);
    dispatch({ type: "new", initial: fresh });
    setSelected(null);
    setPaused(false);
    setLastMoveReplayNonce(0);
    moveGradesRef.current = { w: [], b: [] };
    ratedMoveCacheRef.current = [];
    setRatedMovesVersion((version) => version + 1);
    queuedMoveSoundRef.current = null;
    if (moveFeedbackTimeoutRef.current !== null) window.clearTimeout(moveFeedbackTimeoutRef.current);
    setMoveFeedback(null);
    setGamePerformance(blankGamePerformance());
    // Force the clock to use the freshest timer setting — the caller often
    // updates settings immediately before calling newGame (e.g. the New Game
    // screen), so reading storeRef gives us the value they just picked
    // instead of the stale closure-captured one.
    const t = m.kind === "santa" ? 0 : opts?.timerSeconds ?? storeRef.current.settings.timerSeconds;
    setTimeLeft(t > 0 ? t : Infinity);
    return true;
  }, [activeProfile, result.kind, state.history.length]);

  const forfeit = useCallback(() => {
    if (mode.kind !== "santa") dispatch({ type: "forfeit" });
  }, [mode.kind]);

  const newSpeedrun = useCallback((category: SpeedrunCategory, playerName?: string) => {
    const initial = createSpeedrunState(category);
    clearActiveSession();
    setHasCurrentGame(true);
    speedrunClockRef.current = { startedAt: null, stoppedAt: null };
    speedrunInitialStateRef.current = initial;
    speedrunMovesRef.current = [];
    speedrunCompletedRef.current = false;
    speedrunBotWaitMsRef.current = 0;
    speedrunBotWaitStartedRef.current = null;
    setSpeedrunStarted(false);
    setSpeedrunElapsed(0);
    setSpeedrunRank(null);
    setQueenHits(0);
    setQueenRemainingMs(10000);
    queenDeadlineRef.current = null;
    setQueenTarget(null);
    const botSeed = createBotSeed();
    if (category.kind === "queen-chase") {
      setQueenTarget(queenChaseTarget(botSeed, 0, { file: 3, rank: 3 }));
    }
    setMode({ kind: "speedrun", category, botSeed });
    setActiveCustomGame(null);
    setPlayers({
      w: playerName?.trim() || activeProfile?.name || "Player",
      b: category.kind === "knight-tour" || category.kind === "piece-tour" || category.kind === "pawn-solo"
        ? "Challenge"
        : `Bot${category.kind === "checkmate" ? ` Lv ${category.botLevel}` : " defender"}`
    });
    noTimerRef.current = true;
    dispatch({ type: "new", initial });
    setSelected(null);
    setHint(null);
    setPaused(false);
    setLastMoveReplayNonce(0);
    setMoveFeedback(null);
    setGamePerformance(blankGamePerformance());
    ratedMoveCacheRef.current = [];
    moveGradesRef.current = { w: [], b: [] };
    setRatedMovesVersion((version) => version + 1);
    setTimeLeft(Infinity);
  }, [activeProfile]);

  const loadPosition = useCallback((newState: GameState, p?: Partial<Players>, opts?: { noTimer?: boolean }) => {
    clearActiveSession();
    setHasCurrentGame(false);
    noTimerRef.current = !!opts?.noTimer;
    setMode({ kind: "two-player" });
    setActiveCustomGame(null);
    setPlayers({ w: p?.w ?? "You", b: p?.b ?? "Puzzle" });
    dispatch({ type: "set-state", state: newState });
    setSelected(null);
    setHint(null);
    setPaused(false);
    setLastMoveReplayNonce(0);
    moveGradesRef.current = { w: [], b: [] };
    ratedMoveCacheRef.current = [];
    setRatedMovesVersion((version) => version + 1);
    queuedMoveSoundRef.current = null;
    if (moveFeedbackTimeoutRef.current !== null) window.clearTimeout(moveFeedbackTimeoutRef.current);
    setMoveFeedback(null);
    setGamePerformance(blankGamePerformance());
    if (opts?.noTimer) setTimeLeft(Infinity);
  }, []);

  const togglePause = useCallback(() => {
    setPaused((p) => !p);
  }, []);

  const requestHint = useCallback(() => {
    (async () => {
      const best = await chooseBotMove(state, 5, { allowExternal: mode.kind === "bot", santa: mode.kind === "santa" });
      if (best) setHint(best);
    })();
  }, [state, mode.kind]);
  const clearHint = useCallback(() => setHint(null), []);
  const clearMoveFeedback = useCallback(() => {
    if (moveFeedbackTimeoutRef.current !== null) window.clearTimeout(moveFeedbackTimeoutRef.current);
    moveFeedbackTimeoutRef.current = null;
    setMoveFeedback(null);
  }, []);

  const setActiveProfile = useCallback((id: string | null) => {
    const updated = cloneStore(storeRef.current);
    updateSettings(updated, { activeProfileId: id });
    setStore(updated);
    storeRef.current = updated;
  }, []);

  const addProfile = useCallback((name: string): Profile => {
    const updated = cloneStore(storeRef.current);
    const p = createProfile(updated, name);
    setStore(updated);
    storeRef.current = updated;
    return p;
  }, []);

  const removeProfile = useCallback((id: string) => {
    const updated = cloneStore(storeRef.current);
    deleteProfile(updated, id);
    setStore(updated);
    storeRef.current = updated;
  }, []);

  const renamePlayer = useCallback((id: string, name: string) => {
    const updated = cloneStore(storeRef.current);
    renameProfile(updated, id, name);
    setStore(updated);
    storeRef.current = updated;
  }, []);

  const updateSetting = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    const updated = cloneStore(storeRef.current);
    updateSettings(updated, { [key]: value } as Partial<Settings>);
    setStore(updated);
    // Keep ref in sync immediately so any synchronous code that runs right
    // after this (e.g. New Game screen's Start button: updateSetting → newGame)
    // sees the freshest settings.
    storeRef.current = updated;
    if (key === "showMoveRatingPopup" && !value) clearMoveFeedback();
  }, [clearMoveFeedback]);

  const recordPuzzleSolved = useCallback((puzzleId: string) => {
    if (!activeProfile) return;
    const updated = cloneStore(storeRef.current);
    storeRecordPuzzleSolved(updated, activeProfile.id, puzzleId);
    setStore(updated);
    storeRef.current = updated;
  }, [activeProfile]);

  const recordPuzzleAttempt = useCallback((puzzleId: string) => {
    if (!activeProfile) return;
    const updated = cloneStore(storeRef.current);
    storeRecordPuzzleAttempt(updated, activeProfile.id, puzzleId);
    setStore(updated);
    storeRef.current = updated;
  }, [activeProfile]);

  const value: GameCtx = {
    store, activeProfile, hasCurrentGame, state, gameHistory: stack, mode, activeCustomGame, players, selected, legalFromSelected, timeLeft, isBotThinking, result,
    speedrunElapsedMs: speedrunElapsed, speedrunStarted, speedrunRank,
    queenChaseTarget: queenTarget, queenChaseHits: queenHits,
    queenChaseRemainingMs: queenRemainingMs,
    paused, togglePause,
    select, tryMove, lastMoveReplayNonce, replayLastMove, undo, newGame, newSpeedrun, forfeit,
    loadPosition,
    recordPuzzleSolved, recordPuzzleAttempt,
    hint, requestHint, clearHint,
    moveFeedback, clearMoveFeedback, ratedMoves, gamePerformance,
    setActiveProfile, addProfile, removeProfile, renamePlayer, updateSetting
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function isInCheckNow(s: GameState): boolean {
  return s.variant !== "antichess" && inCheck(s, s.turn);
}

function cloneStore(s: Store): Store {
  return {
    profiles: s.profiles.map((p) => ({
      ...p,
      stats: {
        ...p.stats,
        byBotLevel: { ...p.stats.byBotLevel },
        badges: p.stats.badges.slice(),
        puzzleProgress: { ...(p.stats.puzzleProgress ?? {}) },
        performanceHistory: (p.stats.performanceHistory ?? []).map((record) => ({
          ...record,
          moveGrades: record.moveGrades?.slice()
        }))
      }
    })),
    settings: { ...s.settings },
    savedGames: { ...s.savedGames }
  };
}

function isHumanControlledColor(mode: Mode, color: Color): boolean {
  if (mode.kind === "extreme" || mode.kind === "antichess" || mode.kind === "double-king" || mode.kind === "medusa" || mode.kind === "lava" || mode.kind === "water" || mode.kind === "disappearing") return mode.opponent === "two-player" || color === "w";
  if (mode.kind === "four-player") return mode.bots?.[color] === undefined;
  if (mode.kind === "speedrun") return color === "w";
  if (mode.kind === "bot" || mode.kind === "santa") return color === "w";
  if (mode.kind === "portal") {
    if (typeof mode.opponent === "string") return true;
    return color === "w";
  }
  if (mode.kind === "custom") {
    if (mode.opponent === "two-player") return true;
    return color === "w";
  }
  return true;
}

export function describeGameOutcome(mode: Mode, result: GameCtx["result"], players: Players) {
  if (result.kind === "ongoing") return null;
  if (result.kind === "speedrun-complete") {
    return { tone: "win", title: "Speedrun complete!", reason: "", detail: "Your completed run has been added to the leaderboard.", emoji: "🏁" } as const;
  }
  if (result.kind === "speedrun-failed") {
    const pawnArmy = mode.kind === "speedrun" && mode.category.kind === "pawn-army";
    return {
      tone: "loss", title: pawnArmy ? "DNF" : "Run ended", reason: "",
      detail: pawnArmy ? "The defender captured your last pawn. This attempt was not added to the leaderboard."
        : "This attempt was not added to the leaderboard.", emoji: "↺"
    } as const;
  }
  if (result.kind === "checkmate" || result.kind === "timeout" || result.kind === "antichess") {
    const colors: Color[] = mode.kind === "four-player" ? ["w", "b", "r", "u"] : ["w", "b"];
    const humanColors = colors.filter((color) => isHumanControlledColor(mode, color));
    const perspective = humanColors.length === 1 ? humanColors[0] : null;
    const colorNames = { w: "White", b: "Black", r: "Red", u: "Blue" };
    const name = (color: Color) => players[color] || colorNames[color];
    const winner = result.winner;
    const loser = winner === "w" ? "b" : "w";
    const tone = perspective !== null && perspective !== winner ? "loss" : "win";
    const winnerLabel = colors.some((color) => color !== winner && name(color) === name(winner))
      ? colorNames[winner] : name(winner);
    const title = perspective === null ? `${winnerLabel} wins!` : tone === "win" ? "You win!" : "You lose!";
    let reason: string;
    let detail: string;
    if (result.kind === "checkmate") {
      reason = "Checkmate";
      if (mode.kind === "santa") {
        detail = winner === "w" ? "Santa checkmated you, so you win Santa Chess!" : "You checkmated Santa, so he wins Santa Chess.";
      } else if (mode.kind === "four-player") {
        detail = `${name(winner)} (${colorNames[winner]}) is the last player remaining.`;
      } else {
        detail = perspective === null ? `${name(winner)} (${colorNames[winner]}) checkmated ${name(loser)} (${colorNames[loser]}).`
          : tone === "win" ? `You checkmated ${name(loser)}.` : `${name(winner)} checkmated you.`;
      }
    } else if (result.kind === "timeout") {
      reason = "Time's up";
      detail = perspective === loser ? "You ran out of time while in check." : `${name(loser)} ran out of time while in check.`;
    } else {
      reason = "Antichess complete";
      detail = `${perspective === winner ? "You win" : `${name(winner)} wins`} by giving away every piece or becoming unable to move.`;
    }
    return { tone, title, reason, detail, emoji: tone === "win" ? "🏆" : "♚" } as const;
  }
  const draws = {
    stalemate: { reason: "Stalemate", detail: "No legal moves remain." },
    "fifty-move": { reason: "50-move rule", detail: "50 moves without a capture or pawn move." },
    threefold: { reason: "Threefold repetition", detail: "The same position was reached three times." },
    insufficient: { reason: "Insufficient material", detail: "Not enough pieces remain to checkmate." }
  };
  return { tone: "draw", title: "Draw", ...draws[result.kind], emoji: "🤝" } as const;
}

function blankGamePerformance(): { w: PlayerGamePerformance | null; b: PlayerGamePerformance | null } {
  return { w: null, b: null };
}

function toPlayerGamePerformance(
  color: Color,
  playerName: string,
  summary: GamePerformanceSummary,
  totalStars: number | null,
  mode: "bot" | "human"
): PlayerGamePerformance {
  return {
    ...summary,
    color,
    playerName,
    addedStars: summary.stars,
    totalStars,
    mode
  };
}

// Unused re-exports to keep bundler happy for tree-shaking consumers.
export type { Profile, Settings, Store };
