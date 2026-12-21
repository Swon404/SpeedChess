import { initialState, type Color, type CustomPieceDef, type GameState, type PieceType } from "./board";
import { legalMovesFrom, makeMove, gameResult } from "./rules";
import { toSAN } from "./notation";
import type {
  RecordedRunMove,
  SpeedrunCategory,
  SpeedrunRecord
} from "./speedrun";

const KEY = "speedchess.v1";
const ACTIVE_KEY = "speedchess.v1.active";
const SPEEDRUN_KEY = "speedchess.v1.speedruns";
const NEW_GAME_SETUP_KEY = "speedchess.v1.new-game-setup";
const DEFENDER_TYPES = new Set(["N", "B", "R", "Q"]);

export interface SavedCustomPiece {
  id: string;
  name: string;
  def: CustomPieceDef;
}

export interface SavedCustomSquare {
  rank: number;
  file: number;
  type: PieceType;
  customPieceId?: string;
}

export interface SavedBoardLayout {
  id: string;
  name: string;
  /** White's piece placement on ranks 0-3. Black is mirrored automatically. */
  squares: { rank: number; file: number; type: PieceType }[];
  width?: number;
  height?: number;
  activeSquares?: boolean[][];
}

export interface SavedCustomGame {
  id: string;
  name: string;
  /** White's piece placement on ranks 0-3. Black is mirrored automatically. */
  squares: SavedCustomSquare[];
  width?: number;
  height?: number;
  activeSquares?: boolean[][];
  /** Definitions for X1 pieces placed on the board, if any. */
  customPieces?: SavedCustomPiece[];
  /** Legacy single-definition support for older saves. */
  customPieceDef?: CustomPieceDef;
}

export type NewGameKind = "two-player" | "bot" | "santa" | "extreme" | "antichess" | "double-king" | "medusa" | "lava" | "water" | "disappearing" | "four-player" | "portal" | "custom";

export interface NewGameSetup {
  kind: NewGameKind;
  level: number;
  timer: number;
  whiteName: string;
  blackName: string;
  redName: string;
  blueName: string;
  variantOpponent: "bot" | "two-player";
  passRemovedSquares: boolean;
  fourBots: Record<Color, boolean>;
  portalCreator: PieceType;
  portalOpponentKind: "bot" | "two-player";
  portalMax: 1 | 2 | 3;
  customGameId: string | null;
  customOpponent: "bot" | "two-player";
}

export function loadNewGameSetup(): Partial<NewGameSetup> {
  try {
    const raw = localStorage.getItem(NEW_GAME_SETUP_KEY);
    if (!raw) return {};
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) throw new Error("New Game setup is not an object");
    const setup: Partial<NewGameSetup> = {};
    const kinds: NewGameKind[] = ["two-player", "bot", "santa", "extreme", "antichess", "double-king", "medusa", "lava", "water", "disappearing", "four-player", "portal", "custom"];
    if (typeof value.kind === "string" && kinds.includes(value.kind as NewGameKind)) setup.kind = value.kind as NewGameKind;
    if (typeof value.level === "number" && Number.isInteger(value.level) && value.level >= 1 && value.level <= 20) setup.level = value.level;
    if (typeof value.timer === "number" && Number.isSafeInteger(value.timer) && value.timer >= 0) setup.timer = value.timer;
    for (const name of ["whiteName", "blackName", "redName", "blueName"] as const) {
      if (typeof value[name] === "string" && value[name].length <= 24) setup[name] = value[name];
    }
    if (value.variantOpponent === "bot" || value.variantOpponent === "two-player") setup.variantOpponent = value.variantOpponent;
    if (typeof value.passRemovedSquares === "boolean") setup.passRemovedSquares = value.passRemovedSquares;
    if (isRecord(value.fourBots) && typeof value.fourBots.w === "boolean" && typeof value.fourBots.u === "boolean"
      && typeof value.fourBots.b === "boolean" && typeof value.fourBots.r === "boolean") {
      setup.fourBots = { w: value.fourBots.w, u: value.fourBots.u, b: value.fourBots.b, r: value.fourBots.r };
    }
    if (value.portalCreator === "Q" || value.portalCreator === "R" || value.portalCreator === "B" || value.portalCreator === "N" || value.portalCreator === "K") setup.portalCreator = value.portalCreator;
    if (value.portalOpponentKind === "bot" || value.portalOpponentKind === "two-player") setup.portalOpponentKind = value.portalOpponentKind;
    if (value.portalMax === 1 || value.portalMax === 2 || value.portalMax === 3) setup.portalMax = value.portalMax;
    if (typeof value.customGameId === "string" || value.customGameId === null) setup.customGameId = value.customGameId;
    if (value.customOpponent === "bot" || value.customOpponent === "two-player") setup.customOpponent = value.customOpponent;
    return setup;
  } catch (error) {
    console.error("SpeedChess could not load New Game settings.", error);
    return {};
  }
}

export function saveNewGameSetup(setup: NewGameSetup): void {
  try {
    localStorage.setItem(NEW_GAME_SETUP_KEY, JSON.stringify(setup));
  } catch (error) {
    console.error("SpeedChess could not save New Game settings.", error);
  }
}

export interface Profile {
  id: string;
  name: string;
  createdAt: number;
  stats: ProfileStats;
}

