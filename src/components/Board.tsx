import { CSSProperties, useLayoutEffect, useMemo, useRef, useState } from "react";
import { boardHeight, boardWidth, isLavaSquare, isRemovedSquare, isStoneSquare, Move, Piece as PieceT, Square, squareName, waterAt, type Color } from "../engine/board";
import { capturedSquareForMove, checkedKings, threatenedPieceSquares } from "../engine/rules";
import { isLocalTwoPlayerMode, useGame } from "../GameContext";
import { customPieceDefFor } from "../engine/board";
import { Piece } from "./Piece";
import { pieceTourVisitedSquares } from "../engine/speedrun";
import { CAPTURE_EXPLOSION_MS, slideDurationMs } from "../engine/animation";

function isLegalTarget(legal: Move[], sq: Square): Move | undefined {
  return legal.find((m) => m.to.file === sq.file && m.to.rank === sq.rank);
}

function squareKey(sq: Square): string {
  return `${sq.file},${sq.rank}`;
}

interface Props {
  flipped?: boolean;
  puzzleView?: boolean;
}

interface PendingPromo {
  from: Square;
  to: Square;
  color: Color;
}

function CaptureBoom() {
  return (
    <span className="boom" aria-hidden="true">
      <span className="boom-core">💥</span>
      {["✨", "⭐", "💫", "🔥", "✨", "⭐"].map((particle, index) => (
        <span key={index} className={`boom-bit b${index + 1}`}>{particle}</span>
      ))}
    </span>
  );
}

