import { boardHeight, boardWidth, customPieceDefFor, kingsOf, opposite, type Color, GameState, Move, Piece } from "./board";
import { allLegalMoves, inCheck, isSquareAttacked, makeMove, santaGameResult } from "./rules";

const VALUES: Record<string, number> = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };
const EXTREME_VALUES: Record<string, number> = { P: 110, N: 850, B: 500, R: 650, Q: 1300, K: 0 };

function customPieceValueForDef(state: GameState, piece: Piece): number {
  const def = customPieceDefFor(state, piece);
  if (!def) return 350;
  const stepPower = def.stepDirs.length * 30;
  const slidePower = def.slideDirs.length * Math.min(def.maxRange, 8) * 20;
  const leapPower = def.leapPatterns.length * 25;
  return Math.max(250, Math.min(850, Math.round(stepPower + slidePower + leapPower)));
}

function materialScore(state: GameState, color: Color, includeMobility = true): number {
  let s = 0;
  const values = state.variant === "extreme" ? EXTREME_VALUES : VALUES;
  for (const row of state.board) for (const p of row) {
    if (!p) continue;
    const v = p.type === "X1" ? customPieceValueForDef(state, p) : (values[p.type] ?? 0);
    s += (p.color === color ? 1 : -1) * v;
  }
  // Mobility bonus: only for small boards where the extra allLegalMoves call is affordable
  const boardArea = boardWidth(state) * boardHeight(state);
  if (includeMobility && boardArea <= 100) {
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

function orderCaptures(state: GameState, moves: Move[]): Move[] {
  const values = state.variant === "extreme" ? EXTREME_VALUES : VALUES;
  return moves.slice().sort((a, b) => {
    const av = a.captured ? values[a.captured] : 0;
    const bv = b.captured ? values[b.captured] : 0;
    return bv - av;
  });
}

function minimax(state: GameState, depth: number, alpha: number, beta: number, me: Color, deadline = Infinity): number {
  if (performance.now() >= deadline) return 0;
  if (depth === 0 && state.variant !== "antichess" && state.variant !== "extreme") return materialScore(state, me);
  const moves = allLegalMoves(state);
  if (moves.length === 0) {
    if (state.variant === "antichess") return state.turn === me ? 100000 : -100000;
    if (inCheck(state, state.turn)) return state.turn === me ? -100000 : 100000;
    return 0;
  }
  if (depth === 0) {
    if (state.variant === "extreme") return materialScore(state, me, false) + (state.turn === me ? moves.length : -moves.length) * 2;
    return -materialScore(state, me);
  }
  const maximizing = state.turn === me;
  if (maximizing) {
    let best = -Infinity;
    for (const m of orderCaptures(state, moves)) {
      const v = minimax(makeMove(state, m), depth - 1, alpha, beta, me, deadline);
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (beta <= alpha || performance.now() >= deadline) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of orderCaptures(state, moves)) {
      const v = minimax(makeMove(state, m), depth - 1, alpha, beta, me, deadline);
      if (v < best) best = v;
      if (best < beta) beta = best;
      if (beta <= alpha || performance.now() >= deadline) break;
    }
    return best;
  }
}

// Favor giving away material and exposing our own king while preserving the
// opponent's ability to deliver checkmate.
function kingDanger(state: GameState, color: Color): number {
  const king = kingsOf(state, color)[0];
  if (!king) return 0;
  let score = 0;
  for (let rank = king.rank - 1; rank <= king.rank + 1; rank++) {
    for (let file = king.file - 1; file <= king.file + 1; file++) {
      if (rank < 0 || rank >= boardHeight(state) || file < 0 || file >= boardWidth(state)) continue;
      if (isSquareAttacked(state, { rank, file }, opposite(color))) score += 35;
      if (!state.board[rank][file]) score += 8;
    }
  }
  return score;
}

export function santaPositionScore(state: GameState, me: Color): number {
  return -materialScore(state, me, false) + kingDanger(state, me) - kingDanger(state, opposite(me));
}

// On easy levels Santa often forgets his own goal and attacks the player's king.
function helpfulSantaScore(state: GameState, me: Color, result: ReturnType<typeof santaGameResult>): number {
  if (result.kind === "checkmate") return result.winner === me ? -100000 : 100000;
  if (result.kind !== "ongoing") return -5000;
  let activity = 0;
  const target = kingsOf(state, opposite(me))[0];
  for (let rank = 0; rank < boardHeight(state); rank++) {
    for (let file = 0; file < boardWidth(state); file++) {
      const piece = state.board[rank][file];
      if (piece?.color !== me || piece.type === "K") continue;
      if (piece.type === "N" || piece.type === "B" || piece.type === "P") {
        activity += (me === "b" ? 7 - rank : rank) * 8;
        activity += (3.5 - Math.abs(3.5 - file)) * 4;
      }
      if (target && piece.type !== "P") activity += (14 - Math.abs(target.rank - rank) - Math.abs(target.file - file)) * 3;
    }
  }
  const key = state.positionKeys[state.positionKeys.length - 1];
  const repeats = state.positionKeys.filter((position) => position === key).length - 1;
  return materialScore(state, me, false) + 2 * kingDanger(state, opposite(me)) - kingDanger(state, me)
    + activity + (inCheck(state, opposite(me)) ? 90 : 0) - repeats * 60;
}

function santaSearch(state: GameState, depth: number, alpha: number, beta: number, me: Color, deadline: number): number {
  if (performance.now() >= deadline) return 0;
  const moves = allLegalMoves(state);
  const result = santaGameResult(state, moves);
  if (result.kind === "checkmate") return result.winner === me ? 100000 + depth : -100000 - depth;
  if (result.kind !== "ongoing") return 0;
  if (depth === 0) return santaPositionScore(state, me);
  const maximizing = state.turn === me;
  let best = maximizing ? -Infinity : Infinity;
  for (const move of moves) {
    const score = santaSearch(makeMove(state, move), depth - 1, alpha, beta, me, deadline);
    if (maximizing) {
      best = Math.max(best, score);
      alpha = Math.max(alpha, best);
    } else {
      best = Math.min(best, score);
      beta = Math.min(beta, best);
    }
    if (alpha >= beta || performance.now() >= deadline) break;
  }
  return best;
}

function chooseSantaMove(state: GameState, moves: Move[], level: number, rng: () => number): Move {
  const me = state.turn;
  const largeBoard = boardWidth(state) * boardHeight(state) > 100;
  const candidates: { move: Move; next: GameState; score: number; helpfulScore: number }[] = [];
  const candidateDeadline = performance.now() + (largeBoard ? 350 : 700);
  for (const move of largeBoard ? orderCaptures(state, moves) : moves) {
    if (candidates.length > 0 && performance.now() >= candidateDeadline) break;
    const next = makeMove(state, move);
    const replies = allLegalMoves(next);
    const result = santaGameResult(next, replies);
    const giftValue = result.kind === "ongoing"
      ? Math.max(0, ...replies.map((reply) => reply.captured ? (VALUES[reply.captured] ?? 0) : 0))
      : 0;
    const score = result.kind === "checkmate" ? (result.winner === me ? 100000 : -100000)
      : result.kind !== "ongoing" ? 0 : santaPositionScore(next, me) + giftValue * 0.25;
    candidates.push({ move, next, score, helpfulScore: level <= 2 ? helpfulSantaScore(next, me, result) : 0 });
  }
  candidates.sort((a, b) => b.score - a.score);
  if (level <= 2) {
    // Level 1 consistently helps the player lose. Level 2 alternates between
    // real attacks and Santa's usual attempts to give away presents.
    const helpful = candidates.map((candidate) => ({
      move: candidate.move,
      score: candidate.helpfulScore
    })).sort((a, b) => b.score - a.score);
    if (helpful[0].score >= 100000 || level === 1 || rng() < 0.65) return helpful[0].move;
    return candidates[0].move;
  }
  if (level === 3) return randomChoice(candidates.slice(0, Math.min(3, candidates.length)), rng).move;

  const deadline = performance.now() + (level === 5 ? 350 : 120);
  let best = candidates[0].move;
  // Keep the last fully evaluated depth if the time limit interrupts a search.
  for (let depth = 2; depth <= (level === 4 ? 2 : 3); depth++) {
    let bestScore = -Infinity;
    let bestAtDepth = best;
    for (const candidate of candidates) {
      const score = santaSearch(candidate.next, depth - 1, bestScore, Infinity, me, deadline);
      if (performance.now() >= deadline) return best;
      if (score > bestScore) {
        bestScore = score;
        bestAtDepth = candidate.move;
      }
    }
    best = bestAtDepth;
  }
  return best;
}

interface BotOptions {
  allowExternal?: boolean;
  santa?: boolean;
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
    opts?.allowExternal !== false && !opts?.santa &&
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

  if (opts?.santa) return chooseSantaMove(state, moves, Math.min(5, normalizedLevel), rng);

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
  if (state.variant === "extreme") {
    // Jumping pieces have many more legal moves. Keep the search responsive and
    // retain the best move from the last fully completed depth.
    const deadline = performance.now() + (opts?.maxThinkMs ?? 350);
    best = ordered[0];
    for (let ply = 1; ply <= Math.min(depth, 3); ply++) {
      let bestAtDepth: Move = best ?? ordered[0];
      let scoreAtDepth = -Infinity;
      for (const move of ordered) {
        const score = minimax(makeMove(state, move), ply - 1, scoreAtDepth, Infinity, me, deadline);
        if (performance.now() >= deadline) return best;
        if (score > scoreAtDepth) {
          scoreAtDepth = score;
          bestAtDepth = move;
        }
      }
      best = bestAtDepth;
    }
    return best;
  }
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