export interface ProfileStats {
  wins: number;
  losses: number;
  draws: number;
  rating: number; // simple Elo-lite, starts at 800
  byBotLevel: Record<number, { wins: number; losses: number; draws: number }>;
  puzzlesSolved: number;
  streak: number;
  badges: string[];
  /** Per-puzzle attempt + completion record, keyed by puzzle id. */
  puzzleProgress?: Record<string, { solved: boolean; attempts: number; solvedAt?: number }>;
  totalStars?: number;
  performanceHistory?: PerformanceRecord[];
}

export type PerformanceMode = "bot" | "human";

export interface PerformanceRecord {
  playedAt: number;
  mode: PerformanceMode;
  botLevel?: number;
  outcome: "win" | "loss" | "draw";
  stars: number;
  score: number;
  moveGrades?: number[];
  timerSeconds?: number;
}

export interface PerformanceWindowSummary {
  games: number;
  stars: number;
  rating: number;
}

export interface ProfilePerformanceSummary {
  overall: PerformanceWindowSummary;
  last7Days: PerformanceWindowSummary;
  last30Days: PerformanceWindowSummary;
}

export type BoardTheme = "wood" | "blue" | "green" | "neon";
export type PieceSet = "classic" | "modern" | "neon";
export type AnimationSpeed = "normal" | "slow" | "very-slow";

export interface Settings {
  activeProfileId: string | null;
  timerSeconds: number; // 0 = off
  animationSpeed: AnimationSpeed;
  rotateBlackPiecesFixedBoard: boolean;
  theme: BoardTheme;
  pieceSet: PieceSet;
  sound: boolean;
  haptics: boolean;
  autoFlip: boolean;
  showThreats: boolean;
  showMoveRatingPopup: boolean;
  explodeOnCapture: boolean;
  portalCreatorDefault: PieceType;
  portalOpponentDefault: "two-player" | "bot";
  portalMaxDefault: 1 | 2 | 3;
  savedCustomPieces: SavedCustomPiece[];
  savedBoardLayouts: SavedBoardLayout[];
  savedCustomGames: SavedCustomGame[];
  lastCustomPieceId?: string;
  lastBoardLayoutId?: string;
  lastCustomGameId?: string;
}

export interface SavedGame {
  state: GameState;
  mode: "two-player" | "bot";
  botLevel?: number;
  players: { w: string; b: string }; // profile ids or display names
  timerSeconds: number;
  startedAt: number;
}

export interface Store {
  profiles: Profile[];
  settings: Settings;
  savedGames: Record<string, SavedGame>; // keyed by profile id
}

const DEFAULT_SETTINGS: Settings = {
  activeProfileId: null,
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
};

function normalizePieceSet(value: unknown): PieceSet {
  if (value === "classic" || value === "modern" || value === "neon") return value;
  return "neon";
}

function normalizePortalCreator(value: unknown): PieceType {
  if (value === "Q" || value === "R" || value === "B" || value === "N" || value === "K") return value;
  return "N";
}

function normalizePortalOpponent(value: unknown): "two-player" | "bot" {
  if (value === "two-player" || value === "bot") return value;
  return "bot";
}

function normalizePortalMax(value: unknown): 1 | 2 | 3 {
  if (value === 1 || value === 2 || value === 3) return value;
  return 2;
}

function normalizeSavedCustomPiece(value: unknown): SavedCustomPiece | null {
  if (!value || typeof value !== "object") return null;
  const piece = value as Partial<SavedCustomPiece>;
  if (typeof piece.id !== "string" || typeof piece.name !== "string" || !piece.def) return null;
  return piece as SavedCustomPiece;
}

function normalizeSavedCustomGame(value: unknown): SavedCustomGame | null {
  if (!value || typeof value !== "object") return null;
  const game = value as Partial<SavedCustomGame>;
  if (typeof game.id !== "string" || typeof game.name !== "string" || !Array.isArray(game.squares)) return null;
  const squares = game.squares
    .filter((sq): sq is SavedCustomSquare => Boolean(sq && typeof sq === "object"))
    .map((sq) => ({
      rank: sq.rank,
      file: sq.file,
      type: sq.type,
      customPieceId: sq.customPieceId
    }))
    .filter((sq) => typeof sq.rank === "number" && typeof sq.file === "number" && typeof sq.type === "string");
  const customPieces = Array.isArray(game.customPieces)
    ? game.customPieces.map(normalizeSavedCustomPiece).filter((piece): piece is SavedCustomPiece => Boolean(piece))
    : undefined;
  const width = typeof game.width === "number" ? Math.max(4, Math.min(20, Math.round(game.width))) : 8;
  const height = typeof game.height === "number" ? Math.max(4, Math.min(20, Math.round(game.height))) : 8;
  const activeSquares = Array.isArray(game.activeSquares)
    && game.activeSquares.length === height
    && game.activeSquares.every((row) =>
      Array.isArray(row)
      && row.length === width
      && row.every((active) => typeof active === "boolean")
    )
    ? game.activeSquares.map((row) => row.slice())
    : undefined;
  return {
    id: game.id,
    name: game.name,
    squares,
    width,
    height,
    customPieces,
    customPieceDef: game.customPieceDef,
    activeSquares
  };
}

function emptyStats(): ProfileStats {
  return {
    wins: 0, losses: 0, draws: 0, rating: 800,
    byBotLevel: {}, puzzlesSolved: 0, streak: 0, badges: [],
    puzzleProgress: {}, totalStars: 0, performanceHistory: []
  };
}