export function Board({ flipped: requestedFlip = false, puzzleView = false }: Props) {
  const {
    state,
    gameHistory = [],
    selected,
    legalFromSelected,
    select,
    tryMove,
    result,
    store,
    mode,
    hint,
    lastMoveReplayNonce,
    moveFeedback,
    clearMoveFeedback,
    queenChaseTarget
  } = useGame();
  const localTwoPlayer = !puzzleView && isLocalTwoPlayerMode(mode);
  const flipped = puzzleView ? requestedFlip : localTwoPlayer && store.settings.autoFlip && requestedFlip;
  const theme = store.settings.theme;
  const pieceSet = store.settings.pieceSet;
  const animationSpeed = store.settings.animationSpeed;
  const [pending, setPending] = useState<PendingPromo | null>(null);
  const [isAnimatingLastMove, setIsAnimatingLastMove] = useState(false);
  const [showCaptureBoom, setShowCaptureBoom] = useState(false);
  const rankCount = boardHeight(state);
  const fileCount = boardWidth(state);
  const ranks = Array.from({ length: rankCount }, (_, index) => flipped ? index : rankCount - 1 - index);
  const files = Array.from({ length: fileCount }, (_, index) => flipped ? fileCount - 1 - index : index);
  const squareFontSize = Math.max(12, Math.min(48, Math.floor(420 / Math.max(rankCount, fileCount))));

  const onSquareClick = (sq: Square) => {
    if (result.kind !== "ongoing") return;
    const target = isLegalTarget(legalFromSelected, sq);
    if (selected && target) {
      if (target.isPortalEntry) {
        // Deferred-warp teleport: destination is unique, no picker needed.
        tryMove(selected, sq, undefined, sq);
        return;
      }
      if (target.promotion) {
        if (
          mode.kind === "speedrun"
          && (mode.category.kind === "pawn-solo" || mode.category.kind === "pawn-army")
        ) {
          tryMove(selected, sq, "Q");
          return;
        }
        setPending({ from: selected, to: sq, color: state.turn });
        return;
      }
      tryMove(selected, sq);
      return;
    }
    const piece = state.board[sq.rank][sq.file];
    if (piece && piece.color === state.turn) select(sq);
    else select(null);
  };

  const lastMove = state.history[state.history.length - 1];
  const previousAnimation = useRef({ move: lastMove, length: state.history.length, nonce: lastMoveReplayNonce });
  const capturedSquare = lastMove ? capturedSquareForMove(lastMove) : null;
  const capturedPiece = capturedSquare && gameHistory[gameHistory.length - 2]?.board[capturedSquare.rank]?.[capturedSquare.file];
  const ratedMove = moveFeedback && store.settings.showMoveRatingPopup ? state.history[moveFeedback.moveNumber - 1] : undefined;
  // Include replay nonce so "Replay" re-mounts animated pieces and restarts keyframes.
  const moveAnimIndex = state.history.length + lastMoveReplayNonce;
  const checkedKingSquares = state.variant !== "antichess"
    ? result.kind === "ongoing"
      ? checkedKings(state, state.turn)
      : (["w", "b", "r", "u"] as const).flatMap((color) => checkedKings(state, color))
    : [];
  const missingKings: { square: Square; color: Color }[] = [];
  if (result.kind !== "ongoing") {
    const lastSeen = new Map<string, { square: Square; color: Color; kingId?: "red" | "blue" }>();
    for (let index = 0; index < gameHistory.length; index++) {
      const position = gameHistory[index];
      for (let rank = 0; rank < boardHeight(position); rank++) {
        for (let file = 0; file < boardWidth(position); file++) {
          const king = position.board[rank][file];
          if (king?.type !== "K") continue;
          let square = { file, rank };
          const following = gameHistory[index + 1];
          const nextMove = following?.history[following.history.length - 1];
          if (nextMove?.piece === "K" && nextMove.color === king.color
            && nextMove.from.file === file && nextMove.from.rank === rank
            && !following.board.flat().some((p) => p?.type === "K" && p.color === king.color && p.kingId === king.kingId)) {
            square = nextMove.to;
          }
          lastSeen.set(`${king.color}:${king.kingId ?? "standard"}`, { square, color: king.color, kingId: king.kingId });
        }
      }
    }
    for (const king of lastSeen.values()) {
      if (!state.board.flat().some((piece) => piece?.type === "K" && piece.color === king.color && piece.kingId === king.kingId)) {
        missingKings.push(king);
      }
    }
  }
  const wPortals = state.portals?.w ?? [];
  const bPortals = state.portals?.b ?? [];
  const rotateBlackForFixedBoard = localTwoPlayer && !store.settings.autoFlip && store.settings.rotateBlackPiecesFixedBoard;
  const showThreats = store.settings.showThreats;
  const threats = useMemo(() => showThreats ? threatenedPieceSquares(state) : new Set<string>(), [state, showThreats]);
  const knightTourVisited = useMemo(
    () => mode.kind === "speedrun"
      ? mode.category.kind === "knight-tour"
        ? pieceTourVisitedSquares(state, "N")
        : mode.category.kind === "piece-tour"
          ? pieceTourVisitedSquares(state, mode.category.piece)
          : null
      : null,
    [mode, state]
  );

  useLayoutEffect(() => {
    const current = state.history[state.history.length - 1];
    const previous = previousAnimation.current;
    const replayed = previous.nonce !== lastMoveReplayNonce;
    previousAnimation.current = { move: current, length: state.history.length, nonce: lastMoveReplayNonce };
    setShowCaptureBoom(false);

    if (!current || current.from.file < 0 || current.to.file < 0 ||
      (!replayed && (current === previous.move || state.history.length <= previous.length))) {
      setIsAnimatingLastMove(false);
      return;
    }

    const isMobile =
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 640px)").matches;
    const instantMovement =
      mode.kind === "speedrun" || (mode.kind !== "santa" && store.settings.timerSeconds > 0);
    const durationMs = instantMovement
      ? 0
      : slideDurationMs(animationSpeed, isMobile);

    if (durationMs <= 0) {
      setIsAnimatingLastMove(false);
      if (current.captured && store.settings.explodeOnCapture) {
        setShowCaptureBoom(true);
        const boomId = window.setTimeout(() => setShowCaptureBoom(false), CAPTURE_EXPLOSION_MS);
        return () => window.clearTimeout(boomId);
      }
      return;
    }

    setIsAnimatingLastMove(true);
    let boomId: number | undefined;
    const finishId = window.setTimeout(() => {
      setIsAnimatingLastMove(false);
      if (current.captured && store.settings.explodeOnCapture) {
        setShowCaptureBoom(true);
        boomId = window.setTimeout(() => setShowCaptureBoom(false), CAPTURE_EXPLOSION_MS);
      }
    }, durationMs);

    return () => {
      window.clearTimeout(finishId);
      if (boomId !== undefined) window.clearTimeout(boomId);
    };
  }, [
    state.history,
    lastMoveReplayNonce,
    animationSpeed,
    store.settings.explodeOnCapture,
    store.settings.timerSeconds,
    mode.kind
  ]);

  return (
    <>
      <div
        className={`board board-theme-${theme} piece-set-${pieceSet} anim-speed-${animationSpeed}`}
        style={{
          aspectRatio: `${fileCount} / ${rankCount}`,
          ["--square-font-size" as string]: `${squareFontSize}px`,
          ["--file-count" as string]: fileCount,
          ["--rank-count" as string]: rankCount,
        }}
      >
        {ranks.map((r) => (
          <div key={r} className="board-row">
            {files.map((f) => {
              const sq: Square = { file: f, rank: r };
              const piece: PieceT | null = state.board[r][f];
              const missingKing = missingKings.find(({ square }) => square.file === f && square.rank === r);
              const capturedHere = capturedSquare?.file === f && capturedSquare.rank === r;
              const explodeHere = capturedHere && showCaptureBoom && store.settings.explodeOnCapture;
              if (state.activeSquares && !state.activeSquares[r]?.[f]) {
                return <div key={f} className="square board-shape-hole" aria-hidden="true" />;
              }
              if (isStoneSquare(state, sq)) {
                const stonePiece = state.stoneSquares?.find((stone) => stone.file === f && stone.rank === r)?.piece;
                return (
                  <div key={f} className="square board-stone-square" aria-label={`${squareName(sq)} ${stonePiece ? `${stonePiece.color} ${stonePiece.type} turned to stone` : "stone"}`}>
                    {stonePiece ? (
                      <span className="stone-piece"><Piece color={stonePiece.color} type={stonePiece.type} set={pieceSet} medusa={stonePiece.medusa} /></span>
                    ) : <span aria-hidden="true">🪨</span>}
                    {missingKing && <span className="missing-king" aria-label={`${missingKing.color} king last seen here`}>♔</span>}
                    {explodeHere && <CaptureBoom key={`boom-${moveAnimIndex}`} />}
                  </div>
                );
              }
              const lava = isLavaSquare(state, sq);
              if (isRemovedSquare(state, sq)) {
                return <div key={f} className="square board-removed-square" aria-label={`${squareName(sq)} disappeared`}>{missingKing && <span className="missing-king" aria-label={`${missingKing.color} king last seen here`}>♔</span>}</div>;
              }
              const isLight = (r + f) % 2 === 1;
              const isSelected = selected && selected.file === f && selected.rank === r;
              const legal = isLegalTarget(legalFromSelected, sq);
              const isLastFrom = lastMove && lastMove.from.file === f && lastMove.from.rank === r && f >= 0;
              const isLastTo = lastMove && lastMove.to.file === f && lastMove.to.rank === r && f >= 0;
              const isLastTeleport =
                lastMove && lastMove.portalTo && lastMove.portalTo.file === f && lastMove.portalTo.rank === r;
              const isChecked = checkedKingSquares.some(
                (king) => king.file === f && king.rank === r
              );
              const isHintFrom = hint && hint.from.file === f && hint.from.rank === r;
              const isHintTo = hint && hint.to.file === f && hint.to.rank === r;
              const isQueenTarget =
                queenChaseTarget?.file === f && queenChaseTarget.rank === r;
              const water = waterAt(state, sq);
              const isKnightVisited = knightTourVisited?.has(`${f},${r}`);
              const isPortalW = wPortals.some((p) => p.file === f && p.rank === r);
              const isPortalB = bPortals.some((p) => p.file === f && p.rank === r);
              const isThreatened = !!piece && showThreats && threats.has(squareKey(sq));
              const slideEnd = lastMove?.portalTo ?? lastMove?.to;
              const isSlideDestination =
                !!slideEnd && slideEnd.file === f && slideEnd.rank === r;
              const isTeleportTarget =
                !!legal && !!legal.isPortalEntry;
              const classes = [
                "square",
                isLight ? "light" : "dark",
                lava ? "board-lava-square" : "",
                isThreatened ? "threatened-piece" : "",
                isSelected ? "selected" : "",
                legal && !isTeleportTarget ? (piece ? "legal-capture" : "legal-move") : "",
                isTeleportTarget ? "legal-teleport" : "",
                (isLastFrom || isLastTo || isLastTeleport) ? "last-move" : "",
                isSlideDestination && isAnimatingLastMove ? "animating-destination" : "",
                isChecked ? "in-check" : "",
                result.kind !== "ongoing" && piece?.type === "K" ? "review-king" : "",
                isHintFrom ? "hint-from" : "",
                isHintTo ? "hint-to" : "",
                isKnightVisited ? "knight-tour-visited" : "",
                isQueenTarget ? "queen-chase-target" : "",
                water ? "water-square" : ""
              ].filter(Boolean).join(" ");

              // Slide animation vars on the destination square of the last move.
              // For a portal teleport, slide from the from-square to the final
              // landing (portalTo). Otherwise slide to `to` as usual.
              let slideStyle: CSSProperties | undefined;
              let slideKey: string | undefined;
              const slideHere =
                slideEnd && slideEnd.file === f && slideEnd.rank === r && lastMove && piece;
              // Animate every move as a continuous linear slide. For portal
              // entries, slide from `from` directly to the final `portalTo`.
              if (slideHere && lastMove && slideEnd) {
                const df = lastMove.from.file - slideEnd.file;
                const dr = slideEnd.rank - lastMove.from.rank;
                const sign = flipped ? -1 : 1;
                slideStyle = {
                  ["--slide-dx" as string]: `${sign * df * 100}%`,
                  ["--slide-dy" as string]: `${sign * dr * 100}%`
                };
                slideKey = `slide-${moveAnimIndex}`;
              }
              const capturedColor = capturedPiece?.color ?? (state.variant === "four-player" ? null : lastMove?.color === "w" ? "b" : "w");
              const showCapturedGhost = capturedHere && isAnimatingLastMove && !!lastMove?.captured;

              return (
                <button
                  key={f}
                  className={classes}
                  aria-label={`${squareName(sq)}${lava ? " lava" : ""}${isThreatened ? " threatened" : ""}`}
                  onClick={() => onSquareClick(sq)}
                >
                  {lava && <span aria-hidden="true">🔥</span>}
                  {missingKing && <span className="missing-king" aria-label={`${missingKing.color} king last seen here`}>♔</span>}
                  {(isPortalW || isPortalB) && (
                    <span
                      className={`portal ${isPortalW ? "portal-w" : "portal-b"}`}
                      aria-hidden="true"
                    />
                  )}
                  {isQueenTarget && (
                    <span className="queen-chase-marker" aria-hidden="true">
                      <span>🎯</span>
                      <small>TARGET</small>
                    </span>
                  )}
                  {isThreatened && <span className="threat-marker" aria-hidden="true">!</span>}
                  {showCapturedGhost && capturedColor && lastMove?.captured && (
                    <span className="captured-ghost" aria-hidden="true">
                      <Piece
                        color={capturedColor}
                        type={lastMove.captured}
                        set={pieceSet}
                        rotate={rotateBlackForFixedBoard && capturedColor === "b"}
                        customPieceDef={customPieceDefFor(state, capturedPiece)}
                      />
                    </span>
                  )}
                  {piece && (
                    <span
                      key={slideKey}
                      className={
                        slideKey && isAnimatingLastMove
                          ? `piece-wrap piece-sliding${piece.kingId ? ` king-${piece.kingId}` : ""}`
                          : `piece-wrap${piece.kingId ? ` king-${piece.kingId}` : ""}`
                      }
                      style={slideStyle}
                    >
                      <Piece
                        color={piece.color}
                        type={piece.type}
                        set={pieceSet}
                        rotate={rotateBlackForFixedBoard && piece.color === "b"}
                        customPieceDef={customPieceDefFor(state, piece)}
                        medusa={piece.medusa}
                      />
                      {piece.kingId && (
                        <span className={`king-id ${piece.kingId}`} aria-label={`${piece.kingId} king`}>
                          {piece.kingId === "red" ? "R" : "B"}
                        </span>
                      )}
                      {water && (
                        <span className="water-counter" aria-label={`${water.turnsLeft} water turns remaining`}>
                          {water.turnsLeft}
                        </span>
                      )}
                    </span>
                  )}
                  {explodeHere && <CaptureBoom key={`boom-${moveAnimIndex}`} />}
                  {ratedMove && moveFeedback && ratedMove.to.file === f && ratedMove.to.rank === r && (
                    <span className={`move-rating-badge grade-${moveFeedback.grade}`} aria-hidden="true">
                      {moveFeedback.emoji}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {moveFeedback && store.settings.showMoveRatingPopup && (
        <div className={`move-rating-toast grade-${moveFeedback.grade}`} role="status" aria-live="polite">
          <button className="move-rating-dismiss" onClick={clearMoveFeedback} aria-label="Dismiss move rating">✕</button>
          <div className="move-rating-emoji" aria-hidden="true">{moveFeedback.emoji}</div>
          <div className="move-rating-copy">
            <strong>{moveFeedback.playerName}: {moveFeedback.label}</strong>
            <span>{moveFeedback.title} · {moveFeedback.score}/100</span>
          </div>
        </div>
      )}

      {pending && (
        <div className="modal-overlay" onClick={() => setPending(null)}>
          <div className={`modal promo-picker piece-set-${pieceSet}`} onClick={(e) => e.stopPropagation()}>
            <h3>Promote pawn to</h3>
            <div className="promo-buttons">
              {(state.variant === "antichess"
                ? ["Q", "R", "B", "N", "K"] as const
                : ["Q", "R", "B", "N"] as const
              ).map((p) => (
                <button key={p} className="promo-button" onClick={() => {
                  tryMove(pending.from, pending.to, p);
                  setPending(null);
                }}>
                  <Piece color={pending.color} type={p} set={pieceSet} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
