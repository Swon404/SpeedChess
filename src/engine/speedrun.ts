import { initialState, positionKey, type GameState, type Move, type Piece, type PieceType } from "./board";
import { gameResult } from "./rules";
import type { Square } from "./board";

export type DefenderPieceType = Extract<PieceType, "N" | "B" | "R" | "Q">;
export type TourPieceType = Extract<PieceType, "N" | "R" | "Q">;

export type SpeedrunCategory =
  | { kind: "checkmate"; botLevel: number }
  | { kind: "pawn-solo" }
  | { kind: "pawn-army"; defender: DefenderPieceType; quantity: 1 | 2 | 3; botLevel: number }
  | { kind: "knight-tour" }
  | { kind: "piece-tour"; piece: TourPieceType }
  | { kind: "queen-chase" };

export interface RecordedRunMove {
  move: Move;
  elapsedMs: number;
  targetAfter?: Square;
  timeAfterMs?: number;
}

export interface SpeedrunRecord {
  id: string;
  profileId: string | null;
  playerName: string;
  category: SpeedrunCategory;
  elapsedMs: number;
  moveCount: number;
  completedAt: number;
  initialState: GameState;
  moves: RecordedRunMove[];
  botSeed?: number;
  boardTheme?: "wood" | "blue" | "green" | "neon";
  pieceSet?: "classic" | "modern" | "neon";
}

export function queenChaseTarget(
  seed: number,
  targetIndex: number,
  current: Square = { file: 3, rank: 3 }
): Square {
  let value = (seed ^ Math.imul(targetIndex + 1, 0x9e3779b9)) >>> 0;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  value >>>= 0;
  let squareIndex = value % 63;
  const currentIndex = current.rank * 8 + current.file;
  if (squareIndex >= currentIndex) squareIndex++;
  return {
    file: squareIndex % 8,
    rank: Math.floor(squareIndex / 8)
  };
}

export type SpeedrunResult =
  | { kind: "ongoing" }
  | { kind: "speedrun-complete"; winner?: "w" }
  | { kind: "speedrun-failed" };

function emptyChallengeState(): GameState {
  const state: GameState = {
    board: Array.from({ length: 8 }, () => Array<Piece | null>(8).fill(null)),
    turn: "w",
    castling: { wK: false, wQ: false, bK: false, bQ: false },
    enPassant: null,
    halfmove: 0,
    fullmove: 1,
    history: [],
    forfeits: [],
    positionKeys: []
  };
  return state;
}

function finalizePosition(state: GameState): GameState {
  state.positionKeys = [positionKey(state)];
  return state;
}

export function createSpeedrunState(category: SpeedrunCategory): GameState {
  if (category.kind === "checkmate") return initialState();

  const state = emptyChallengeState();
  if (category.kind === "queen-chase") {
    state.singlePlayer = true;
    state.board[3][3] = { type: "Q", color: "w" };
    return finalizePosition(state);
  }
  if (category.kind === "pawn-solo") {
    state.singlePlayer = true;
    state.board[1][3] = { type: "P", color: "w" };
    return finalizePosition(state);
  }

  if (category.kind === "pawn-army") {
    for (let file = 0; file < 8; file++) {
      state.board[1][file] = { type: "P", color: "w" };
    }
    state.board[7][4] = { type: "K", color: "b" };
    const files = [3, 5, 2, 6];
    for (let index = 0; index < category.quantity; index++) {
      state.board[index % 2 === 0 ? 7 : 6][files[index]] = {
        type: category.defender,
        color: "b"
      };
    }
    return finalizePosition(state);
  }

  state.singlePlayer = true;
  state.board[0][category.kind === "piece-tour" ? 0 : 1] = {
    type: category.kind === "piece-tour" ? category.piece : "N",
    color: "w"
  };
  return finalizePosition(state);
}

export function pieceTourVisitedSquares(state: GameState, piece: TourPieceType): Set<string> {
  const firstMove = state.history.find(
    (move) => move.color === "w" && move.piece === piece
  );
  let start = firstMove?.from;
  if (!start) {
    for (let rank = 0; rank < state.board.length && !start; rank++) {
      for (let file = 0; file < state.board[rank].length; file++) {
        const squarePiece = state.board[rank][file];
        if (squarePiece?.color === "w" && squarePiece.type === piece) {
          start = { file, rank };
          break;
        }
      }
    }
  }
  const visited = new Set<string>(start ? [`${start.file},${start.rank}`] : []);
  for (const move of state.history) {
    if (move.color === "w" && move.piece === piece) {
      if (piece === "R" || piece === "Q") {
        const fileDelta = move.to.file - move.from.file;
        const rankDelta = move.to.rank - move.from.rank;
        const isStraight = fileDelta === 0 || rankDelta === 0;
        const isDiagonal = Math.abs(fileDelta) === Math.abs(rankDelta);
        const fileStep = Math.sign(fileDelta);
        const rankStep = Math.sign(rankDelta);
        let file = move.from.file + fileStep;
        let rank = move.from.rank + rankStep;
        let distance = 1;
        while (
          (isStraight || isDiagonal)
          && (fileStep !== 0 || rankStep !== 0)
          && (file !== move.to.file || rank !== move.to.rank)
          && distance <= 8
        ) {
          visited.add(`${file},${rank}`);
          file += fileStep;
          rank += rankStep;
          distance++;
        }
      }
      visited.add(`${move.to.file},${move.to.rank}`);
    }
  }
  return visited;
}