function clampStars(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 0;
  return Math.max(0, Math.min(5, n));
}

function clampScore(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function normalizeTimerSeconds(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.max(0, Math.round(value));
}

function normalizePerformanceMode(value: unknown): PerformanceMode {
  return value === "human" ? "human" : "bot";
}

function normalizePerformanceRecord(value: unknown): PerformanceRecord | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<PerformanceRecord>;
  const playedAt = typeof record.playedAt === "number" && Number.isFinite(record.playedAt)
    ? record.playedAt
    : Date.now();
  const outcome = record.outcome === "win" || record.outcome === "loss" || record.outcome === "draw"
    ? record.outcome
    : "draw";
  return {
    playedAt,
    mode: normalizePerformanceMode(record.mode),
    botLevel:
      typeof record.botLevel === "number" && Number.isFinite(record.botLevel)
        ? Math.max(1, Math.min(20, Math.round(record.botLevel)))
        : undefined,
    outcome,
    stars: clampStars(record.stars),
    score: clampScore(record.score),
    moveGrades: Array.isArray(record.moveGrades)
      ? record.moveGrades
          .map((grade) => clampStars(grade))
      : undefined,
    timerSeconds: normalizeTimerSeconds(record.timerSeconds)
  };
}

function normalizeStats(stats: Partial<ProfileStats> | undefined): ProfileStats {
  const base = emptyStats();
  return {
    wins: typeof stats?.wins === "number" ? stats.wins : base.wins,
    losses: typeof stats?.losses === "number" ? stats.losses : base.losses,
    draws: typeof stats?.draws === "number" ? stats.draws : base.draws,
    rating: typeof stats?.rating === "number" ? stats.rating : base.rating,
    byBotLevel: stats?.byBotLevel ?? base.byBotLevel,
    puzzlesSolved: typeof stats?.puzzlesSolved === "number" ? stats.puzzlesSolved : base.puzzlesSolved,
    streak: typeof stats?.streak === "number" ? stats.streak : base.streak,
    badges: Array.isArray(stats?.badges) ? stats.badges.slice() : base.badges,
    puzzleProgress: { ...(stats?.puzzleProgress ?? base.puzzleProgress) },
    totalStars: typeof stats?.totalStars === "number" ? stats.totalStars : base.totalStars,
    performanceHistory: Array.isArray(stats?.performanceHistory)
      ? stats.performanceHistory.map((record) => normalizePerformanceRecord(record)).filter((record): record is PerformanceRecord => !!record)
      : base.performanceHistory
  };
}

function performanceWeight(record: PerformanceRecord): number {
  if (record.mode !== "bot") return 1;
  const level = record.botLevel ?? 1;
  return 0.75 + (level - 1) * 0.05;
}

function averageScore(records: PerformanceRecord[]): number {
  if (records.length === 0) return 0;
  const weighted = records.reduce(
    (sum, record) => {
      const weight = performanceWeight(record);
      return {
        score: sum.score + clampScore(record.score) * weight,
        weight: sum.weight + weight
      };
    },
    { score: 0, weight: 0 }
  );
  return weighted.weight > 0 ? Math.round(weighted.score / weighted.weight) : 0;
}

function summarizeWindow(records: PerformanceRecord[]): PerformanceWindowSummary {
  return {
    games: records.length,
    stars: records.reduce((sum, record) => sum + clampStars(record.stars), 0),
    rating: averageScore(records)
  };
}

export function getPerformanceRecords(
  stats: ProfileStats,
  mode: PerformanceMode | "all" = "all"
): PerformanceRecord[] {
  const history = stats.performanceHistory ?? [];
  if (mode === "all") return history.slice();
  return history.filter((record) => record.mode === mode);
}

export function getPerformanceSummary(
  stats: ProfileStats,
  mode: PerformanceMode | "all" = "all",
  now = Date.now()
): ProfilePerformanceSummary {
  const records = getPerformanceRecords(stats, mode);
  const last7Cutoff = now - 7 * 24 * 60 * 60 * 1000;
  const last30Cutoff = now - 30 * 24 * 60 * 60 * 1000;
  return {
    overall: summarizeWindow(records),
    last7Days: summarizeWindow(records.filter((record) => record.playedAt >= last7Cutoff)),
    last30Days: summarizeWindow(records.filter((record) => record.playedAt >= last30Cutoff))
  };
}

export function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { profiles: [], settings: { ...DEFAULT_SETTINGS }, savedGames: {} };
    const parsed = JSON.parse(raw) as Store;
    const rawSettings = parsed.settings as Partial<Settings> | undefined;
    parsed.settings = {
      ...DEFAULT_SETTINGS,
      ...rawSettings,
      timerSeconds: normalizeTimerSeconds(rawSettings?.timerSeconds) ?? DEFAULT_SETTINGS.timerSeconds,
      pieceSet: normalizePieceSet(rawSettings?.pieceSet),
      portalCreatorDefault: normalizePortalCreator(rawSettings?.portalCreatorDefault),
      portalOpponentDefault: normalizePortalOpponent(rawSettings?.portalOpponentDefault),
      portalMaxDefault: normalizePortalMax(rawSettings?.portalMaxDefault),
      savedCustomPieces: Array.isArray(rawSettings?.savedCustomPieces)
        ? rawSettings.savedCustomPieces.map(normalizeSavedCustomPiece).filter((piece): piece is SavedCustomPiece => Boolean(piece))
        : [],
      savedBoardLayouts: Array.isArray(rawSettings?.savedBoardLayouts) ? rawSettings.savedBoardLayouts : [],
      savedCustomGames: Array.isArray(rawSettings?.savedCustomGames)
        ? rawSettings.savedCustomGames.map(normalizeSavedCustomGame).filter((game): game is SavedCustomGame => Boolean(game))
        : []
    };
    parsed.savedGames = parsed.savedGames ?? {};
    parsed.profiles = (parsed.profiles ?? []).map((profile) => ({
      ...profile,
      stats: normalizeStats(profile.stats)
    }));
    return parsed;
  } catch {
    return { profiles: [], settings: { ...DEFAULT_SETTINGS }, savedGames: {} };
  }
}

