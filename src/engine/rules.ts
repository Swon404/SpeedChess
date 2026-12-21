import {
  boardHeight,
  boardWidth,
  Color,
  cloneState,
  customPieceDefFor,
  CustomPieceDef,
  GameState,
  FOUR_PLAYER_ORDER,
  inBounds,
  kingsOf,
  isStoneSquare,
  isLavaSquare,
  isRemovedSquare,
  Move,
  opposite,
  Piece,
  PieceType,
  pieceAt,
  positionKey,
  Square,
  sqEq
} from "./board";

type Dir = [number, number];

const KNIGHT_DIRS: Dir[] = [
  [1, 2], [2, 1], [-1, 2], [-2, 1],
  [1, -2], [2, -1], [-1, -2], [-2, -1]
];
const BISHOP_DIRS: Dir[] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ROOK_DIRS: Dir[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const KING_DIRS: Dir[] = [...BISHOP_DIRS, ...ROOK_DIRS];
const EXTREME_KING_DIRS: Dir[] = [
  ...KING_DIRS,
  ...KING_DIRS.map(([df, dr]): Dir => [df * 2, dr * 2])
];

/** Portal Chess: returns "w"/"b" if `sq` hosts an active portal, else null. */
export function portalAt(state: GameState, sq: Square): Color | null {
  if (!state.portals) return null;
  if (state.portals.w.some((p) => sqEq(p, sq))) return "w";
  if (state.portals.b.some((p) => sqEq(p, sq))) return "b";
  return null;
}

/** Portal Chess: square colour ("light" / "dark") for bishop teleport rule. */
function sqColor(sq: Square): "light" | "dark" {
  return (sq.file + sq.rank) % 2 === 0 ? "dark" : "light";
}

/**
 * Portal Chess (deferred warp): enumerate squares the `mover` (currently on
 * `portalSq`, which is its own side's portal) can teleport to. Result is any
 * empty square on the board EXCEPT `portalSq` itself (must leave the portal).
 * Bishops are restricted to squares matching the portal-square colour.
 *
 * The optional adjacency house rule is NOT applied here — it's enforced in
 * `legalMovesFrom` with an exception: targets that deliver check to the
 * opponent bypass the adjacency restriction.
 */
export function teleportTargets(
  state: GameState,
  fromSq: Square,
  portalSq: Square,
  mover: Piece
): Square[] {
  // Sanity: deferred-warp rules require the piece to be standing on the portal.
  // (`fromSq` should equal `portalSq`; we treat any mismatch as no targets.)
  if (!sqEq(fromSq, portalSq)) return [];
  const out: Square[] = [];
  const portalCol = sqColor(portalSq);
  for (let r = 0; r < boardHeight(state); r++) {
    for (let f = 0; f < boardWidth(state); f++) {
      const sq = { file: f, rank: r };
      if (sqEq(sq, portalSq)) continue; // can't stay on portal
      if (state.board[r][f] || isStoneSquare(state, sq) || isRemovedSquare(state, sq)) continue;
      if (mover.type === "B" && sqColor(sq) !== portalCol) continue;
      out.push(sq);
    }
  }
  return out;
}

/**
 * Portal Chess: returns true if `target` is adjacent to any piece on the
 * board, treating `fromSq` (the portal square) as empty (it is vacated by
 * the teleport). Used to enforce the optional adjacency house rule.
 */
function teleportIsAdjacentToPiece(
  state: GameState,
  target: Square,
  fromSq: Square
): boolean {
  const isExempt = (sq: Square) => sqEq(sq, fromSq) || sqEq(sq, target);
  for (let dr = -1; dr <= 1; dr++) {
    for (let df = -1; df <= 1; df++) {
      if (dr === 0 && df === 0) continue;
      const nb = { file: target.file + df, rank: target.rank + dr };
      if (!inBounds(nb, state)) continue;
      if (isExempt(nb)) continue;
      if (state.board[nb.rank][nb.file] || isStoneSquare(state, nb) || isRemovedSquare(state, nb)) return true;
    }
  }
  return false;
}

function add(sq: Square, d: Dir): Square {
  return { file: sq.file + d[0], rank: sq.rank + d[1] };
}

function slidingMoves(state: GameState, from: Square, dirs: Dir[], piece: Piece): Move[] {
  const out: Move[] = [];
  for (const d of dirs) {
    let cur = add(from, d);
    while (inBounds(cur, state.variant === "extreme" ? state.board : state)) {
      if (!inBounds(cur, state)) {
        cur = add(cur, d);
        continue;
      }
      if (isStoneSquare(state, cur)) break;
      if (isRemovedSquare(state, cur)) {
        if (!state.passRemovedSquares) break;
        cur = add(cur, d);
        continue;
      }
      const target = pieceAt(state, cur);
      if (!target) {
        out.push({ from, to: cur, piece: piece.type, color: piece.color });
      } else {
        if (target.color !== piece.color) {
          out.push({ from, to: cur, piece: piece.type, color: piece.color, captured: target.type });
        }
        if (state.variant !== "extreme") break;
      }
      cur = add(cur, d);
    }
  }
  return out;
}

function stepMoves(state: GameState, from: Square, dirs: Dir[], piece: Piece): Move[] {
  const out: Move[] = [];
  for (const d of dirs) {
    const to = add(from, d);
    if (!inBounds(to, state)) continue;
    if (isStoneSquare(state, to) || isRemovedSquare(state, to)) continue;
    const target = pieceAt(state, to);
    if (!target) out.push({ from, to, piece: piece.type, color: piece.color });
    else if (target.color !== piece.color) {
      out.push({ from, to, piece: piece.type, color: piece.color, captured: target.type });
    }
  }
  return out;
}

function pawnMoves(state: GameState, from: Square, piece: Piece): Move[] {
  const out: Move[] = [];
  if (state.variant === "four-player") {
    const [df, dr] = pawnDirection(piece.color);
    const start = pawnStartLine(piece.color);
    const onStart = df === 0 ? from.rank === start : from.file === start;
    const oneStep = { file: from.file + df, rank: from.rank + dr };
    if (inBounds(oneStep, state) && !isStoneSquare(state, oneStep) && !isRemovedSquare(state, oneStep) && !pieceAt(state, oneStep)) {
      pushPawn(out, from, oneStep, piece, pawnPromotionLine(piece.color));
      const twoStep = { file: from.file + 2 * df, rank: from.rank + 2 * dr };
      if (
        onStart
        && inBounds(twoStep, state)
        && !isStoneSquare(state, twoStep)
        && !isRemovedSquare(state, twoStep)
        && !pieceAt(state, twoStep)
      ) {
        out.push({ from, to: twoStep, piece: "P", color: piece.color });
      }
    }
    for (const side of [-1, 1]) {
      const cap = {
        file: from.file + df + (dr !== 0 ? side : 0),
        rank: from.rank + dr + (df !== 0 ? side : 0)
      };
      if (!inBounds(cap, state) || isStoneSquare(state, cap) || isRemovedSquare(state, cap)) continue;
      const target = pieceAt(state, cap);
      if (target && target.color !== piece.color) {
        pushPawn(out, from, cap, piece, pawnPromotionLine(piece.color), target.type);
      }
    }
    return out;
  }

  const dir = piece.color === "w" ? 1 : -1;
  const height = boardHeight(state);
  const startRank = piece.color === "w" ? 1 : height - 2;
  const promoRank = piece.color === "w" ? height - 1 : 0;
  const oneStep = { file: from.file, rank: from.rank + dir };
  if (state.variant === "extreme") {
    const moved = state.history.some((move) => move.piece === "P" && move.color === piece.color && sqEq(move.to, from));
    const distance = moved ? 1 : 4;
    for (let step = 1; step <= distance; step++) {
      const to = { file: from.file, rank: from.rank + step * dir };
      if (inBounds(to, state) && !pieceAt(state, to)) pushPawn(out, from, to, piece, promoRank);
    }
  } else if (inBounds(oneStep, state) && !isStoneSquare(state, oneStep) && !isRemovedSquare(state, oneStep) && !pieceAt(state, oneStep)) {
    pushPawn(out, from, oneStep, piece, promoRank, undefined, state.variant === "antichess");
    if (from.rank === startRank) {
      const twoStep = { file: from.file, rank: from.rank + 2 * dir };
      if (inBounds(twoStep, state) && !isStoneSquare(state, twoStep) && !isRemovedSquare(state, twoStep) && !pieceAt(state, twoStep)) {
        pushPawn(out, from, twoStep, piece, promoRank, undefined, state.variant === "antichess");
      }

    }
  }
  for (const df of [-1, 1]) {
    const cap = { file: from.file + df, rank: from.rank + dir };
    if (!inBounds(cap, state)) continue;
    if (isStoneSquare(state, cap) || isRemovedSquare(state, cap)) continue;
    const target = pieceAt(state, cap);
    if (target && target.color !== piece.color) {
      pushPawn(out, from, cap, piece, promoRank, target.type, state.variant === "antichess");
    } else if (state.enPassant && sqEq(state.enPassant, cap)) {
      out.push({
        from, to: cap, piece: "P", color: piece.color,
        captured: "P", isEnPassant: true
      });
    }
  }
  return out;
}

function pawnDirection(color: Color): [number, number] {
  if (color === "w") return [0, 1];
  if (color === "b") return [0, -1];
  if (color === "u") return [1, 0];
  return [-1, 0];
}

function pawnStartLine(color: Color): number {
  if (color === "w" || color === "u") return 1;
  return 12;
}

function pawnPromotionLine(color: Color): number {
  if (color === "w" || color === "u") return 13;
  return 0;
}

function pushPawn(
  out: Move[], from: Square, to: Square, piece: Piece, promoRank: number,
  captured?: PieceType, antichess = false
) {
  const promotes =
    piece.color === "r" || piece.color === "u"
      ? to.file === promoRank
      : to.rank === promoRank;
  if (promotes) {
    const promotions = (antichess ? ["Q", "R", "B", "N", "K"] : ["Q", "R", "B", "N"]) as PieceType[];
    for (const promo of promotions) {
      out.push({ from, to, piece: "P", color: piece.color, promotion: promo, captured });
    }
  } else {
    out.push({ from, to, piece: "P", color: piece.color, captured });
  }
}

function isStandardColor(color: Color): color is "w" | "b" {
  return color === "w" || color === "b";
}

function customPieceMoves(state: GameState, from: Square, def: CustomPieceDef, piece: Piece): Move[] {
  const out: Move[] = [];
  // Leaps: jump to fixed offsets ignoring blocking pieces
  for (const [df, dr] of def.leapPatterns) {
    const to = { file: from.file + df, rank: from.rank + dr };
    if (!inBounds(to, state)) continue;
    if (isStoneSquare(state, to) || isRemovedSquare(state, to)) continue;
    const target = pieceAt(state, to);
    if (!target) out.push({ from, to, piece: piece.type, color: piece.color });
    else if (target.color !== piece.color)
      out.push({ from, to, piece: piece.type, color: piece.color, captured: target.type });
  }
  // Steps: one-square moves blocked by pieces
  for (const [df, dr] of def.stepDirs) {
    const to = { file: from.file + df, rank: from.rank + dr };
    if (!inBounds(to, state)) continue;
    if (isStoneSquare(state, to) || isRemovedSquare(state, to)) continue;
    const target = pieceAt(state, to);
    if (!target) out.push({ from, to, piece: piece.type, color: piece.color });
    else if (target.color !== piece.color)
      out.push({ from, to, piece: piece.type, color: piece.color, captured: target.type });
  }
  // Slides: multi-square rays capped at maxRange
  const cap = Math.min(def.maxRange, Math.max(boardWidth(state), boardHeight(state)));
  for (const [df, dr] of def.slideDirs) {
    let cur = { file: from.file + df, rank: from.rank + dr };
    let steps = 0;
    while (inBounds(cur, state) && steps < cap) {
      steps++;
      if (isStoneSquare(state, cur)) break;
      if (isRemovedSquare(state, cur)) {
        if (!state.passRemovedSquares) break;
        cur = { file: cur.file + df, rank: cur.rank + dr };
        continue;
      }
      const target = pieceAt(state, cur);
      if (!target) {
        out.push({ from, to: { ...cur }, piece: piece.type, color: piece.color });
      } else {
        if (target.color !== piece.color)
          out.push({ from, to: { ...cur }, piece: piece.type, color: piece.color, captured: target.type });
        break;
      }
      cur = { file: cur.file + df, rank: cur.rank + dr };
    }
  }
  return out;
}

export function pseudoMovesFrom(state: GameState, from: Square): Move[] {
  const p = pieceAt(state, from);
  if (!p) return [];
  switch (p.type) {
    case "P": return pawnMoves(state, from, p);
    case "N": return state.variant === "extreme"
      ? [...stepMoves(state, from, KNIGHT_DIRS, p), ...slidingMoves(state, from, ROOK_DIRS, p)]
      : stepMoves(state, from, KNIGHT_DIRS, p);
    case "B": return slidingMoves(state, from, BISHOP_DIRS, p);
    case "R": return slidingMoves(state, from, ROOK_DIRS, p);
    case "Q": return state.variant === "extreme"
      ? [...slidingMoves(state, from, KING_DIRS, p), ...stepMoves(state, from, KNIGHT_DIRS, p)]
      : slidingMoves(state, from, KING_DIRS, p);
    case "K": {
      const base = stepMoves(state, from, KING_DIRS, p);
      if (state.variant === "extreme") return stepMoves(state, from, EXTREME_KING_DIRS, p);
      if (state.variant === "antichess") return base;
      // Castling
      const rank = p.color === "w" ? 0 : boardHeight(state) - 1;
      const rookFile = boardWidth(state) - 1;
      if (
        boardWidth(state) >= 8 &&
        !state.activeSquares &&
        from.rank === rank &&
        from.file === 4 &&
        !isSquareAttacked(state, from, opposite(p.color))
      ) {
        const kSide = p.color === "w" ? state.castling.wK : state.castling.bK;
        const qSide = p.color === "w" ? state.castling.wQ : state.castling.bQ;
        if (kSide
          && !pieceAt(state, { file: 5, rank })
          && !pieceAt(state, { file: 6, rank })
          && !isLavaSquare(state, { file: 5, rank })
          && !isLavaSquare(state, { file: 6, rank })
          && !isSquareAttacked(state, { file: 5, rank }, opposite(p.color))
          && !isSquareAttacked(state, { file: 6, rank }, opposite(p.color))
          && pieceAt(state, { file: rookFile, rank })?.type === "R") {
          base.push({ from, to: { file: 6, rank }, piece: "K", color: p.color, isCastle: "K" });
        }
        if (qSide
          && !pieceAt(state, { file: 1, rank })
          && !pieceAt(state, { file: 2, rank })
          && !pieceAt(state, { file: 3, rank })
          && !isLavaSquare(state, { file: 2, rank })
          && !isLavaSquare(state, { file: 3, rank })
          && !isSquareAttacked(state, { file: 3, rank }, opposite(p.color))
          && !isSquareAttacked(state, { file: 2, rank }, opposite(p.color))
          && pieceAt(state, { file: 0, rank })?.type === "R") {
          base.push({ from, to: { file: 2, rank }, piece: "K", color: p.color, isCastle: "Q" });
        }
      }
      return base;
    }
    case "X1": {
      const def = customPieceDefFor(state, p);
      if (!def) return [];
      return customPieceMoves(state, from, def, p);
    }
  }
}

export function isSquareAttacked(state: GameState, sq: Square, by: Color): boolean {
  if (state.eliminatedColors?.includes(by)) return false;
  const extreme = state.variant === "extreme";
  // Pawns
  const [df, dr] = pawnDirection(by);
  for (const side of [-1, 1]) {
    const from = {
      file: sq.file - df - (dr !== 0 ? side : 0),
      rank: sq.rank - dr - (df !== 0 ? side : 0)
    };
    const p = pieceAt(state, from);
    if (p && p.color === by && p.type === "P") return true;
  }
  // Knights
  for (const d of KNIGHT_DIRS) {
    const from = add(sq, d);
    const p = pieceAt(state, from);
    if (p && p.color === by && (p.type === "N" || (extreme && p.type === "Q"))) return true;
  }
  // King
  for (const d of extreme ? EXTREME_KING_DIRS : KING_DIRS) {
    const from = add(sq, d);
    const p = pieceAt(state, from);
    if (p && p.color === by && p.type === "K") return true;
  }
  // Sliders
  for (const d of BISHOP_DIRS) {
    let cur = add(sq, d);
    while (inBounds(cur, state.variant === "extreme" ? state.board : state)) {
      if (!inBounds(cur, state)) {
        cur = add(cur, d);
        continue;
      }
      if (isStoneSquare(state, cur)) break;
      if (isRemovedSquare(state, cur)) {
        if (!state.passRemovedSquares) break;
        cur = add(cur, d);
        continue;
      }
      const p = pieceAt(state, cur);
      if (p) {
        if (p.color === by && (p.type === "B" || p.type === "Q")) return true;
        if (!extreme) break;
      }
      cur = add(cur, d);
    }
  }
  for (const d of ROOK_DIRS) {
    let cur = add(sq, d);
    while (inBounds(cur, state.variant === "extreme" ? state.board : state)) {
      if (!inBounds(cur, state)) {
        cur = add(cur, d);
        continue;
      }
      if (isStoneSquare(state, cur)) break;
      if (isRemovedSquare(state, cur)) {
        if (!state.passRemovedSquares) break;
        cur = add(cur, d);
        continue;
      }
      const p = pieceAt(state, cur);
      if (p) {
        if (p.color === by && (p.type === "R" || p.type === "Q" || (extreme && p.type === "N"))) return true;
        if (!extreme) break;
      }
      cur = add(cur, d);
    }
  }
  // Custom piece (X1) - each X1 can now have its own definition.
  for (let rank = 0; rank < boardHeight(state); rank++) {
    for (let file = 0; file < boardWidth(state); file++) {
      const from = { file, rank };
      const p = pieceAt(state, from);
      if (!p || p.color !== by || p.type !== "X1") continue;
      const def = customPieceDefFor(state, p);
      if (!def) continue;
      if (customPieceMoves(state, from, def, p).some((move) => sqEq(move.to, sq))) return true;
    }
  }
  return false;
}

export function findKing(state: GameState, color: Color): Square | null {
  for (let r = 0; r < boardHeight(state); r++) for (let f = 0; f < boardWidth(state); f++) {
    const p = state.board[r][f];
    if (p && p.type === "K" && p.color === color) return { file: f, rank: r };
  }
  return null;
}

export function inCheck(state: GameState, color: Color): boolean {
  return kingsOf(state, color).some((king) =>
    enemyColors(color, state).some((enemy) =>
      isSquareAttacked(state, king, enemy)
    )
  );
}

export function checkedKings(state: GameState, color: Color): Square[] {
  return kingsOf(state, color).filter((king) =>
    enemyColors(color, state).some((enemy) =>
      isSquareAttacked(state, king, enemy)
    )
  );
}

function enemyColors(color: Color, state: GameState): Color[] {
  if (state.variant === "four-player") {
    return FOUR_PLAYER_ORDER.filter(
      (candidate) => candidate !== color && !state.eliminatedColors?.includes(candidate)
    );
  }
  return [opposite(color)];
}

/**
 * Apply a move without legality checking (assumes it's a legal pseudo-move and king-safety already filtered).
 * Returns a new state.
 */
export function makeMove(state: GameState, move: Move, resolveDoubleKing = true): GameState {
  const ns = cloneState(state);
  const piece = ns.board[move.from.rank][move.from.file];
  if (!piece) throw new Error("No piece on from-square");
  const capturedSquare = move.isEnPassant
    ? { file: move.to.file, rank: move.from.rank }
    : move.to;
  const capturedPiece = ns.board[capturedSquare.rank][capturedSquare.file];
  if (ns.variant === "four-player" && capturedPiece?.type === "K") {
    ns.eliminatedColors = Array.from(new Set([...(ns.eliminatedColors ?? []), capturedPiece.color]));
  }
  ns.board[move.from.rank][move.from.file] = null;
  if (ns.variant === "water") {
    ns.waterSquares = (ns.waterSquares ?? []).filter((water) =>
      !sqEq(water, move.from)
    );
  }

  // En passant capture removes the pawn behind the target
  if (move.isEnPassant) {
    const dir = piece.color === "w" ? -1 : 1;
    ns.board[move.to.rank + dir][move.to.file] = null;
  }

  // Castling: move the rook
  if (move.isCastle) {
    const rank = piece.color === "w" ? 0 : boardHeight(state) - 1;
    const rookFile = boardWidth(state) - 1;
    if (move.isCastle === "K") {
      ns.board[rank][5] = ns.board[rank][rookFile];
      ns.board[rank][rookFile] = null;
    } else {
      ns.board[rank][3] = ns.board[rank][0];
      ns.board[rank][0] = null;
    }
  }

  // Capture happens at move.to. Clear the destination square (handles capture).
  ns.board[move.to.rank][move.to.file] = null;
  if (ns.variant === "water" && move.captured) {
    ns.waterSquares = (ns.waterSquares ?? []).filter((water) =>
      !sqEq(water, move.to)
    );
  }

  // Portal Chess (deferred warp): the portal under a non-creator piece is
  // consumed when the piece leaves it (whether by normal move or teleport).
  // The creator piece doesn't use portals, so its own movement never consumes
  // a portal under it (the creator simply leaves it behind).
  if (ns.portals && ns.portalCreators && isStandardColor(piece.color)) {
    const creator = ns.portalCreators[piece.color];
    if (piece.type !== creator) {
      const ownPortalAtFrom = ns.portals[piece.color].some((p) => sqEq(p, move.from));
      if (ownPortalAtFrom) {
        ns.portals[piece.color] = ns.portals[piece.color].filter((p) => !sqEq(p, move.from));
      }
    }
  }

  const medusaCapture = Boolean(piece.medusa && move.captured);
  const lavaCapture = Boolean(ns.variant === "lava" && move.captured);
  const landing: Square = medusaCapture ? (piece.medusaHome ?? move.from) : move.to;

  // Place piece (with promotion) at landing square.
  const placed: Piece = move.promotion
    ? { type: move.promotion, color: piece.color }
    : piece;
  if (medusaCapture) {
    ns.stoneSquares = [...(ns.stoneSquares ?? []), { ...capturedSquare, piece: capturedPiece ?? undefined }];
    if (!ns.board[landing.rank]?.[landing.file] && !isStoneSquare(ns, landing) && !isLavaSquare(ns, landing) && !isRemovedSquare(ns, landing)) {
      ns.board[landing.rank][landing.file] = placed;
    }
  } else {
    if (lavaCapture && !isLavaSquare(ns, capturedSquare)) {
      ns.lavaSquares = [...(ns.lavaSquares ?? []), { ...capturedSquare }];
    }
    ns.board[landing.rank][landing.file] = placed;
  }
  if (ns.variant === "water") {
    const expired: Square[] = [];
    ns.waterSquares = (ns.waterSquares ?? []).map((water) => {
      const occupant = ns.board[water.rank]?.[water.file];
      if (!occupant || occupant.color !== piece.color) return water;
      return { ...water, turnsLeft: water.turnsLeft - 1 };
    }).filter((water) => {
      if (water.turnsLeft > 0) return true;
      expired.push({ file: water.file, rank: water.rank });
      return false;
    });
    for (const square of expired) ns.board[square.rank][square.file] = null;
    if (ns.board[landing.rank]?.[landing.file]) {
      ns.waterSquares.push({ ...landing, turnsLeft: 3 });
    }
  }

  // Portal Chess: auto-drop a portal under the creator piece if her side has
  // fewer than the max active portals and her landing square has no portal
  // currently. Skipped for teleport moves (creator never teleports anyway).
  if (
    ns.portals &&
    ns.portalCreators &&
    !move.isPortalEntry &&
    isStandardColor(piece.color) &&
    placed.type === ns.portalCreators[piece.color] &&
    ns.portals[piece.color].length < ns.portals.max &&
    portalAt(ns, landing) === null
  ) {
    ns.portals[piece.color] = [...ns.portals[piece.color], { ...landing }];
  }

  // Update castling rights
  if (piece.type === "K") {
    if (piece.color === "w") { ns.castling.wK = false; ns.castling.wQ = false; }
    else { ns.castling.bK = false; ns.castling.bQ = false; }
  }
  if (piece.type === "R") {
    if (piece.color === "w" && move.from.rank === 0) {
      if (move.from.file === 0) ns.castling.wQ = false;
      if (move.from.file === boardWidth(state) - 1) ns.castling.wK = false;
    }
    if (piece.color === "b" && move.from.rank === boardHeight(state) - 1) {
      if (move.from.file === 0) ns.castling.bQ = false;
      if (move.from.file === boardWidth(state) - 1) ns.castling.bK = false;
    }
  }
  // Captured rook on its home square removes rights
  if (move.captured === "R") {
    if (move.to.rank === 0 && move.to.file === 0) ns.castling.wQ = false;
    if (move.to.rank === 0 && move.to.file === boardWidth(state) - 1) ns.castling.wK = false;
    if (move.to.rank === boardHeight(state) - 1 && move.to.file === 0) ns.castling.bQ = false;
    if (move.to.rank === boardHeight(state) - 1 && move.to.file === boardWidth(state) - 1) ns.castling.bK = false;
  }

  // En passant target
  ns.enPassant = null;
  if (piece.type === "P" && !move.promotion && Math.abs(move.to.rank - move.from.rank) === 2
    && (state.variant !== "extreme" || !pieceAt(state, { file: move.from.file, rank: (move.from.rank + move.to.rank) / 2 }))) {
    ns.enPassant = {
      file: move.from.file,
      rank: (move.from.rank + move.to.rank) / 2
    };
  }

  // Halfmove clock
  if (piece.type === "P" || move.captured) ns.halfmove = 0;
  else ns.halfmove++;

  if (piece.color === "b") ns.fullmove++;
  ns.turn = ns.singlePlayer
    ? piece.color
    : ns.variant === "four-player"
      ? nextFourPlayerTurn(ns, piece.color)
      : opposite(piece.color);
  ns.history.push(move);
  if (ns.variant === "disappearing" && (ns.history.length - ns.forfeits.length) % 3 === 0) {
    const eligible: Square[] = [];
    for (let rank = 0; rank < boardHeight(ns); rank++) {
      for (let file = 0; file < boardWidth(ns); file++) {
        const square = { file, rank };
        if (
          ns.board[rank][file]
          || isRemovedSquare(ns, square)
          || isStoneSquare(ns, square)
          || isLavaSquare(ns, square)
        ) continue;
        eligible.push(square);
      }
    }
    if (eligible.length > 0) {
      const nextSeed = (((ns.disappearanceSeed ?? 1) * 1664525 + 1013904223) >>> 0);
      ns.disappearanceSeed = nextSeed;
      ns.removedSquares = [
        ...(ns.removedSquares ?? []),
        { ...eligible[nextSeed % eligible.length] }
      ];
    }
  }
  if (!ns.positionKeys) ns.positionKeys = [];
  ns.positionKeys.push(positionKey(ns));
  if (resolveDoubleKing && ns.variant === "double-king") {
    const movingKings = kingsOf(ns, piece.color);
    if (movingKings.length > 1 && checkedKings(ns, piece.color).length < movingKings.length) {
      for (const square of checkedKings(ns, piece.color)) ns.board[square.rank][square.file] = null;
    }
    for (const square of checkedKings(ns, ns.turn)) {
      if (!canSaveKing(ns, square)) ns.board[square.rank][square.file] = null;
    }
    ns.positionKeys[ns.positionKeys.length - 1] = positionKey(ns);
  }
  if (resolveDoubleKing && ns.variant === "four-player") {
    for (let attempt = 0; attempt < FOUR_PLAYER_ORDER.length; attempt++) {
      if (FOUR_PLAYER_ORDER.filter((color) => !ns.eliminatedColors?.includes(color)).length <= 1) break;
      if (allLegalMoves(ns).length > 0) break;
      const eliminated = ns.turn;
      ns.eliminatedColors = Array.from(
        new Set([...(ns.eliminatedColors ?? []), eliminated])
      );
      if (FOUR_PLAYER_ORDER.every((color) => ns.eliminatedColors?.includes(color))) break;
      ns.turn = nextFourPlayerTurn(ns, eliminated);
      ns.positionKeys.push(positionKey(ns));
    }
  }
  return ns;
}

function nextFourPlayerTurn(state: GameState, after: Color): Color {
  const currentIndex = FOUR_PLAYER_ORDER.indexOf(after);
  for (let offset = 1; offset <= FOUR_PLAYER_ORDER.length; offset++) {
    const candidate = FOUR_PLAYER_ORDER[(currentIndex + offset) % FOUR_PLAYER_ORDER.length];
    if (!state.eliminatedColors?.includes(candidate)) return candidate;
  }
  return after;
}

/** Forfeit the current side's move due to timeout. Side to move flips, no piece moves. */
export function forfeitMove(state: GameState): GameState {
  const ns = cloneState(state);
  const checked = inCheck(ns, ns.turn);
  ns.forfeits.push(ns.history.length);
  ns.history.push({
    from: { file: -1, rank: -1 },
    to: { file: -1, rank: -1 },
    piece: "P",
    color: ns.turn,
    san: "—"
  } as Move);
  if (ns.turn === "b") ns.fullmove++;
  if (checked && ns.variant === "four-player") {
    ns.eliminatedColors = Array.from(new Set([...(ns.eliminatedColors ?? []), ns.turn]));
  }
  ns.turn = ns.variant === "four-player"
    ? nextFourPlayerTurn(ns, ns.turn)
    : opposite(ns.turn);
  ns.halfmove++;
  ns.enPassant = null;
  if (checked && ns.variant !== "four-player") ns.timedOutWinner = opposite(state.turn);
  if (!ns.positionKeys) ns.positionKeys = [];
  ns.positionKeys.push(positionKey(ns));
  return ns;
}

export function legalMovesFrom(state: GameState, from: Square): Move[] {
  const p = pieceAt(state, from);
  if (!p || p.color !== state.turn) return [];
  if (state.eliminatedColors?.includes(p.color)) return [];
  const generated = pseudoMovesFrom(state, from);
  const pseudo = state.variant === "lava"
    ? generated.filter((move) => !isLavaSquare(state, move.to) || Boolean(pieceAt(state, move.to)))
    : generated;
  if (state.variant === "antichess") {
    const captureAvailable = hasAntichessCapture(state);
    return captureAvailable
      ? pseudo.filter((move) => Boolean(move.captured))
      : pseudo;
  }
  const out: Move[] = [];
  const creator =
    state.portalCreators && isStandardColor(p.color)
      ? state.portalCreators[p.color]
      : undefined;

  // Normal moves: filter for king safety. (Deferred-warp rules: stepping
  // onto a portal is just a normal move now — no on-the-spot teleport.)
  for (const m of pseudo) {
    if (state.variant === "extreme" && m.captured === "K") continue;
    const ns = makeMove(state, m, false);
    if (state.variant === "double-king") {
      const kings = kingsOf(ns, p.color);
      if (kings.some((king) => !enemyColors(p.color, ns).some((enemy) => isSquareAttacked(ns, king, enemy)))) out.push(m);
    } else if (!inCheck(ns, p.color)) out.push(m);
  }

  // Portal Chess (deferred warp): if this piece is currently sitting on its
  // own side's portal, it may also teleport to any empty square. Pawns and
  // the creator piece can't use portals.
  if (
    state.portals &&
    isStandardColor(p.color) &&
    p.type !== "P" &&
    p.type !== creator &&
    state.portals[p.color].some((sq) => sqEq(sq, from))
  ) {
    const targets = teleportTargets(state, from, from, p);
    const adjacency = state.portalAdjacencyRule === true;
    for (const t of targets) {
      const tpMove: Move = {
        from: { ...from },
        to: { ...t },
        piece: p.type,
        color: p.color,
        isPortalEntry: true,
        portalTo: { ...t },
      };
      const ns = makeMove(state, tpMove, false);
      if (inCheck(ns, p.color)) continue;
      if (isSquareAttacked(ns, t, opposite(p.color))) continue;
      if (adjacency) {
        const adjacent = teleportIsAdjacentToPiece(state, t, from);
        if (adjacent && !inCheck(ns, opposite(p.color))) continue;
      }
      out.push(tpMove);
    }
  }

  return out;
}

function canSaveKing(state: GameState, king: Square): boolean {
  const kingPiece = pieceAt(state, king);
  if (!kingPiece) return false;
  for (let rank = 0; rank < boardHeight(state); rank++) {
    for (let file = 0; file < boardWidth(state); file++) {
      const from = { file, rank };
      if (pieceAt(state, from)?.color !== kingPiece.color) continue;
      for (const move of pseudoMovesFrom(state, from)) {
        const next = makeMove(state, move, false);
        const location = sqEq(from, king) ? move.to : king;
        const surviving = pieceAt(next, location);
        if (surviving?.type === "K" && surviving.color === kingPiece.color
          && surviving.kingId === kingPiece.kingId
          && !enemyColors(kingPiece.color, next).some((enemy) => isSquareAttacked(next, location, enemy))) return true;
      }
    }
  }
  return false;
}

export function allLegalMoves(state: GameState): Move[] {
  const out: Move[] = [];
  for (let r = 0; r < boardHeight(state); r++) for (let f = 0; f < boardWidth(state); f++) {
    const p = state.board[r][f];
    if (!p || p.color !== state.turn) continue;
    const from = { file: f, rank: r };
    if (state.variant === "antichess") out.push(...pseudoMovesFrom(state, from));
    else out.push(...legalMovesFrom(state, from));
  }
  if (state.variant === "antichess") {
    const captures = out.filter((move) => move.captured);
    if (captures.length > 0) return captures;
  }
  return out;
}

export function capturedSquareForMove(move: Move): Square | null {
  if (!move.captured) return null;
  return move.isEnPassant ? { file: move.to.file, rank: move.from.rank } : move.to;
}

/** Squares containing pieces that an opponent could legally capture. */
export function threatenedPieceSquares(state: GameState): Set<string> {
  const threatened = new Set<string>();
  const colors: Color[] = state.variant === "four-player" ? FOUR_PLAYER_ORDER : ["w", "b"];
  for (const color of colors) {
    if (state.eliminatedColors?.includes(color)) continue;
    const position = { ...state, turn: color, enPassant: color === state.turn ? state.enPassant : null };
    for (const move of allLegalMoves(position)) {
      const square = capturedSquareForMove(move);
      if (square) threatened.add(`${square.file},${square.rank}`);
    }
  }
  return threatened;
}

export type GameResult =
  | { kind: "ongoing" }
  | { kind: "checkmate"; winner: Color }
  | { kind: "antichess"; winner: Color }
  | { kind: "timeout"; winner: Color }
  | { kind: "stalemate" }
  | { kind: "fifty-move" }
  | { kind: "threefold" }
  | { kind: "insufficient" };

export function gameResult(state: GameState, legalMoves?: Move[]): GameResult {
  if (state.timedOutWinner) return { kind: "timeout", winner: state.timedOutWinner };
  if (state.variant === "antichess") {
    const remaining = state.board
      .flat()
      .filter((piece) => piece?.color === state.turn)
      .length;
    if (remaining === 0 || allLegalMoves(state).length === 0) {
      return { kind: "antichess", winner: state.turn };
    }
    return { kind: "ongoing" };
  }
  if (state.variant === "double-king") {
    const whiteKings = kingsOf(state, "w").length;
    const blackKings = kingsOf(state, "b").length;
    if (whiteKings === 0) return { kind: "checkmate", winner: "b" };
    if (blackKings === 0) return { kind: "checkmate", winner: "w" };
    if (allLegalMoves(state).length === 0) {
      return inCheck(state, state.turn)
        ? { kind: "checkmate", winner: opposite(state.turn) }
        : { kind: "stalemate" };
    }
    return { kind: "ongoing" };
  }
  if (state.variant === "four-player") {
    const active = FOUR_PLAYER_ORDER.filter(
      (color) => !state.eliminatedColors?.includes(color)
    );
    if (active.length === 1) return { kind: "checkmate", winner: active[0] };
    return { kind: "ongoing" };
  }
  if (state.variant === "lava" || state.variant === "water") {
    if (kingsOf(state, "w").length === 0) return { kind: "checkmate", winner: "b" };
    if (kingsOf(state, "b").length === 0) return { kind: "checkmate", winner: "w" };
  }
  const moves = legalMoves ?? allLegalMoves(state);
  if (moves.length === 0) {
    if (inCheck(state, state.turn)) return { kind: "checkmate", winner: opposite(state.turn) };
    return { kind: "stalemate" };
  }

  if (state.halfmove >= 100) return { kind: "fifty-move" };
  if (isInsufficientMaterial(state)) return { kind: "insufficient" };
  if (isThreefoldRepetition(state)) return { kind: "threefold" };
  return { kind: "ongoing" };
}

/** Santa Chess uses ordinary legal moves, but the checkmated player wins. */
export function santaGameResult(state: GameState, legalMoves?: Move[]): GameResult {
  const result = gameResult(state, legalMoves);
  if (result.kind === "checkmate") return { kind: "checkmate", winner: opposite(result.winner) };
  return result;
}

function hasAntichessCapture(state: GameState): boolean {
  for (let rank = 0; rank < boardHeight(state); rank++) {
    for (let file = 0; file < boardWidth(state); file++) {
      const piece = pieceAt(state, { file, rank });
      if (!piece || piece.color !== state.turn) continue;
      if (pseudoMovesFrom(state, { file, rank }).some((move) => move.captured)) {
        return true;
      }
    }
  }
  return false;
}

function isThreefoldRepetition(state: GameState): boolean {
  const keys = state.positionKeys;
  if (!keys || keys.length === 0) return false;
  const current = keys[keys.length - 1];
  let count = 0;
  for (const k of keys) if (k === current) { count++; if (count >= 3) return true; }
  return false;
}

function isInsufficientMaterial(state: GameState): boolean {
  const pieces: Piece[] = [];
  for (const row of state.board) for (const p of row) if (p) pieces.push(p);
  if (state.variant === "extreme") return pieces.length === 2 && pieces.every((p) => p.type === "K");
  if (pieces.length === 2) return true; // K vs K
  if (pieces.length === 3) {
    return pieces.some((p) => p.type === "B" || p.type === "N");
  }
  return false;
}
