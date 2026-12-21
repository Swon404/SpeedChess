import type { SavedBoardLayout, SavedCustomGame } from "./storage";

// Core types for the chess engine.
// Board is an 8x8 array indexed [rank 0..7][file 0..7] where rank 0 is white's back rank.

export type Color = "w" | "b" | "r" | "u";
export type PieceType = "P" | "N" | "B" | "R" | "Q" | "K" | "X1";

export type AnimalId =
  | "camel" | "cat" | "trex" | "dog" | "creeper"
  | "gd-yellow" | "gd-red" | "dragon" | "lion"
  | "eagle" | "wolf" | "frog" | "unicorn";

/**
 * Definition of a custom (X1) piece for Custom Piece Chess mode.
 * Directions use [fileDelta, rankDelta] convention (same as rules.ts Dir).
 */
export interface CustomPieceDef {
  animal: AnimalId;
  label: string;
  /** One-square moves blocked by intervening pieces. */
  stepDirs: [number, number][];
  /** Multi-square rays blocked by first piece encountered. Capped at maxRange. */
  slideDirs: [number, number][];
  /** Fixed-offset jumps that ignore blocking pieces (like a knight). */
  leapPatterns: [number, number][];
  /** Maximum distance for slideDirs rays; 8 = unlimited. */
  maxRange: number;
}

export interface Piece {
  type: PieceType;
  color: Color;
  customId?: string;
  kingId?: "red" | "blue";
  medusa?: boolean;
  medusaHome?: Square;
}

export type Square = { file: number; rank: number };
export interface StoneSquare extends Square {
  piece?: Piece;
}
export interface WaterState extends Square {
  turnsLeft: number;
}