export function save(store: Store): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch (error) {
    console.error("SpeedChess could not save local game data.", error);
  }
}

export function createProfile(store: Store, name: string): Profile {
  const p: Profile = {
    id: crypto.randomUUID(),
    name: name.trim().slice(0, 24),
    createdAt: Date.now(),
    stats: emptyStats()
  };
  store.profiles.push(p);
  if (!store.settings.activeProfileId) store.settings.activeProfileId = p.id;
  save(store);
  return p;
}

export function deleteProfile(store: Store, id: string): void {
  store.profiles = store.profiles.filter((p) => p.id !== id);
  delete store.savedGames[id];
  if (store.settings.activeProfileId === id) {
    store.settings.activeProfileId = store.profiles[0]?.id ?? null;
  }
  save(store);
}

export function renameProfile(store: Store, id: string, name: string): void {
  const p = store.profiles.find((x) => x.id === id);
  if (p) {
    p.name = name.trim().slice(0, 24);
    save(store);
  }
}

export function getProfile(store: Store, id: string | null): Profile | null {
  if (!id) return null;
  return store.profiles.find((p) => p.id === id) ?? null;
}

export function updateSettings(store: Store, patch: Partial<Settings>): void {
  store.settings = { ...store.settings, ...patch };
  save(store);
}

/** Apply a game result to the active profile's stats. */
export function recordResult(
  store: Store,
  profileId: string,
  opponent: { kind: "human" } | { kind: "bot"; level: number },
  outcome: "win" | "loss" | "draw",
  performance?: { playedAt?: number; stars?: number; score?: number; moveGrades?: number[]; timerSeconds?: number }
): void {
  const p = store.profiles.find((x) => x.id === profileId);
  if (!p) return;
  p.stats = normalizeStats(p.stats);
  if (outcome === "win") { p.stats.wins++; p.stats.streak++; }
  else if (outcome === "loss") { p.stats.losses++; p.stats.streak = 0; }
  else { p.stats.draws++; }
  const record: PerformanceRecord = {
    playedAt: performance?.playedAt ?? Date.now(),
    mode: opponent.kind === "bot" ? "bot" : "human",
    botLevel: opponent.kind === "bot" ? opponent.level : undefined,
    outcome,
    stars: clampStars(performance?.stars),
    score: clampScore(performance?.score),
    moveGrades: performance?.moveGrades?.map((grade) => clampStars(grade)),
    timerSeconds: normalizeTimerSeconds(performance?.timerSeconds)
  };
  p.stats.totalStars = (p.stats.totalStars ?? 0) + record.stars;
  p.stats.performanceHistory = [...(p.stats.performanceHistory ?? []), record];
  if (opponent.kind === "bot") {
    const key = opponent.level;
    const slot = p.stats.byBotLevel[key] ?? { wins: 0, losses: 0, draws: 0 };
    if (outcome === "win") slot.wins++;
    else if (outcome === "loss") slot.losses++;
    else slot.draws++;
    p.stats.byBotLevel[key] = slot;
    // Simple rating tweak vs bot
    const delta = outcome === "win" ? 15 + opponent.level * 3 : outcome === "loss" ? -(10 + (11 - opponent.level)) : 2;
    p.stats.rating = Math.max(100, p.stats.rating + delta);
  }
  awardBadges(p);
  save(store);
}

function awardBadges(p: Profile): void {
  const add = (b: string) => { if (!p.stats.badges.includes(b)) p.stats.badges.push(b); };
  if (p.stats.wins >= 1) add("first-win");
  if (p.stats.wins >= 5) add("five-wins");
  if (p.stats.streak >= 3) add("streak-3");
  if (p.stats.puzzlesSolved >= 1) add("first-puzzle");
  if (p.stats.puzzlesSolved >= 10) add("puzzle-ten");
  for (let lvl = 1; lvl <= 20; lvl++) {
    if ((p.stats.byBotLevel[lvl]?.wins ?? 0) > 0) add(`beat-bot-${lvl}`);
  }
}

export function saveActiveGame(store: Store, profileId: string, game: SavedGame | null): void {
  if (!game) delete store.savedGames[profileId];
  else store.savedGames[profileId] = game;
  save(store);
}

