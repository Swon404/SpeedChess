import { boardHeight, boardWidth, customPieceDefFor, type Color, GameState, Move, Piece } from "./board";
import { allLegalMoves, inCheck, makeMove } from "./rules";

const VALUES: Record<string, number> = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };

function customPieceValueForDef(state: GameState, piece: Piece): number {
  const def = customPieceDefFor(state, piece);
  if (!def) return 350;
  const stepPower = def.stepDirs.length * 30;
  const slidePower = def.slideDirs.length * Math.min(def.maxRange, 8) * 20;
  const leapPower = def.leapPatterns.length * 25;
  return Math.max(250, Math.min(850, Math.round(stepPower + slidePower + leapPower)));
}

function materialScore(state: GameState, color: Color): number {
  let s = 0;
  for (const row of state.board) for (const p of row) {
    if (!p) continue;
    const v = p.type === "X1" ? customPieceValueForDef(state, p) : (VALUES[p.type] ?? 0);
    s += (p.color === color ? 1 : -1) * v;
  }
  // Mobility bonus: only for small boards where the extra allLegalMoves call is affordable
  const boardArea = boardWidth(state) * boardHeight(state);
  if (boardArea <= 100) {
    const moves = allLegalMoves(state).length;
    s += (state.turn === color ? moves : -moves) * 2;
  }
  return s;
}

function randomChoice<T>(arr: T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function orderCaptures(_state: GameState, moves: Move[]): Move[] {
  return moves.slice().sort((a, b) => {
    const av = a.captured ? VALUES[a.captured] : 0;
    const bv = b.captured ? VALUES[b.captured] : 0;
    return bv - av;
  });
}

function minimax(state: GameState, depth: number, alpha: number, beta: number, me: Color): number {
  if (depth === 0) return state.variant === "antichess"
    ? -materialScore(state, me)
    : materialScore(state, me);
  const moves = allLegalMoves(state);
  if (moves.length === 0) {
    if (state.variant === "antichess") return state.turn === me ? 100000 : -100000;
    if (inCheck(state, state.turn)) return state.turn === me ? -100000 : 100000;
    return 0;
  }
  const maximizing = state.turn === me;
  if (maximizing) {
    let best = -Infinity;
    for (const m of orderCaptures(state, moves)) {
      const v = minimax(makeMove(state, m), depth - 1, alpha, beta, me);
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of orderCaptures(state, moves)) {
      const v = minimax(makeMove(state, m), depth - 1, alpha, beta, me);
      if (v < best) best = v;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

interface BotOptions {
  allowExternal?: boolean;
  seed?: number;
  forceLastPawnCapture?: boolean;
  fast?: boolean;
  maxThinkMs?: number;
}

/**
 * Choose a move for the bot at a given difficulty (1-20).
 * Levels 1-5 use the built-in minimax with increasing depth and decreasing randomness.
 * Levels 6-20 can delegate to an external Stockfish API when enabled; if unavailable,
 * fall back to local minimax.
 */
export async function chooseBotMove(state: GameState, level: number, opts?: BotOptions): Promise<Move | null> {
  const moves = allLegalMoves(state);
  if (moves.length === 0) return null;
  if (opts?.forceLastPawnCapture) {
    const pawns = state.board
      .flat()
      .filter((piece) => piece?.color === "w" && piece.type === "P");
    if (pawns.length === 1) {
      const capture = moves.find((move) => move.captured === "P");
      if (capture) return capture;
    }
  }
  const me = state.turn;
  const normalizedLevel = Math.max(1, Math.min(20, Math.round(level)));
  const canUseExternal =
    opts?.allowExternal !== false &&
    !state.portals &&
    !state.activeSquares &&
    !state.variant &&
    boardWidth(state) === 8 &&
    boardHeight(state) === 8;

  if (canUseExternal && normalizedLevel >= 6 && !opts?.fast) {
    try {
      const { stockfishBestMove } = await import("./bot/stockfish");
      const best = await stockfishBestMove(state, normalizedLevel);
      if (best) return best;
    } catch {
      // fall through to local minimax
    }
  }

  const seed = opts?.seed === undefined
    ? Date.now()
    : opts.seed + state.history.length * 0x9e3779b9;
  const rng = seededRng(seed & 0xffffffff);

  // Level 1: ~80% random, prefer simple captures otherwise.
  // Level 2: ~50% random, depth-1 search the rest.
  // Level 3: depth-2, occasional blunder.
  // Level 4: depth-2 clean.
  // Level 5: strongest local-only learn level.
  // Level 6+: deterministic minimax fallback if external engine is unavailable.
  const blunderChanceByLevel: Record<number, number> = { 1: 0.8, 2: 0.5, 3: 0.15, 4: 0.03 };
  const blunderChance = blunderChanceByLevel[normalizedLevel] ?? 0;
  const boardArea = boardWidth(state) * boardHeight(state);
  const depthCap = boardArea > 200 ? 1 : boardArea > 100 ? 2 : 4;
  const normalDepth = Math.min(depthCap, normalizedLevel <= 2 ? 1 : normalizedLevel <= 4 ? 2 : normalizedLevel <= 8 ? 3 : 4);
  const depth = opts?.fast
    ? Math.min(normalDepth, normalizedLevel >= 10 ? 2 : 1)
    : normalDepth;

  if (rng() < blunderChance) {
    const captures = moves.filter((m) => m.captured);
    if (normalizedLevel === 1 || captures.length === 0) return randomChoice(moves, rng);
    return randomChoice(captures, rng);
  }

  let best: Move | null = null;
  let bestScore = -Infinity;
  const ordered = orderCaptures(state, moves);
  const deadline =
    typeof performance !== "undefined" && opts?.maxThinkMs !== undefined
      ? performance.now() + Math.max(1, opts.maxThinkMs)
      : null;
  for (const m of ordered) {
    if (deadline !== null && performance.now() >= deadline && best) break;
    const score = minimax(makeMove(state, m), depth - 1, -Infinity, Infinity, me);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best ?? moves[0];
}

export { materialScore };
export type { Piece };