export interface Move {
  from: Square;
  to: Square;
  piece: PieceType;
  color: Color;
  captured?: PieceType;
  promotion?: PieceType;
  isEnPassant?: boolean;
  isCastle?: "K" | "Q";
  /** Portal Chess: this move LANDS on an active portal and the piece teleports. */
  isPortalEntry?: boolean;
  /** Portal Chess: final landing square after teleport (when isPortalEntry). */
  portalTo?: Square;
  san?: string;
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface GameState {
  board: (Piece | null)[][];
  /** Active square mask. Undefined means every coordinate is playable. */
  activeSquares?: boolean[][];
  variant?: "extreme" | "antichess" | "double-king" | "medusa" | "lava" | "water" | "disappearing" | "four-player";
  stoneSquares?: StoneSquare[];
  lavaSquares?: Square[];
  waterSquares?: WaterState[];
  removedSquares?: Square[];
  disappearanceSeed?: number;
  passRemovedSquares?: boolean;
  eliminatedColors?: Color[];
  turn: Color;
  castling: CastlingRights;
  enPassant: Square | null;
  halfmove: number;
  fullmove: number;
  history: Move[];
  // Forfeited moves (timeouts) captured as null entries in parallel history.
  forfeits: number[]; // indices in history where a timeout occurred (for display)
  // Rolling list of position keys for threefold-repetition detection.
  positionKeys: string[];
  /**
   * Portal Chess: per-side active portal locations (0..max). Empty array =
   * no active portals for that side. Undefined `portals` disables portal
   * mode entirely (default for normal chess).
   */
  portals?: { w: Square[]; b: Square[]; max: number };
  /**
   * Portal Chess: which piece type creates portals for each side.
   * Set when a Portal Chess game starts. Undefined = mode off.
   */
  portalCreators?: { w: PieceType; b: PieceType };
  /**
   * Portal Chess: optional house rule. When true, teleport targets cannot be
   * adjacent to any other piece. When false/undefined, no adjacency check.
   */
  portalAdjacencyRule?: boolean;
  /** Set when the side to move runs out of time while in check. */
  timedOutWinner?: Color;
  /** Keep the same color moving for single-player speedrun tasks. */
  singlePlayer?: boolean;
  /** Custom Piece mode: shared movement definition for X1 pieces. */
  customPiece?: CustomPieceDef;
  /** Custom Game mode: per-piece definitions keyed by piece id. */
  customPieces?: Record<string, CustomPieceDef>;
  /** Custom Piece mode: which standard piece type was replaced by X1. */
  replaces?: PieceType;
}

export const FILES = Array.from({ length: 26 }, (_, index) => String.fromCharCode(97 + index));

export function boardHeight(state: GameState | (Piece | null)[][]): number {
  return Array.isArray(state) ? state.length : state.board.length;
}

export function boardWidth(state: GameState | (Piece | null)[][]): number {
  const board = Array.isArray(state) ? state : state.board;
  return board[0]?.length ?? 0;
}

export function sqEq(a: Square, b: Square): boolean {
  return a.file === b.file && a.rank === b.rank;
}

export function inBounds(s: Square, state?: GameState | (Piece | null)[][]): boolean {
  const width = state ? boardWidth(state) : 8;
  const height = state ? boardHeight(state) : 8;
  if (s.file < 0 || s.file >= width || s.rank < 0 || s.rank >= height) return false;
  if (state && !Array.isArray(state) && state.activeSquares) {
    return state.activeSquares[s.rank]?.[s.file] === true;
  }
  return true;
}

export function isPlayableSquare(state: GameState, s: Square): boolean {
  return inBounds(s, state);
}

export function isStoneSquare(state: GameState, s: Square): boolean {
  return Boolean(state.stoneSquares?.some((square) => sqEq(square, s)));
}

export function isLavaSquare(state: GameState, s: Square): boolean {
  return Boolean(state.lavaSquares?.some((square) => sqEq(square, s)));
}

export function waterAt(state: GameState, s: Square): WaterState | undefined {
  return state.waterSquares?.find((water) => sqEq(water, s));
}

export function isRemovedSquare(state: GameState, s: Square): boolean {
  return Boolean(state.removedSquares?.some((square) => sqEq(square, s)));
}

export function squareName(s: Square): string {
  return `${FILES[s.file] ?? "?"}${s.rank + 1}`;
}

export function parseSquare(name: string): Square {
  return { file: name.charCodeAt(0) - 97, rank: parseInt(name.slice(1), 10) - 1 };
}

export function cloneBoard(board: (Piece | null)[][]): (Piece | null)[][] {
  return board.map((row) => row.map((p) => p
    ? p.medusaHome ? { ...p, medusaHome: { ...p.medusaHome } } : { ...p }
    : null));
}

function cloneCustomPieceDef(def: CustomPieceDef): CustomPieceDef {
  return {
    ...def,
    stepDirs: def.stepDirs.slice(),
    slideDirs: def.slideDirs.slice(),
    leapPatterns: def.leapPatterns.slice()
  };
}

export function customPieceDefFor(state: GameState, piece: Piece | null | undefined): CustomPieceDef | undefined {
  if (!piece || piece.type !== "X1") return undefined;
  if (piece.customId && state.customPieces?.[piece.customId]) return state.customPieces[piece.customId];
  return state.customPiece;
}

export function cloneState(s: GameState): GameState {
  return {
    board: cloneBoard(s.board),
    activeSquares: s.activeSquares?.map((row) => row.slice()),
    variant: s.variant,
    stoneSquares: s.stoneSquares?.map((square) => ({ ...square, piece: square.piece && { ...square.piece } })),
    lavaSquares: s.lavaSquares?.map((square) => ({ ...square })),
    waterSquares: s.waterSquares?.map((water) => ({ ...water })),
    removedSquares: s.removedSquares?.map((square) => ({ ...square })),
    disappearanceSeed: s.disappearanceSeed,
    passRemovedSquares: s.passRemovedSquares,
    eliminatedColors: s.eliminatedColors?.slice(),
    turn: s.turn,
    castling: { ...s.castling },
    enPassant: s.enPassant ? { ...s.enPassant } : null,
    halfmove: s.halfmove,
    fullmove: s.fullmove,
    history: s.history.slice(),
    forfeits: s.forfeits.slice(),
    positionKeys: (s.positionKeys ?? []).slice(),
    portals: s.portals
      ? {
          w: s.portals.w.map((p) => ({ ...p })),
          b: s.portals.b.map((p) => ({ ...p })),
          max: s.portals.max
        }
      : undefined,
    portalCreators: s.portalCreators ? { ...s.portalCreators } : undefined,
    portalAdjacencyRule: s.portalAdjacencyRule,
    timedOutWinner: s.timedOutWinner,
    singlePlayer: s.singlePlayer,
    customPiece: s.customPiece ? cloneCustomPieceDef(s.customPiece) : undefined,
    customPieces: s.customPieces
      ? Object.fromEntries(
          Object.entries(s.customPieces).map(([id, def]) => [id, cloneCustomPieceDef(def)])
        )
      : undefined,
    replaces: s.replaces
  };
}

export function initialState(): GameState {
  const empty: (Piece | null)[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
  const back: PieceType[] = ["R", "N", "B", "Q", "K", "B", "N", "R"];
  for (let f = 0; f < 8; f++) {
    empty[0][f] = { type: back[f], color: "w" };
    empty[1][f] = { type: "P", color: "w" };
    empty[6][f] = { type: "P", color: "b" };
    empty[7][f] = { type: back[f], color: "b" };
  }

  const state: GameState = {
    board: empty,
    turn: "w",
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    halfmove: 0,
    fullmove: 1,
    history: [],
    forfeits: [],
    positionKeys: []
  };
  state.positionKeys.push(positionKey(state));
  return state;
}

export function extremeInitialState(state = initialState()): GameState {
  state.variant = "extreme";
  // The king can already leap two squares, so this mode has no castling.
  state.castling = { wK: false, wQ: false, bK: false, bQ: false };
  state.positionKeys = [positionKey(state)];
  return state;
}

/** Build an initial state from a saved board layout or custom game (white mirrored to black). */
export function customBoardState(layout: SavedBoardLayout | SavedCustomGame, variant?: "extreme"): GameState {
  const width = Math.max(4, Math.min(20, Math.round(layout.width ?? 8)));
  const height = Math.max(4, Math.min(20, Math.round(layout.height ?? 8)));
  const editableRanks = Math.floor(height / 2);
  const empty: (Piece | null)[][] =
    Array.from({ length: height }, () => Array(width).fill(null));
  const customPieces = "customPieces" in layout && Array.isArray(layout.customPieces)
    ? Object.fromEntries(layout.customPieces.map((piece) => [piece.id, piece.def]))
    : undefined;
  const legacyCustomId = "legacy-x1";
  for (const square of layout.squares) {
    const { rank, file, type } = square;
    if (rank < 0 || rank >= editableRanks || file < 0 || file >= width) continue;
    if (layout.activeSquares && (
      !layout.activeSquares[rank]?.[file]
      || !layout.activeSquares[height - 1 - rank]?.[file]
    )) continue;
    const customId =
      type === "X1"
        ? (("customPieceId" in square && square.customPieceId) || (("customPieceDef" in layout && layout.customPieceDef) ? legacyCustomId : undefined))
        : undefined;
    empty[rank][file] = { type, color: "w", customId };
    empty[height - 1 - rank][file] = { type, color: "b", customId };
  }
  const wKok = empty[0][4]?.type === "K" && empty[0][4]?.color === "w";
  const bKok = empty[height - 1][4]?.type === "K" && empty[height - 1][4]?.color === "b";
  const state: GameState = {
    board: empty,
    activeSquares: layout.activeSquares?.map((row) => row.slice()),
    turn: "w",
    castling: {
      wK: width >= 8 && wKok && empty[0][width - 1]?.type === "R",
      wQ: width >= 8 && wKok && empty[0][0]?.type === "R",
      bK: width >= 8 && bKok && empty[height - 1][width - 1]?.type === "R",
      bQ: width >= 8 && bKok && empty[height - 1][0]?.type === "R"
    },
    enPassant: null,
    halfmove: 0,
    fullmove: 1,
    history: [],
    forfeits: [],
    positionKeys: []
  };
  if (customPieces && Object.keys(customPieces).length > 0) {
    state.customPieces = customPieces;
  } else if ("customPieceDef" in layout && layout.customPieceDef) {
    state.customPiece = layout.customPieceDef;
    state.customPieces = { [legacyCustomId]: layout.customPieceDef };
  }
  state.positionKeys.push(positionKey(state));
  return variant === "extreme" ? extremeInitialState(state) : state;
}

export function doubleKingInitialState(): GameState {
  const state = initialState();
  state.variant = "double-king";
  state.castling = { wK: false, wQ: false, bK: false, bQ: false };
  state.board[0][4] = { type: "K", color: "w", kingId: "red" };
  state.board[1][4] = { type: "K", color: "w", kingId: "blue" };
  state.board[7][4] = { type: "K", color: "b", kingId: "red" };
  state.board[6][4] = { type: "K", color: "b", kingId: "blue" };
  state.positionKeys = [positionKey(state)];
  return state;
}

export function medusaInitialState(): GameState {
  const state = initialState();
  state.variant = "medusa";
  for (let rank = 0; rank < state.board.length; rank++) {
    for (let file = 0; file < state.board[rank].length; file++) {
      const piece = state.board[rank][file];
      if (piece?.type === "N") {
        piece.medusa = true;
        piece.medusaHome = { file, rank };
      }
    }
  }
  state.positionKeys = [positionKey(state)];
  return state;
}

export function lavaInitialState(): GameState {
  const state = initialState();
  state.variant = "lava";
  state.lavaSquares = [];
  state.positionKeys = [positionKey(state)];
  return state;
}

export function waterInitialState(): GameState {
  const state = initialState();
  state.variant = "water";
  state.waterSquares = [];
  state.positionKeys = [positionKey(state)];
  return state;
}

export function disappearingInitialState(seed = Date.now() >>> 0, passRemovedSquares = false): GameState {
  const state = initialState();
  state.variant = "disappearing";
  state.removedSquares = [];
  state.disappearanceSeed = seed;
  state.passRemovedSquares = passRemovedSquares;
  state.positionKeys = [positionKey(state)];
  return state;
}

export const FOUR_PLAYER_ORDER: Color[] = ["w", "u", "b", "r"];

export function fourPlayerInitialState(): GameState {
  const state: GameState = {
    board: Array.from({ length: 14 }, () => Array<Piece | null>(14).fill(null)),
    activeSquares: Array.from({ length: 14 }, (_, rank) =>
      Array.from({ length: 14 }, (_, file) =>
        (rank >= 3 && rank <= 10) || (file >= 3 && file <= 10)
      )
    ),
    turn: "w",
    castling: { wK: false, wQ: false, bK: false, bQ: false },
    enPassant: null,
    halfmove: 0,
    fullmove: 1,
    history: [],
    forfeits: [],
    positionKeys: [],
    variant: "four-player",
    eliminatedColors: []
  };
  const southBack: PieceType[] = ["R", "N", "B", "Q", "K", "B", "N", "R"];
  for (let index = 0; index < 8; index++) {
    const file = 3 + index;
    state.board[0][file] = { type: southBack[index], color: "w" };
    state.board[1][file] = { type: "P", color: "w" };
    state.board[13][file] = { type: southBack[index], color: "b" };
    state.board[12][file] = { type: "P", color: "b" };

    const rank = 3 + index;
    state.board[rank][0] = { type: southBack[index], color: "u" };
    state.board[rank][1] = { type: "P", color: "u" };
    state.board[rank][13] = { type: southBack[index], color: "r" };
    state.board[rank][12] = { type: "P", color: "r" };
  }
  state.positionKeys.push(positionKey(state));
  return state;
}

export function kingsOf(state: GameState, color: Color): Square[] {
  const kings: Square[] = [];
  for (let rank = 0; rank < boardHeight(state); rank++) {
    for (let file = 0; file < boardWidth(state); file++) {
      if (state.board[rank]?.[file]?.type === "K" && state.board[rank][file]?.color === color) {
        kings.push({ file, rank });
      }
    }
  }
  return kings;
}

/**
 * Build a compact key representing the repeatable part of a position:
 * piece placement, side to move, castling rights, and en passant target.
 * Two positions with the same key are considered the same for threefold
 * repetition (per FIDE rule).
 */
export function positionKey(s: GameState): string {
  let b = "";
  const height = boardHeight(s);
  const width = boardWidth(s);
  for (let r = 0; r < height; r++) {
    for (let f = 0; f < width; f++) {
      const p = s.board[r][f];
      if (!isPlayableSquare(s, { file: f, rank: r })) {
        b += "[#]";
        continue;
      }
      if (isStoneSquare(s, { file: f, rank: r })) {
        b += "[x]";
        continue;
      }
      if (isLavaSquare(s, { file: f, rank: r })) b += "[~]";
      if (isRemovedSquare(s, { file: f, rank: r })) {
        b += "[x]";
        continue;
      }
      const water = waterAt(s, { file: f, rank: r });
      if (water) b += `[w${water.turnsLeft}]`;
      if (!p) {
        b += "[.]";
        continue;
      }
      const colorType =
        p.color === "w" ? p.type
          : p.color === "b" ? p.type.toLowerCase()
            : `${p.color}${p.type}`;
      b += p.type === "X1"
        ? `[${colorType}:${p.customId ?? "legacy"}]`
        : p.medusa
          ? `[${colorType}:M${p.medusaHome?.file ?? "?"},${p.medusaHome?.rank ?? "?"}]`
          : p.kingId ? `[${colorType}:${p.kingId}]` : `[${colorType}]`;
    }
  }
  const c =
    (s.castling.wK ? "K" : "") +
    (s.castling.wQ ? "Q" : "") +
    (s.castling.bK ? "k" : "") +
    (s.castling.bQ ? "q" : "") || "-";
  const ep = s.enPassant ? `${s.enPassant.file}${s.enPassant.rank}` : "-";
  let portalKey = "";
  if (s.portals) {
    const enc = (arr: Square[]) =>
      arr.length === 0
        ? "-"
        : arr
            .map((p) => `${p.file}${p.rank}`)
            .sort()
            .join(",");
    portalKey = `|P${enc(s.portals.w)};${enc(s.portals.b)}`;
  }
  const disappearingKey = s.variant === "disappearing" ? `|D${(s.history.length - s.forfeits.length) % 3}:${s.disappearanceSeed}:${Boolean(s.passRemovedSquares)}` : "";
  return `${b}|${width}x${height}|${s.turn}|${c}|${ep}${portalKey}${disappearingKey}`;
}

export function pieceAt(state: GameState, sq: Square): Piece | null {
  if (!inBounds(sq, state)) return null;
  return state.board[sq.rank][sq.file];
}

export function opposite(c: Color): Color {
  if (c === "w") return "b";
  if (c === "b") return "w";
  if (c === "r") return "u";
  return "r";
}

/**
 * Parse a FEN string into a GameState. Throws on invalid FEN.
 */
export function parseFEN(fen: string): GameState {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) throw new Error(`invalid FEN: ${fen}`);
  const [placement, active, castling, ep, halfStr, fullStr] = parts;

  const empty: (Piece | null)[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
  const ranks = placement.split("/");
  if (ranks.length !== 8) throw new Error(`invalid FEN ranks: ${fen}`);
  for (let i = 0; i < 8; i++) {
    // FEN ranks start from rank 8 (index 0) down to rank 1 (index 7).
    const boardRank = 7 - i;
    const row = ranks[i];
    let file = 0;
    for (const ch of row) {
      if (/[1-8]/.test(ch)) {
        file += parseInt(ch, 10);
        continue;
      }
      const color: Color = ch === ch.toUpperCase() ? "w" : "b";
      const type = ch.toUpperCase() as PieceType;
      if (!"PNBRQK".includes(type)) throw new Error(`invalid FEN piece: ${ch}`);
      if (file > 7) throw new Error(`FEN rank overflow: ${row}`);
      empty[boardRank][file] = { type, color };
      file++;
    }
    if (file !== 8) throw new Error(`FEN rank wrong length: ${row}`);
  }

  const state: GameState = {
    board: empty,
    turn: active === "b" ? "b" : "w",
    castling: {
      wK: castling.includes("K"),
      wQ: castling.includes("Q"),
      bK: castling.includes("k"),
      bQ: castling.includes("q")
    },
    enPassant: ep && ep !== "-" ? parseSquare(ep) : null,
    halfmove: halfStr ? parseInt(halfStr, 10) || 0 : 0,
    fullmove: fullStr ? parseInt(fullStr, 10) || 1 : 1,
    history: [],
    forfeits: [],
    positionKeys: []
  };
  state.positionKeys.push(positionKey(state));
  return state;
}

/** Parse a UCI move string like "e2e4" or "e7e8q" into {from,to,promotion?}. */
export function parseUci(uci: string): { from: Square; to: Square; promotion?: PieceType } {
  if (uci.length < 4 || uci.length > 5) throw new Error(`invalid UCI: ${uci}`);
  const from = parseSquare(uci.slice(0, 2));
  const to = parseSquare(uci.slice(2, 4));
  const promo = uci.length === 5 ? (uci[4].toUpperCase() as PieceType) : undefined;
  return { from, to, promotion: promo };
}

/** Serialize a GameState to a FEN string. */
export function toFEN(s: GameState): string {
  let placement = "";
  for (let i = 0; i < 8; i++) {
    const rank = 7 - i;
    let empty = 0;
    let row = "";
    for (let f = 0; f < 8; f++) {
      const p = s.board[rank][f];
      if (!p) { empty++; continue; }
      if (empty > 0) { row += String(empty); empty = 0; }
      row += p.color === "w" ? p.type : p.type.toLowerCase();
    }
    if (empty > 0) row += String(empty);
    placement += (i > 0 ? "/" : "") + row;
  }
  const active = s.turn;
  const castling =
    (s.castling.wK ? "K" : "") +
    (s.castling.wQ ? "Q" : "") +
    (s.castling.bK ? "k" : "") +
    (s.castling.bQ ? "q" : "") || "-";
  const ep = s.enPassant ? `${FILES[s.enPassant.file]}${s.enPassant.rank + 1}` : "-";
  return `${placement} ${active} ${castling} ${ep} ${s.halfmove} ${s.fullmove}`;
}