export function recordPuzzleSolved(
  store: Store,
  profileId: string | null,
  puzzleId?: string
): void {
  if (!profileId) return;
  const p = store.profiles.find((x) => x.id === profileId);
  if (!p) return;
  const progress = (p.stats.puzzleProgress ??= {});
  if (puzzleId) {
    const entry = progress[puzzleId] ?? { solved: false, attempts: 0 };
    entry.attempts++;
    const firstTime = !entry.solved;
    entry.solved = true;
    entry.solvedAt = Date.now();
    progress[puzzleId] = entry;
    if (firstTime) p.stats.puzzlesSolved++;
  } else {
    p.stats.puzzlesSolved++;
  }
  awardBadges(p);
  save(store);
}

export function recordPuzzleAttempt(
  store: Store,
  profileId: string | null,
  puzzleId: string
): void {
  if (!profileId) return;
  const p = store.profiles.find((x) => x.id === profileId);
  if (!p) return;
  const progress = (p.stats.puzzleProgress ??= {});
  const entry = progress[puzzleId] ?? { solved: false, attempts: 0 };
  entry.attempts++;
  progress[puzzleId] = entry;
  save(store);
}

export function getLeaderboard(store: Store): Profile[] {
  return store.profiles.slice().sort((a, b) => b.stats.rating - a.stats.rating);
}

// ---------------------------------------------------------------------------
// Active session persistence — survives page refresh / PWA relaunch.
// Stored under a separate key so it's cleared independently of the profile
// store (e.g. when the game ends).
// ---------------------------------------------------------------------------

export interface ActiveSession {
  mode:
    | { kind: "two-player" }
    | { kind: "bot"; level: number }
    | { kind: "santa"; level: number }
    | { kind: "extreme" | "antichess" | "double-king" | "medusa" | "lava" | "water" | "disappearing"; level: number; opponent?: "bot" | "two-player"; passRemovedSquares?: boolean }
    | { kind: "four-player"; bots?: Partial<Record<"w" | "b" | "r" | "u", number>> }
    | { kind: "portal"; opponent: "two-player" | { kind: "bot"; level: number }; creator: PieceType; adjacencyRule?: boolean; portalMax?: number }
    | { kind: "custom"; customPiece?: CustomPieceDef; opponent: "two-player" | { kind: "bot"; level: number } };

  customGame?: SavedCustomGame | null;
  players: { w: string; b: string; r?: string; u?: string };
  stack: GameState[]; // full history stack, so Undo still works
  timeLeft: number | null; // null === Infinity (timer off)
  savedAt: number;
}