export function knightTourVisitedSquares(state: GameState): Set<string> {
  return pieceTourVisitedSquares(state, "N");
}

export function knightTourProgress(state: GameState): number {
  return knightTourVisitedSquares(state).size;
}

export function speedrunResult(category: SpeedrunCategory, state: GameState): SpeedrunResult {
  if (category.kind === "queen-chase") return { kind: "ongoing" };
  if (category.kind === "checkmate") {
    const result = gameResult(state);
    if (result.kind === "ongoing") return result;
    if (result.kind === "checkmate" && result.winner === "w") {
      return { kind: "speedrun-complete", winner: "w" };
    }
    return { kind: "speedrun-failed" };
  }

  if (category.kind === "knight-tour" || category.kind === "piece-tour") {
    const piece = category.kind === "piece-tour" ? category.piece : "N";
    return pieceTourVisitedSquares(state, piece).size >= 64
      ? { kind: "speedrun-complete", winner: "w" }
      : { kind: "ongoing" };
  }

  if (category.kind === "pawn-solo" || category.kind === "pawn-army") {
    const promoted = state.history.some(
      (move) => move.color === "w" && move.piece === "P" && move.to.rank === 7
    );
    if (promoted) return { kind: "speedrun-complete", winner: "w" };
    const pawnsRemaining = state.board.some((row) =>
      row.some((piece) => piece?.color === "w" && piece.type === "P")
    );
    return pawnsRemaining
      ? { kind: "ongoing" }
      : { kind: "speedrun-failed" };
  }

  return { kind: "ongoing" };
}

export function speedrunCategoryKey(category: SpeedrunCategory): string {
  switch (category.kind) {
    case "checkmate":
      return `checkmate:bot-${category.botLevel}`;
    case "pawn-solo":
      return "pawn-promotion:solo";
    case "pawn-army":
      return `pawn-promotion:${category.defender}-${category.quantity}:bot-${category.botLevel}`;
    case "knight-tour":
      return "task:knight-tour";
    case "piece-tour":
      return `task:piece-tour-${category.piece}`;
    case "queen-chase":
      return "speedrun:queen-chase";
  }
}

export function speedrunCategoryLabel(category: SpeedrunCategory): string {
  switch (category.kind) {
    case "checkmate":
      return `Checkmate · Bot level ${category.botLevel}`;
    case "pawn-solo":
      return "Pawn Promotion · Solo";
    case "pawn-army":
      return `Pawn Promotion · ${category.quantity} ${category.defender} · Bot level ${category.botLevel}`;
    case "knight-tour":
      return "Knight Tour";
    case "piece-tour":
      return `${category.piece === "R" ? "Rook" : category.piece === "Q" ? "Queen" : "Knight"} Tour`;
    case "queen-chase":
      return "Queen Chase";
  }
}

export function leaderboardFor(
  runs: SpeedrunRecord[],
  category: SpeedrunCategory
): SpeedrunRecord[] {
  const key = speedrunCategoryKey(category);
  const descending = category.kind === "queen-chase";
  return runs
    .filter((run) => speedrunCategoryKey(run.category) === key)
    .sort((a, b) =>
      descending
        ? b.elapsedMs - a.elapsedMs || b.moveCount - a.moveCount
        : a.elapsedMs - b.elapsedMs || a.moveCount - b.moveCount
    );
}

export interface SpeedrunClock {
  startedAt: number | null;
  stoppedAt: number | null;
}

export function startSpeedrunClock(clock: SpeedrunClock, now: number): SpeedrunClock {
  if (clock.startedAt !== null) return clock;
  return { startedAt: now, stoppedAt: null };
}

export function stopSpeedrunClock(clock: SpeedrunClock, now: number): SpeedrunClock {
  if (clock.startedAt === null || clock.stoppedAt !== null) return clock;
  return { ...clock, stoppedAt: Math.max(now, clock.startedAt) };
}

export function speedrunElapsedMs(clock: SpeedrunClock, now: number): number {
  if (clock.startedAt === null) return 0;
  return Math.max(0, (clock.stoppedAt ?? now) - clock.startedAt);
}

export function activeSpeedrunElapsedMs(
  clock: SpeedrunClock,
  now: number,
  completedBotWaitMs: number,
  activeBotWaitStartedAt: number | null
): number {
  const activeBotWait =
    activeBotWaitStartedAt === null
      ? 0
      : Math.max(0, now - activeBotWaitStartedAt);
  return Math.max(
    0,
    speedrunElapsedMs(clock, now) - completedBotWaitMs - activeBotWait
  );
}

export function createBotSeed(): number {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    return values[0];
  }
  return Date.now() >>> 0;
}
