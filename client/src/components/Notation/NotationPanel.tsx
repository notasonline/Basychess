import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  CopyPlus,
  Eraser,
  GitBranch,
  MessageSquare,
  Redo2,
  Save,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import {
  CHESS_NAGS,
  CLASSIFICATION_META,
  CLASSIFICATION_ORDER,
  Classification,
  DatabaseInfo,
  GameHeaders,
  MoveNode,
  NAG_BY_CODE,
  findNodeById,
  formatOpeningDisplay,
  getPathToNode,
  isNodeInVariation,
} from "@basychess/shared";
import { detectDeepestOpening, preloadOpeningBook } from "../../services/openingBook";
import { useI18n } from "../../i18n";

interface NotationPanelProps {
  root: MoveNode;
  currentNode: MoveNode;
  headers: GameHeaders;
  databases: DatabaseInfo[];
  activeDatabaseId: string;
  activeGameId: number | null;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  evaluatingLiveMove?: boolean;
  openCommentRequest?: { seq: number; nodeId: string } | null;
  onConsumeCommentRequest?: () => void;
  variationChoices?: MoveNode[] | null;
  variationParentFen?: string;
  onChooseVariation?: (nodeId: string) => void;
  onCloseVariationChoices?: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSelectNode: (nodeId: string) => void;
  onPromoteVariation: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onDeleteVariation: (nodeId: string) => void;
  onClearNodeAnnotations: (nodeId: string) => void;
  onToggleNag: (nagCode: string, targetNodeId?: string) => void;
  onSetClassification: (c: Classification | undefined) => void;
  onUpdateComment: (text: string, targetNodeId?: string, recordUndo?: boolean) => void;
  onUpdateHeaders: (patch: Partial<GameHeaders>) => void;
  onSaveGame: (targetDbId?: string, saveAsNew?: boolean) => void;
  onNotify: (msg: string) => void;
}

function getMovePrefix(parentFen: string): { num: number; isWhite: boolean } {
  const parts = parentFen.split(" ");
  return {
    isWhite: parts[1] !== "b",
    num: parseInt(parts[5] || "1", 10) || 1,
  };
}

function buildMovePreview(node: MoveNode, maxExtra = 3): string {
  const parts: string[] = [];
  let curr: MoveNode | undefined = node.children[0];
  for (let i = 0; i < maxExtra && curr; i++) {
    const prevFen: string = i === 0 ? node.fen : (parts.length > 0 ? curr.fen : node.fen);
    void prevFen;
    parts.push(curr.san || "");
    curr = curr.children[0];
  }
  return parts.filter(Boolean).join(" ");
}