const PIECE_TYPES = new Set<PieceType>(["P", "N", "B", "R", "Q", "K", "X1"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isSquare(value: unknown): value is { file: number; rank: number } {
  return isRecord(value)
    && Number.isInteger(value.file)
    && Number.isInteger(value.rank);
}

function isStoneEntry(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const piece = value.piece;
  return isSquare(value) && (piece === undefined || (
    isRecord(piece) && typeof piece.type === "string"
    && PIECE_TYPES.has(piece.type as PieceType) && isColor(piece.color)
  ));
}

function isColor(value: unknown): value is "w" | "b" | "r" | "u" {
  return value === "w" || value === "b" || value === "r" || value === "u";
}

function isMove(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return isSquare(value.from)
    && isSquare(value.to)
    && typeof value.piece === "string"
    && PIECE_TYPES.has(value.piece as PieceType)
    && isColor(value.color)
    && (value.promotion === undefined
      || (typeof value.promotion === "string" && PIECE_TYPES.has(value.promotion as PieceType)))
    && (value.portalTo === undefined || isSquare(value.portalTo));
}

function isCustomPieceDef(value: unknown): value is CustomPieceDef {
  if (!isRecord(value)) return false;
  const direction = (entry: unknown) =>
    Array.isArray(entry)
    && entry.length === 2
    && entry.every(Number.isFinite);
  return typeof value.animal === "string"
    && typeof value.label === "string"
    && Array.isArray(value.stepDirs)
    && value.stepDirs.every(direction)
    && Array.isArray(value.slideDirs)
    && value.slideDirs.every(direction)
    && Array.isArray(value.leapPatterns)
    && value.leapPatterns.every(direction)
    && typeof value.maxRange === "number"
    && Number.isFinite(value.maxRange);
}

function isPortals(value: unknown): value is GameState["portals"] {
  return isRecord(value)
    && Array.isArray(value.w)
    && value.w.every(isSquare)
    && Array.isArray(value.b)
    && value.b.every(isSquare)
    && typeof value.max === "number"
    && Number.isFinite(value.max);
}

function normalizeGameState(value: unknown): GameState | null {
  if (!isRecord(value) || !Array.isArray(value.board)) return null;
  const board = value.board;
  if (board.length < 4 || board.length > 20) return null;
  const width = Array.isArray(board[0]) ? board[0].length : 0;
  if (width < 4 || width > 20) return null;
  let activeSquares: boolean[][] | undefined;
  if (value.activeSquares !== undefined) {
    if (
      !Array.isArray(value.activeSquares)
      || value.activeSquares.length !== board.length
      || !value.activeSquares.every(
        (row) => Array.isArray(row)
          && row.length === width
          && row.every((active) => typeof active === "boolean")
      )
    ) return null;
    activeSquares = value.activeSquares as boolean[][];
  }
  if (
    value.eliminatedColors !== undefined
    && (!Array.isArray(value.eliminatedColors) || !value.eliminatedColors.every(isColor))
  ) return null;
  if (
    value.removedSquares !== undefined
    && (!Array.isArray(value.removedSquares) || !value.removedSquares.every(isSquare))
  ) return null;
  if (
    value.disappearanceSeed !== undefined
    && (typeof value.disappearanceSeed !== "number" || !Number.isFinite(value.disappearanceSeed))
  ) return null;
  if (
    value.waterSquares !== undefined
    && (
      !Array.isArray(value.waterSquares)
      || !value.waterSquares.every((water) =>
        isRecord(water)
        && Number.isInteger(water.file)
        && Number.isInteger(water.rank)
        && typeof water.turnsLeft === "number"
        && Number.isInteger(water.turnsLeft)
        && water.turnsLeft >= 0
        && water.turnsLeft <= 3
      )
    )
  ) return null;
  if (
    value.lavaSquares !== undefined
    && (!Array.isArray(value.lavaSquares) || !value.lavaSquares.every(isSquare))
  ) return null;
  for (let rank = 0; rank < board.length; rank++) {
    const row = board[rank];
    if (!Array.isArray(row) || row.length !== width) return null;
    for (let file = 0; file < row.length; file++) {
      const piece = row[file];
      if (piece === null) continue;
      if (
        !isRecord(piece)
        || typeof piece.type !== "string"
        || !PIECE_TYPES.has(piece.type as PieceType)
        || !isColor(piece.color)
        || (piece.customId !== undefined && typeof piece.customId !== "string")
        || (piece.kingId !== undefined && piece.kingId !== "red" && piece.kingId !== "blue")
        || (piece.medusa !== undefined && typeof piece.medusa !== "boolean")
        || (piece.medusaHome !== undefined && !isSquare(piece.medusaHome))
      ) return null;
      if (
        piece !== null
        && activeSquares
        && !activeSquares[rank][file]
      ) return null;
    }
  }
  if (!isColor(value.turn) || !Array.isArray(value.history) || !value.history.every(isMove)) {
    return null;
  }
  if (!isRecord(value.castling)) return null;
  if (
    typeof value.castling.wK !== "boolean"
    || typeof value.castling.wQ !== "boolean"
    || typeof value.castling.bK !== "boolean"
    || typeof value.castling.bQ !== "boolean"
  ) return null;
  if (typeof value.halfmove !== "number" || !Number.isFinite(value.halfmove)) return null;
  if (typeof value.fullmove !== "number" || !Number.isFinite(value.fullmove)) return null;
  if (value.enPassant !== null && !isSquare(value.enPassant)) return null;
  if (value.timedOutWinner !== undefined && !isColor(value.timedOutWinner)) return null;
  if (value.singlePlayer !== undefined && typeof value.singlePlayer !== "boolean") return null;
  if (
    value.variant !== undefined
    && value.variant !== "antichess"
    && value.variant !== "extreme"
    && value.variant !== "double-king"
    && value.variant !== "medusa"
    && value.variant !== "lava"
    && value.variant !== "water"
    && value.variant !== "disappearing"
    && value.variant !== "four-player"
  ) return null;
  if (
    value.stoneSquares !== undefined
    && (!Array.isArray(value.stoneSquares) || !value.stoneSquares.every(isStoneEntry))
  ) return null;
  if (value.passRemovedSquares !== undefined && typeof value.passRemovedSquares !== "boolean") return null;
  if (value.customPiece !== undefined && !isCustomPieceDef(value.customPiece)) return null;
  if (
    value.customPieces !== undefined
    && (
      !isRecord(value.customPieces)
      || !Object.values(value.customPieces).every(isCustomPieceDef)
    )
  ) return null;
  if (value.portals !== undefined && !isPortals(value.portals)) return null;
  if (
    value.portalCreators !== undefined
    && (
      !isRecord(value.portalCreators)
      || typeof value.portalCreators.w !== "string"
      || !PIECE_TYPES.has(value.portalCreators.w as PieceType)
      || typeof value.portalCreators.b !== "string"
      || !PIECE_TYPES.has(value.portalCreators.b as PieceType)
    )
  ) return null;

  return {
    ...(value as unknown as GameState),
    board: board as GameState["board"],
    activeSquares: activeSquares?.map((row) => row.slice()),
    history: value.history as GameState["history"],
    forfeits: Array.isArray(value.forfeits)
      ? value.forfeits.filter((entry): entry is number => Number.isInteger(entry))
      : [],
    positionKeys: Array.isArray(value.positionKeys)
      ? value.positionKeys.filter((entry): entry is string => typeof entry === "string")
      : []
  };
}

function isActiveMode(value: unknown): value is ActiveSession["mode"] {
  if (!isRecord(value)) return false;
  if (value.kind === "two-player") return true;
  if (value.kind === "bot" || value.kind === "santa") {
    return typeof value.level === "number" && Number.isFinite(value.level);
  }
  if (value.kind === "extreme" || value.kind === "antichess" || value.kind === "double-king" || value.kind === "medusa" || value.kind === "lava" || value.kind === "water" || value.kind === "disappearing") {
    return typeof value.level === "number" && Number.isFinite(value.level)
      && (value.opponent === undefined || value.opponent === "bot" || value.opponent === "two-player")
      && (value.passRemovedSquares === undefined || typeof value.passRemovedSquares === "boolean");
  }
  if (value.kind === "four-player") {
    return value.bots === undefined || (isRecord(value.bots)
      && Object.entries(value.bots).every(([color, level]) =>
        isColor(color) && typeof level === "number" && Number.isInteger(level) && level >= 1 && level <= 20));
  }
  if (value.kind !== "portal" && value.kind !== "custom") return false;
  if (typeof value.opponent === "string") {
    if (value.opponent !== "two-player") return false;
  } else if (
    !isRecord(value.opponent)
    || value.opponent.kind !== "bot"
    || typeof value.opponent.level !== "number"
    || !Number.isFinite(value.opponent.level)
  ) {
    return false;
  }
  if (value.kind === "portal") {
    return typeof value.creator === "string" && PIECE_TYPES.has(value.creator as PieceType);
  }
  return value.customPiece === undefined || isCustomPieceDef(value.customPiece);
}

export function loadActiveSession(): ActiveSession | null {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      !isRecord(parsed)
      || !isActiveMode(parsed.mode)
      || !isRecord(parsed.players)
      || typeof parsed.players.w !== "string"
      || typeof parsed.players.b !== "string"
      || (parsed.players.r !== undefined && typeof parsed.players.r !== "string")
      || (parsed.players.u !== undefined && typeof parsed.players.u !== "string")
      || !Array.isArray(parsed.stack)
      || parsed.stack.length === 0
      || (parsed.timeLeft !== null
        && (typeof parsed.timeLeft !== "number" || !Number.isFinite(parsed.timeLeft)))
      || typeof parsed.savedAt !== "number"
      || !Number.isFinite(parsed.savedAt)
    ) {
      clearActiveSession();
      return null;
    }
    const stack = parsed.stack.map(normalizeGameState);
    if (stack.some((state) => state === null)) {
      clearActiveSession();
      return null;
    }
    // Old Santa sessions used antichess rules. Keep the longest legal standard
    // chess prefix so a refresh can resume the game under the corrected rules.
    let restoredStack = stack as GameState[];
    if (parsed.mode.kind === "santa" && restoredStack.some((state) => state.variant === "antichess")) {
      const history = restoredStack[restoredStack.length - 1].history;
      let state = initialState();
      restoredStack = [state];
      for (const oldMove of history) {
        if (oldMove.from.file < 0 || gameResult(state).kind !== "ongoing") break;
        const move = legalMovesFrom(state, oldMove.from).find((candidate) =>
          candidate.to.file === oldMove.to.file && candidate.to.rank === oldMove.to.rank && candidate.promotion === oldMove.promotion);
        if (!move) break;
        state = makeMove(state, { ...move, san: toSAN(state, move) });
        restoredStack.push(state);
      }
    }
    return {
      mode: parsed.mode,
      customGame: normalizeSavedCustomGame(parsed.customGame),
      players: {
        w: parsed.players.w,
        b: parsed.players.b,
        r: parsed.players.r as string | undefined,
        u: parsed.players.u as string | undefined
      },
      stack: restoredStack,
      timeLeft: parsed.mode.kind === "santa" || parsed.timeLeft === null
        ? null
        : Math.max(0, parsed.timeLeft as number),
      savedAt: parsed.savedAt
    };
  } catch {
    return null;
  }
}

export function saveActiveSession(s: ActiveSession): void {
  try { localStorage.setItem(ACTIVE_KEY, JSON.stringify(s)); } catch { /* ignore quota */ }
}

export function clearActiveSession(): void {
  try { localStorage.removeItem(ACTIVE_KEY); } catch { /* ignore */ }
}

function normalizeSpeedrunCategory(value: unknown): SpeedrunCategory | null {
  if (!isRecord(value) || typeof value.kind !== "string") return null;
  if (value.kind === "checkmate") {
    if (
      !Number.isInteger(value.botLevel)
      || (value.botLevel as number) < 1
      || (value.botLevel as number) > 20
    ) return null;
    return { kind: "checkmate", botLevel: value.botLevel as number };
  }
  if (value.kind === "pawn-solo") return { kind: "pawn-solo" };
  if (value.kind === "pawn-army") {
    if (
      typeof value.defender !== "string"
      || !DEFENDER_TYPES.has(value.defender)
      || !Number.isInteger(value.quantity)
      || (value.quantity as number) < 1
      || (value.quantity as number) > 3
    ) return null;
    const botLevel = value.botLevel === undefined
      ? 5
      : Number.isInteger(value.botLevel)
        ? Math.max(1, Math.min(20, value.botLevel as number))
        : NaN;
    if (!Number.isInteger(botLevel)) return null;
    return {
      kind: "pawn-army",
      defender: value.defender as "N" | "B" | "R" | "Q",
      quantity: value.quantity as 1 | 2 | 3,
      botLevel
    };
  }
  if (value.kind === "knight-tour") return { kind: "knight-tour" };
  if (value.kind === "queen-chase") return { kind: "queen-chase" };
  if (
    value.kind === "piece-tour"
    && (value.piece === "N" || value.piece === "R" || value.piece === "Q")
  ) return { kind: "piece-tour", piece: value.piece };
  return null;
}

function normalizeRecordedRunMove(value: unknown): RecordedRunMove | null {
  if (
    !isRecord(value)
    || !isMove(value.move)
    || typeof value.elapsedMs !== "number"
    || !Number.isFinite(value.elapsedMs)
    || value.elapsedMs < 0
  ) return null;
  return {
    move: value.move as RecordedRunMove["move"],
    elapsedMs: value.elapsedMs,
    targetAfter: isSquare(value.targetAfter) ? value.targetAfter : undefined,
    timeAfterMs: typeof value.timeAfterMs === "number" && Number.isFinite(value.timeAfterMs)
      ? Math.max(0, value.timeAfterMs)
      : undefined
  };
}