export const NotationPanel: React.FC<NotationPanelProps> = ({
  root,
  currentNode,
  headers,
  databases,
  activeDatabaseId,
  activeGameId,
  dirty,
  canUndo,
  canRedo,
  evaluatingLiveMove = false,
  openCommentRequest = null,
  onConsumeCommentRequest,
  variationChoices = null,
  variationParentFen = "",
  onChooseVariation,
  onCloseVariationChoices,
  onUndo,
  onRedo,
  onSelectNode,
  onPromoteVariation,
  onDeleteNode,
  onDeleteVariation,
  onClearNodeAnnotations,
  onToggleNag,
  onSetClassification,
  onUpdateComment,
  onUpdateHeaders,
  onSaveGame,
  onNotify,
}) => {
  const [showHeaders, setShowHeaders] = useState(false);
  const [saveTargetDb, setSaveTargetDb] = useState(activeDatabaseId);
  const [showSaveAs, setShowSaveAs] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    node: MoveNode;
    moveLabel: string;
    inVariation: boolean;
  } | null>(null);

  // Discreet floating Comment Dialog (opened from right-click "Comentar este lance")
  const [commentDialog, setCommentDialog] = useState<{
    nodeId: string;
    moveLabel: string;
    draft: string;
    nags: string[];
  } | null>(null);
  const dialogTextareaRef = useRef<HTMLTextAreaElement>(null);

  // Variation Picker highlighted index
  const [pickerIdx, setPickerIdx] = useState(0);
  const notationBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPickerIdx(0);
  }, [variationChoices]);

  // Open discreet Comment Dialog immediately when triggered by keyboard shortcut (e.g. 'c')
  useEffect(() => {
    if (!openCommentRequest) return;
    const node = findNodeById(root, openCommentRequest.nodeId) || currentNode;
    let label = node.san || "Posição Inicial";
    if (node.parentId && node.san) {
      const parent = findNodeById(root, node.parentId);
      if (parent) {
        const { num, isWhite } = getMovePrefix(parent.fen);
        label = `${isWhite ? `${num}.` : `${num}...`} ${node.san}`;
      }
    }
    setCommentDialog({
      nodeId: node.id,
      moveLabel: label,
      draft: node.comment || "",
      nags: [...node.nags],
    });
    onConsumeCommentRequest?.();
  }, [openCommentRequest?.seq]);

  // Auto-focus discreet comment dialog textarea
  useEffect(() => {
    if (!commentDialog) return;
    const t = setTimeout(() => {
      const el = dialogTextareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }, 20);
    return () => clearTimeout(t);
  }, [commentDialog?.nodeId]);

  // Keyboard navigation for ChessBase-style Variation Picker
  useEffect(() => {
    if (!variationChoices || variationChoices.length < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if (commentDialog) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        setPickerIdx((i) => (i + 1) % variationChoices.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        setPickerIdx((i) => (i - 1 + variationChoices.length) % variationChoices.length);
      } else if (e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        const chosen = variationChoices[pickerIdx] || variationChoices[0];
        if (chosen) onChooseVariation?.(chosen.id);
      } else if (e.key === "Escape" || e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        onCloseVariationChoices?.();
      } else if (e.key >= "1" && e.key <= "9") {
        const idx = parseInt(e.key, 10) - 1;
        if (idx >= 0 && idx < variationChoices.length) {
          e.preventDefault();
          e.stopPropagation();
          onChooseVariation?.(variationChoices[idx].id);
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [variationChoices, pickerIdx, commentDialog, onChooseVariation, onCloseVariationChoices]);

  // Keep active move smoothly scrolled ONLY inside .notation-box (never scrolls outer .studio-tab-body!)
  useEffect(() => {
    const box = notationBoxRef.current;
    if (!box) return;
    const activeEl = box.querySelector(".move-chip.active") as HTMLElement | null;
    if (!activeEl) return;

    const boxRect = box.getBoundingClientRect();
    const elRect = activeEl.getBoundingClientRect();
    const pad = 12;

    if (elRect.top < boxRect.top + pad) {
      const delta = elRect.top - (boxRect.top + pad);
      box.scrollTo({ top: Math.max(0, box.scrollTop + delta), behavior: "smooth" });
    } else if (elRect.bottom > boxRect.bottom - pad) {
      const delta = elRect.bottom - (boxRect.bottom - pad);
      box.scrollTo({ top: box.scrollTop + delta, behavior: "smooth" });
    }
  }, [currentNode.id]);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCtxMenu(null);
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [ctxMenu]);

  const openMoveContextMenu = (e: React.MouseEvent, node: MoveNode, moveLabel: string) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(e.clientX, window.innerWidth - 245);
    const y = Math.min(e.clientY, window.innerHeight - 310);
    setCtxMenu({
      x: Math.max(8, x),
      y: Math.max(8, y),
      node,
      moveLabel,
      inVariation: isNodeInVariation(root, node.id),
    });
  };

  const renderMoveChip = (m: MoveNode, labelPrefix: string) => {
    const isActive = m.id === currentNode.id;
    const cMeta = m.classification ? CLASSIFICATION_META[m.classification] : null;
    const nagSymbols = m.nags
      .map((code) => NAG_BY_CODE[code]?.symbol || code)
      .join("");
    const fullLabel = `${labelPrefix} ${m.san || ""}`.trim();

    return (
      <span
        key={m.id}
        className={`move-chip ${isActive ? "active" : ""}`}
        style={
          !isActive && cMeta
            ? { borderColor: cMeta.color, background: cMeta.bg }
            : undefined
        }
        onClick={() => onSelectNode(m.id)}
        onContextMenu={(e) => openMoveContextMenu(e, m, fullLabel)}
        title="Clique para ir até este lance · Botão direito para comentar, promover ou apagar"
      >
        {m.san}
        {nagSymbols && (
          <span style={{ color: isActive ? "#fff" : "var(--amber)", fontWeight: 700 }}>
            {nagSymbols}
          </span>
        )}
        {cMeta && <img src={cMeta.icon} alt={cMeta.label} className="mini-badge" />}
        {(m.arrows.length > 0 || m.circles.length > 0) && (
          <span title="Possui setas/círculos vinculados" style={{ fontSize: 10 }}>
            ↗
          </span>
        )}
      </span>
    );
  };

  /** Render an indented variation branch (preserving subtle underline & smaller font, with nested sub-variations cleanly indented below!) */
  const renderVariationBranch = (
    startNode: MoveNode,
    parentFen: string,
    depth = 0
  ): React.ReactNode => {
    const inlineParts: React.ReactNode[] = [];
    const nestedSubVarGroups: React.ReactNode[] = [];

    let curr: MoveNode | undefined = startNode;
    let currParentFen = parentFen;
    let forceNum = true;

    while (curr) {
      const { num, isWhite } = getMovePrefix(currParentFen);
      const showNum = isWhite || forceNum;
      const prefix = isWhite ? `${num}.` : `${num}...`;

      inlineParts.push(
        <React.Fragment key={`vn-${curr.id}`}>
          {showNum && (
            <span
              className="mono"
              style={{ color: "var(--text-muted)", fontSize: 10.5, marginLeft: inlineParts.length ? 5 : 0, marginRight: 1 }}
            >
              {prefix}
            </span>
          )}
          {renderMoveChip(curr, prefix)}
          {curr.comment && <span className="inline-comment">{curr.comment}</span>}
        </React.Fragment>
      );

      if (curr.children.length === 0) break;

      const nextMain: MoveNode = curr.children[0];
      const nextSubVars: MoveNode[] = curr.children.slice(1);

      if (nextSubVars.length > 0) {
        // Render main continuation first, then attach nested sub-variations cleanly below!
        const nextParentFen = curr.fen;
        const { num: nNum, isWhite: nWhite } = getMovePrefix(nextParentFen);
        const nPrefix = nWhite ? `${nNum}.` : `${nNum}...`;
        inlineParts.push(
          <React.Fragment key={`vn-m-${nextMain.id}`}>
            <span
              className="mono"
              style={{ color: "var(--text-muted)", fontSize: 10.5, marginLeft: 5, marginRight: 1 }}
            >
              {nPrefix}
            </span>
            {renderMoveChip(nextMain, nPrefix)}
            {nextMain.comment && <span className="inline-comment">{nextMain.comment}</span>}
          </React.Fragment>
        );
        nestedSubVarGroups.push(
          <div key={`subvars-${curr.id}`} className="notation-subvar-group">
            {nextSubVars.map((sv) => renderVariationBranch(sv, nextParentFen, depth + 1))}
          </div>
        );

        // Continue walking after nextMain
        if (nextMain.children.length > 0) {
          currParentFen = nextMain.fen;
          curr = nextMain.children[0];
          forceNum = true;
          // If nextMain itself has sibling subvariations on its children, loop will pick them up!
          const extraVars: MoveNode[] = nextMain.children.slice(1);
          if (extraVars.length > 0) {
            nestedSubVarGroups.push(
              <div key={`subvars-after-${nextMain.id}`} className="notation-subvar-group">
                {extraVars.map((sv) => renderVariationBranch(sv, nextMain.fen, depth + 1))}
              </div>
            );
          }
          continue;
        }
        break;
      }

      forceNum = Boolean(curr.comment);
      currParentFen = curr.fen;
      curr = nextMain;
    }

    return (
      <div key={`varbranch-${startNode.id}`} className="notation-var-branch">
        <div>{inlineParts}</div>
        {nestedSubVarGroups}
      </div>
    );
  };

  /** Render mainline as a crisp Lichess / ChessBase 2-column move table with variations cleanly indented BELOW each move row! */
  const renderMainlineTable = (): React.ReactNode[] => {
    const blocks: React.ReactNode[] = [];
    let parent: MoveNode = root;

    while (parent.children.length > 0) {
      const first = parent.children[0];
      const firstVars = parent.children.slice(1);
      const { num, isWhite } = getMovePrefix(parent.fen);

      if (isWhite) {
        const hasWhiteInterrupt = firstVars.length > 0 || Boolean(first.comment);

        if (hasWhiteInterrupt || first.children.length === 0) {
          blocks.push(
            <div key={`row-w-${first.id}`} className="notation-main-row">
              <div className="notation-move-num">{num}</div>
              <div className="notation-cell">{renderMoveChip(first, `${num}.`)}</div>
              <div className="notation-cell">
                {first.children.length > 0 && <span className="notation-ellipsis">...</span>}
              </div>
            </div>
          );
          if (first.comment) {
            blocks.push(
              <div key={`cmt-${first.id}`} className="notation-comment-row">
                {first.comment}
              </div>
            );
          }
          if (firstVars.length > 0) {
            blocks.push(
              <div key={`vgrp-${parent.id}`} className="notation-var-group">
                {firstVars.map((v) => renderVariationBranch(v, parent.fen, 0))}
              </div>
            );
          }
          parent = first;
          continue;
        }

        // Standard paired row: [Move# | White Move | Black Move]
        const black = first.children[0];
        const blackVars = first.children.slice(1);
        blocks.push(
          <div key={`row-wb-${first.id}`} className="notation-main-row">
            <div className="notation-move-num">{num}</div>
            <div className="notation-cell">{renderMoveChip(first, `${num}.`)}</div>
            <div className="notation-cell">{renderMoveChip(black, `${num}...`)}</div>
          </div>
        );
        if (black.comment) {
          blocks.push(
            <div key={`cmt-${black.id}`} className="notation-comment-row">
              {black.comment}
            </div>
          );
        }
        if (blackVars.length > 0) {
          blocks.push(
            <div key={`vgrp-${first.id}`} className="notation-var-group">
              {blackVars.map((v) => renderVariationBranch(v, first.fen, 0))}
            </div>
          );
        }
        parent = black;
      } else {
        // Black move row (after a split White row OR Black-to-move custom FEN)
        blocks.push(
          <div key={`row-b-${first.id}`} className="notation-main-row">
            <div className="notation-move-num">{num}</div>
            <div className="notation-cell">
              <span className="notation-ellipsis">...</span>
            </div>
            <div className="notation-cell">{renderMoveChip(first, `${num}...`)}</div>
          </div>
        );
        if (first.comment) {
          blocks.push(
            <div key={`cmt-${first.id}`} className="notation-comment-row">
              {first.comment}
            </div>
          );
        }
        if (firstVars.length > 0) {
          blocks.push(
            <div key={`vgrp-${parent.id}`} className="notation-var-group">
              {firstVars.map((v) => renderVariationBranch(v, parent.fen, 0))}
            </div>
          );
        }
        parent = first;
      }
    }

    return blocks;
  };

  const { lang, tr } = useI18n();
  const [bookReady, setBookReady] = useState(false);

  useEffect(() => {
    let alive = true;
    void preloadOpeningBook().then(() => {
      if (alive) setBookReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  const liveOpening = useMemo(() => {
    const pathNodes = getPathToNode(root, currentNode.id);
    const fens = pathNodes.map((n) => n.fen);
    if (bookReady) {
      const hit = detectDeepestOpening(fens, lang);
      if (hit) return { eco: hit.eco, name: hit.name };
    }
    if (headers.ECO || headers.Opening) {
      const disp = formatOpeningDisplay(headers.ECO, headers.Opening, lang);
      if (disp.eco !== "—" || (headers.Opening && headers.Opening !== "?")) {
        return { eco: disp.eco, name: disp.name };
      }
    }
    return null;
  }, [root, currentNode.id, headers.ECO, headers.Opening, bookReady, lang]);

  const moveNags = CHESS_NAGS.filter((n) => n.category === "move");
  const evalNags = CHESS_NAGS.filter((n) => n.category === "eval" || n.category === "positional");
  const currentInVariation = currentNode.parentId !== null && isNodeInVariation(root, currentNode.id);

  const pickerPrefix = variationParentFen
    ? (() => {
        const p = getMovePrefix(variationParentFen);
        return p.isWhite ? `${p.num}.` : `${p.num}...`;
      })()
    : "";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Game Actions & Collapsible Headers */}
      <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => setShowHeaders((v) => !v)}
            style={{ fontWeight: 600 }}
          >
            {showHeaders ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            Metadados ({headers.White} vs {headers.Black})
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
            <button
              className="btn btn-sm btn-ghost"
              disabled={!canUndo}
              onClick={onUndo}
              title="Desfazer última edição na partida (Ctrl+Z)"
            >
              <Undo2 size={13} />
            </button>
            <button
              className="btn btn-sm btn-ghost"
              disabled={!canRedo}
              onClick={onRedo}
              title="Refazer edição (Ctrl+Y)"
            >
              <Redo2 size={13} />
            </button>

            <button
              className={`btn btn-sm ${dirty ? "btn-primary" : ""}`}
              onClick={() => onSaveGame(activeDatabaseId, false)}
              title="Salvar alterações na base atual (Ctrl+S)"
            >
              <Save size={13} />
              {activeGameId ? (dirty ? "Salvar*" : "Salvo") : "Salvar na Base"}
            </button>
            <button
              className="btn btn-sm"
              onClick={() => {
                setSaveTargetDb(activeDatabaseId);
                setShowSaveAs((v) => !v);
              }}
              title="Adicionar/Copiar esta partida para outra base de dados"
            >
              <CopyPlus size={13} /> Adicionar à Base...
            </button>
          </div>
        </div>

        {showSaveAs && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "7px 9px",
              borderRadius: 7,
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <span style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>Salvar cópia na base:</span>
            <select
              value={saveTargetDb}
              onChange={(e) => setSaveTargetDb(e.target.value)}
              style={{ flex: 1 }}
            >
              {databases.map((db) => (
                <option key={db.id} value={db.id}>
                  {db.name} ({db.gameCount.toLocaleString("pt-BR")})
                </option>
              ))}
            </select>
            <button
              className="btn btn-sm btn-primary"
              onClick={() => {
                onSaveGame(saveTargetDb, true);
                setShowSaveAs(false);
              }}
            >
              Confirmar
            </button>
          </div>
        )}

        {showHeaders && (
          <div className="form-grid" style={{ paddingTop: 4 }}>
            <div className="field-group">
              <label>Brancas</label>
              <input
                type="text"
                value={headers.White || ""}
                onChange={(e) => onUpdateHeaders({ White: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>Elo Brancas</label>
              <input
                type="text"
                value={headers.WhiteElo || ""}
                onChange={(e) => onUpdateHeaders({ WhiteElo: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>Título Brancas</label>
              <select
                value={headers.WhiteTitle || ""}
                onChange={(e) => onUpdateHeaders({ WhiteTitle: e.target.value })}
              >
                <option value="">Nenhum</option>
                {["GM", "IM", "FM", "CM", "WGM", "WIM", "WFM", "NM"].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="field-group">
              <label>Pretas</label>
              <input
                type="text"
                value={headers.Black || ""}
                onChange={(e) => onUpdateHeaders({ Black: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>Elo Pretas</label>
              <input
                type="text"
                value={headers.BlackElo || ""}
                onChange={(e) => onUpdateHeaders({ BlackElo: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>Título Pretas</label>
              <select
                value={headers.BlackTitle || ""}
                onChange={(e) => onUpdateHeaders({ BlackTitle: e.target.value })}
              >
                <option value="">Nenhum</option>
                {["GM", "IM", "FM", "CM", "WGM", "WIM", "WFM", "NM"].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="field-group">
              <label>Evento</label>
              <input
                type="text"
                value={headers.Event || ""}
                onChange={(e) => onUpdateHeaders({ Event: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>Local (Site)</label>
              <input
                type="text"
                value={headers.Site || ""}
                onChange={(e) => onUpdateHeaders({ Site: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>Data (AAAA.MM.DD)</label>
              <input
                type="text"
                value={headers.Date || ""}
                onChange={(e) => onUpdateHeaders({ Date: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>Resultado</label>
              <select
                value={headers.Result || "*"}
                onChange={(e) => onUpdateHeaders({ Result: e.target.value })}
              >
                <option value="1-0">1-0</option>
                <option value="0-1">0-1</option>
                <option value="1/2-1/2">1/2-1/2</option>
                <option value="*">*</option>
              </select>
            </div>
            <div className="field-group">
              <label>ECO</label>
              <input
                type="text"
                value={headers.ECO || ""}
                onChange={(e) => onUpdateHeaders({ ECO: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>Abertura</label>
              <input
                type="text"
                value={headers.Opening || ""}
                onChange={(e) => onUpdateHeaders({ Opening: e.target.value })}
              />
            </div>
          </div>
        )}
      </div>

      {/* Interactive 2-Column Move Tree + Variation Picker */}
      <div className="notation-box" ref={notationBoxRef}>
        {liveOpening && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 7px",
              marginBottom: 6,
              borderRadius: 6,
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              fontSize: 11,
            }}
            title="Abertura identificada automaticamente pela base completa JeffML/eco.json (15.540 posições)"
          >
            <BookOpen size={12} style={{ color: "var(--accent)", flexShrink: 0 }} />
            {liveOpening.eco && liveOpening.eco !== "—" && (
              <strong className="mono" style={{ color: "var(--accent)", flexShrink: 0 }}>
                {liveOpening.eco}
              </strong>
            )}
            <span
              style={{
                color: "var(--text-primary)",
                fontWeight: 600,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {liveOpening.name}
            </span>
          </div>
        )}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 6,
            fontSize: 10.5,
            color: "var(--text-muted)",
          }}
        >
          <span>Botão direito em qualquer lance para comentar ou editar · Ctrl+Z desfaz</span>
          {evaluatingLiveMove && (
            <span style={{ color: "#8b6df7", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Sparkles size={11} /> Classificando lance...
            </span>
          )}
        </div>

        {/* Variation Picker when stepping forward at a branch */}
        {variationChoices && variationChoices.length > 1 && (
          <div className="variation-picker-card">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <strong style={{ fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 5, color: "#a78bfa" }}>
                <GitBranch size={13} /> Escolher continuação
              </strong>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 10, color: "var(--text-muted)" }}>↑↓ Enter · 1–9 · Esc</span>
                <button
                  className="btn btn-icon btn-ghost"
                  style={{ width: 22, height: 22, padding: 2 }}
                  onClick={() => onCloseVariationChoices?.()}
                  title="Fechar (Esc)"
                >
                  <X size={12} />
                </button>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {variationChoices.map((ch, idx) => {
                const cMeta = ch.classification ? CLASSIFICATION_META[ch.classification] : null;
                const preview = buildMovePreview(ch, 3);
                const selected = idx === pickerIdx;
                return (
                  <button
                    key={ch.id}
                    className={`variation-picker-item ${selected ? "selected" : ""}`}
                    onMouseEnter={() => setPickerIdx(idx)}
                    onClick={() => onChooseVariation?.(ch.id)}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      <span
                        className="mono"
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          padding: "1px 5px",
                          borderRadius: 4,
                          background: idx === 0 ? "rgba(34, 197, 94, 0.2)" : "rgba(139, 109, 247, 0.2)",
                          color: idx === 0 ? "#4ade80" : "#c4b5fd",
                          flexShrink: 0,
                        }}
                      >
                        {idx + 1}
                      </span>
                      <span className="mono" style={{ fontWeight: 700, fontSize: 12.5, flexShrink: 0 }}>
                        {pickerPrefix} {ch.san}
                      </span>
                      {cMeta && <img src={cMeta.icon} alt="" style={{ width: 13, height: 13, flexShrink: 0 }} />}
                      {preview && (
                        <span
                          className="mono"
                          style={{
                            fontSize: 11,
                            color: "var(--text-muted)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {preview}
                        </span>
                      )}
                    </div>
                    <span
                      style={{
                        fontSize: 10.5,
                        color: idx === 0 ? "#4ade80" : "var(--text-muted)",
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    >
                      {idx === 0 ? "Principal" : `Variante ${idx}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {root.comment && (
          <div className="notation-comment-row" style={{ marginLeft: 0, marginBottom: 6 }}>
            {root.comment}
          </div>
        )}
        {root.children.length === 0 ? (
          <div style={{ color: "var(--text-muted)", fontStyle: "italic", padding: "14px 4px" }}>
            Jogue lances no tabuleiro, clique em um lance na Árvore de Aberturas ou selecione uma partida na Base de Dados.
          </div>
        ) : (
          <div className="notation-table">{renderMainlineTable()}</div>
        )}
      </div>

      {/* Variation actions + Quick Chess Symbols (NAGs) + WintrChess Classifications */}
      <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 9 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
            Anotar Lance Atual:{" "}
            <span className="mono" style={{ color: "var(--text-primary)" }}>
              {currentNode.san || "Posição Inicial"}
            </span>
          </span>

          {currentNode.parentId !== null && (
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              <button
                className="btn btn-sm"
                onClick={() =>
                  setCommentDialog({
                    nodeId: currentNode.id,
                    moveLabel: currentNode.san || "Posição Inicial",
                    draft: currentNode.comment || "",
                    nags: [...currentNode.nags],
                  })
                }
                title="Abrir caixa rápida para comentar este lance"
              >
                <MessageSquare size={12} /> Comentar
              </button>
              {currentInVariation && (
                <>
                  <button
                    className="btn btn-sm"
                    onClick={() => onPromoteVariation(currentNode.id)}
                    title="Promover esta variante para a linha principal"
                  >
                    <ArrowUpCircle size={13} /> Promover Variante
                  </button>
                  <button
                    className="btn btn-sm btn-danger"
                    onClick={() => onDeleteVariation(currentNode.id)}
                    title="Apagar esta variante inteira"
                  >
                    <Trash2 size={13} /> Apagar Variante
                  </button>
                </>
              )}
              <button
                className="btn btn-sm btn-danger"
                onClick={() => onDeleteNode(currentNode.id)}
                title="Excluir a partir deste lance"
              >
                <Trash2 size={13} /> Apagar Lance
              </button>
            </div>
          )}
        </div>

        {currentNode.san && (
          <>
            <div>
              <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginBottom: 4, fontWeight: 600 }}>
                SÍMBOLOS DE XADREZ (NAGs)
              </div>
              <div className="chip-row">
                {moveNags.map((n) => {
                  const active = currentNode.nags.includes(n.code);
                  return (
                    <button
                      key={n.code}
                      className={`btn btn-sm ${active ? "btn-active" : ""}`}
                      onClick={() => onToggleNag(n.code)}
                      title={`${n.symbol} — ${n.label} (${n.code})`}
                      style={{ minWidth: 32, fontWeight: 800, color: !active ? n.color : undefined }}
                    >
                      {n.symbol}
                    </button>
                  );
                })}
                <span style={{ width: 1, background: "var(--border-subtle)", margin: "0 2px" }} />
                {evalNags.map((n) => {
                  const active = currentNode.nags.includes(n.code);
                  return (
                    <button
                      key={n.code}
                      className={`btn btn-sm ${active ? "btn-active" : ""}`}
                      onClick={() => onToggleNag(n.code)}
                      title={`${n.symbol} — ${n.label} (${n.code})`}
                      style={{ minWidth: 30, fontWeight: 700 }}
                    >
                      {n.symbol}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginBottom: 4, fontWeight: 600 }}>
                CLASSIFICAÇÃO DO LANCE
              </div>
              <div className="chip-row">
                {CLASSIFICATION_ORDER.map((c) => {
                  const meta = CLASSIFICATION_META[c];
                  const active = currentNode.classification === c;
                  return (
                    <button
                      key={c}
                      className={`btn btn-sm ${active ? "btn-active" : ""}`}
                      style={
                        active
                          ? { borderColor: meta.color, background: meta.bg, color: meta.color }
                          : undefined
                      }
                      onClick={() => onSetClassification(active ? undefined : c)}
                      title={meta.label}
                    >
                      <img src={meta.icon} alt="" style={{ width: 14, height: 14 }} />
                      <span>{meta.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* Quick inline text comment preview/editor */}
        <div className="field-group">
          <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <MessageSquare size={12} /> Comentário da posição / lance
            </span>
            {(currentNode.arrows.length > 0 || currentNode.circles.length > 0) && (
              <span style={{ color: "var(--accent)", fontSize: 10.5 }}>
                {currentNode.arrows.length} seta(s), {currentNode.circles.length} círculo(s) salvos no PGN
              </span>
            )}
          </label>
          <textarea
            rows={2}
            value={currentNode.comment}
            onChange={(e) => onUpdateComment(e.target.value)}
            placeholder="Escreva observações táticas ou use o botão direito em qualquer lance para abrir a caixa rápida de comentário..."
            style={{ width: "100%", resize: "vertical" }}
          />
        </div>
      </div>

      {/* Right-Click Context Menu for Moves */}
      {ctxMenu && (
        <div
          className="move-context-menu"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ padding: "4px 8px", fontSize: 11, fontWeight: 700, color: "var(--text-muted)" }}>
            Lance: <span className="mono" style={{ color: "var(--text-primary)" }}>{ctxMenu.moveLabel}</span>
          </div>

          <button
            className="move-context-item"
            onClick={() => {
              onSelectNode(ctxMenu.node.id);
              setCommentDialog({
                nodeId: ctxMenu.node.id,
                moveLabel: ctxMenu.moveLabel,
                draft: ctxMenu.node.comment || "",
                nags: [...ctxMenu.node.nags],
              });
              setCtxMenu(null);
            }}
          >
            <MessageSquare size={13} /> Comentar este lance...
          </button>

          {ctxMenu.inVariation && (
            <button
              className="move-context-item"
              onClick={() => {
                onPromoteVariation(ctxMenu.node.id);
                setCtxMenu(null);
              }}
            >
              <ArrowUpCircle size={13} /> Promover variante (linha principal)
            </button>
          )}

          <div className="move-context-sep" />
          <div style={{ padding: "3px 6px", display: "flex", gap: 4, flexWrap: "wrap" }}>
            {["$1", "$2", "$3", "$4", "$5", "$6"].map((code) => {
              const def = NAG_BY_CODE[code];
              const has = ctxMenu.node.nags.includes(code);
              return (
                <button
                  key={code}
                  className={`btn btn-sm ${has ? "btn-active" : ""}`}
                  style={{ minWidth: 28, padding: "2px 6px", fontWeight: 800, color: !has ? def?.color : undefined }}
                  onClick={() => {
                    onToggleNag(code, ctxMenu.node.id);
                    setCtxMenu(null);
                  }}
                  title={def?.label}
                >
                  {def?.symbol}
                </button>
              );
            })}
          </div>

          <div className="move-context-sep" />

          <button
            className="move-context-item"
            onClick={() => {
              onClearNodeAnnotations(ctxMenu.node.id);
              setCtxMenu(null);
            }}
          >
            <Eraser size={13} /> Limpar comentário / símbolos
          </button>

          <button
            className="move-context-item"
            onClick={() => {
              void navigator.clipboard?.writeText(ctxMenu.node.fen);
              onNotify("FEN desta posição copiada!");
              setCtxMenu(null);
            }}
          >
            <Copy size={13} /> Copiar FEN desta posição
          </button>

          <div className="move-context-sep" />

          <button
            className="move-context-item danger"
            onClick={() => {
              onDeleteNode(ctxMenu.node.id);
              setCtxMenu(null);
            }}
          >
            <Trash2 size={13} /> Apagar a partir deste lance
          </button>

          {ctxMenu.inVariation && (
            <button
              className="move-context-item danger"
              onClick={() => {
                onDeleteVariation(ctxMenu.node.id);
                setCtxMenu(null);
              }}
            >
              <Trash2 size={13} /> Apagar variante inteira
            </button>
          )}
        </div>
      )}

      {/* Discreet Floating Comment Dialog (no scrolling required!) */}
      {commentDialog && (
        <div
          className="comment-dialog-backdrop"
          onClick={() => setCommentDialog(null)}
        >
          <div
            className="comment-dialog-card"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setCommentDialog(null);
              } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                onUpdateComment(commentDialog.draft.trim(), commentDialog.nodeId, true);
                setCommentDialog(null);
              }
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <strong style={{ fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <MessageSquare size={14} style={{ color: "#8b6df7" }} />
                Comentar lance{" "}
                <span className="mono" style={{ color: "var(--accent)" }}>
                  {commentDialog.moveLabel}
                </span>
              </strong>
              <button
                className="btn btn-icon btn-ghost"
                style={{ width: 24, height: 24, padding: 2 }}
                onClick={() => setCommentDialog(null)}
                title="Cancelar (Esc)"
              >
                <X size={14} />
              </button>
            </div>

            <textarea
              ref={dialogTextareaRef}
              rows={4}
              value={commentDialog.draft}
              onChange={(e) =>
                setCommentDialog((prev) => (prev ? { ...prev, draft: e.target.value } : null))
              }
              placeholder="Escreva o comentário deste lance... (Ctrl+Enter para manter, Esc para cancelar)"
              style={{ width: "100%", resize: "vertical", fontSize: 12.5, lineHeight: 1.5 }}
            />

            {/* Quick symbols right inside the comment dialog */}
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontSize: 10.5, color: "var(--text-muted)", marginRight: 2 }}>Símbolos:</span>
              {["$1", "$3", "$5", "$6", "$2", "$4", "$18", "$10", "$13"].map((code) => {
                const def = NAG_BY_CODE[code];
                const active = commentDialog.nags.includes(code);
                return (
                  <button
                    key={code}
                    className={`btn btn-sm ${active ? "btn-active" : ""}`}
                    style={{ minWidth: 27, padding: "2px 6px", fontWeight: 800, color: !active ? def?.color : undefined }}
                    onClick={() => {
                      onToggleNag(code, commentDialog.nodeId);
                      setCommentDialog((prev) =>
                        prev
                          ? {
                              ...prev,
                              nags: prev.nags.includes(code)
                                ? prev.nags.filter((c) => c !== code)
                                : [...prev.nags, code],
                            }
                          : null
                      );
                    }}
                    title={def?.label}
                  >
                    {def?.symbol}
                  </button>
                );
              })}
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, paddingTop: 2 }}>
              <button
                className="btn btn-sm btn-ghost"
                onClick={() =>
                  setCommentDialog((prev) => (prev ? { ...prev, draft: "" } : null))
                }
                disabled={!commentDialog.draft}
              >
                <Eraser size={12} /> Limpar
              </button>

              <div style={{ display: "flex", gap: 6 }}>
                <button
                  className="btn btn-sm"
                  onClick={() => setCommentDialog(null)}
                >
                  Cancelar
                </button>
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    onUpdateComment(commentDialog.draft.trim(), commentDialog.nodeId, true);
                    setCommentDialog(null);
                  }}
                >
                  <Check size={13} /> Manter
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