function normalizeSpeedrunRecord(value: unknown): SpeedrunRecord | null {
  if (!isRecord(value)) return null;
  const category = normalizeSpeedrunCategory(value.category);
  const initialState = normalizeGameState(value.initialState);
  if (
    !category
    || !initialState
    || typeof value.id !== "string"
    || (value.profileId !== null && typeof value.profileId !== "string")
    || typeof value.playerName !== "string"
    || typeof value.elapsedMs !== "number"
    || !Number.isFinite(value.elapsedMs)
    || value.elapsedMs < 0
    || !Number.isInteger(value.moveCount)
    || (value.moveCount as number) < 0
    || typeof value.completedAt !== "number"
    || !Number.isFinite(value.completedAt)
    || !Array.isArray(value.moves)
  ) return null;
  const moves = value.moves.map(normalizeRecordedRunMove);
  if (moves.some((move) => move === null)) return null;
  return {
    id: value.id,
    profileId: value.profileId,
    playerName: value.playerName.slice(0, 24),
    category,
    elapsedMs: value.elapsedMs,
    moveCount: value.moveCount as number,
    completedAt: value.completedAt,
    initialState,
    moves: moves as RecordedRunMove[],
    botSeed: typeof value.botSeed === "number" && Number.isFinite(value.botSeed)
      ? value.botSeed >>> 0
      : undefined,
    boardTheme: value.boardTheme === "wood"
      || value.boardTheme === "blue"
      || value.boardTheme === "green"
      || value.boardTheme === "neon"
        ? value.boardTheme
        : "neon",
    pieceSet: value.pieceSet === "classic"
      || value.pieceSet === "modern"
      || value.pieceSet === "neon"
        ? value.pieceSet
        : "neon"
  };
}

export function loadSpeedrunRecords(): SpeedrunRecord[] {
  try {
    const raw = localStorage.getItem(SPEEDRUN_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeSpeedrunRecord)
      .filter((run): run is SpeedrunRecord => run !== null);
  } catch {
    return [];
  }
}

export function saveSpeedrunRecord(run: SpeedrunRecord): void {
  const runs = loadSpeedrunRecords();
  const next = [run, ...runs.filter((existing) => existing.id !== run.id)];
  try {
    localStorage.setItem(SPEEDRUN_KEY, JSON.stringify(next.slice(0, 500)));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("speedchess:run-saved", { detail: run }));
    }
  } catch (error) {
    console.error("SpeedChess could not save the completed run.", error);
  }
}

// ---------------------------------------------------------------------------
// Custom piece + board layout CRUD
// ---------------------------------------------------------------------------

export function saveCustomPiece(store: Store, piece: SavedCustomPiece): void {
  const existing = store.settings.savedCustomPieces.findIndex((p) => p.id === piece.id);
  if (existing >= 0) {
    store.settings.savedCustomPieces = store.settings.savedCustomPieces.map((p, i) =>
      i === existing ? piece : p
    );
  } else {
    store.settings.savedCustomPieces = [...store.settings.savedCustomPieces, piece];
  }
  store.settings.lastCustomPieceId = piece.id;
  save(store);
}

export function deleteCustomPiece(store: Store, id: string): void {
  store.settings.savedCustomPieces = store.settings.savedCustomPieces.filter((p) => p.id !== id);
  if (store.settings.lastCustomPieceId === id) {
    store.settings.lastCustomPieceId = store.settings.savedCustomPieces[0]?.id;
  }
  save(store);
}

export function saveBoardLayout(store: Store, layout: SavedBoardLayout): void {
  const existing = store.settings.savedBoardLayouts.findIndex((l) => l.id === layout.id);
  if (existing >= 0) {
    store.settings.savedBoardLayouts = store.settings.savedBoardLayouts.map((l, i) =>
      i === existing ? layout : l
    );
  } else {
    store.settings.savedBoardLayouts = [...store.settings.savedBoardLayouts, layout];
  }
  store.settings.lastBoardLayoutId = layout.id;
  save(store);
}

export function deleteBoardLayout(store: Store, id: string): void {
  store.settings.savedBoardLayouts = store.settings.savedBoardLayouts.filter((l) => l.id !== id);
  if (store.settings.lastBoardLayoutId === id) {
    store.settings.lastBoardLayoutId = store.settings.savedBoardLayouts[0]?.id;
  }
  save(store);
}

export function saveCustomGame(store: Store, game: SavedCustomGame): void {
  const existing = store.settings.savedCustomGames.findIndex((g) => g.id === game.id);
  if (existing >= 0) {
    store.settings.savedCustomGames = store.settings.savedCustomGames.map((g, i) =>
      i === existing ? game : g
    );
  } else {
    store.settings.savedCustomGames = [...store.settings.savedCustomGames, game];
  }
  store.settings.lastCustomGameId = game.id;
  save(store);
}

export function deleteCustomGame(store: Store, id: string): void {
  store.settings.savedCustomGames = store.settings.savedCustomGames.filter((g) => g.id !== id);
  if (store.settings.lastCustomGameId === id) {
    store.settings.lastCustomGameId = store.settings.savedCustomGames[0]?.id;
  }
  save(store);
}
