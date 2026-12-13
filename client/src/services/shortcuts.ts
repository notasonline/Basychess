import {
  DEFAULT_KEYBOARD_SHORTCUTS,
  KeyboardShortcuts,
  ShortcutAction,
} from "@basychess/shared";

export interface ShortcutMeta {
  action: ShortcutAction;
  label: string;
  labelEn: string;
  description: string;
  descriptionEn: string;
  group: "Navegação e Tabuleiro" | "Anotação e Edição" | "Engine e Treino";
}

export const SHORTCUT_META_LIST: ShortcutMeta[] = [
  {
    action: "prevMove",
    label: "Voltar lance",
    labelEn: "Previous move",
    description: "Retrocede um meio-lance na partida ou variante atual.",
    descriptionEn: "Step back one half-move in the current game or variation.",
    group: "Navegação e Tabuleiro",
  },
  {
    action: "nextMove",
    label: "Avançar lance",
    labelEn: "Next move",
    description: "Avança um meio-lance (ou abre o seletor quando houver variantes).",
    descriptionEn: "Step forward one half-move (or open the variation picker).",
    group: "Navegação e Tabuleiro",
  },
  {
    action: "firstMove",
    label: "Ir para o início",
    labelEn: "Go to start",
    description: "Salta imediatamente para a posição inicial da partida.",
    descriptionEn: "Jump immediately to the starting position of the game.",
    group: "Navegação e Tabuleiro",
  },
  {
    action: "lastMove",
    label: "Ir para o final",
    labelEn: "Go to end",
    description: "Salta até o último lance da linha atual.",
    descriptionEn: "Jump to the last move of the current line.",
    group: "Navegação e Tabuleiro",
  },
  {
    action: "flipBoard",
    label: "Inverter tabuleiro",
    labelEn: "Flip board",
    description: "Gira o tabuleiro entre perspectiva das Brancas e Pretas.",
    descriptionEn: "Flip the board between White and Black perspective.",
    group: "Navegação e Tabuleiro",
  },
  {
    action: "toggleZenMode",
    label: "Modo Foco (50/50)",
    labelEn: "Focus Mode (50/50)",
    description: "Alterna o modo tela limpa 50% tabuleiro / 50% análise ou treino.",
    descriptionEn: "Toggle clean 50% board / 50% analysis or training split.",
    group: "Navegação e Tabuleiro",
  },
  {
    action: "commentMove",
    label: "Comentar lance atual",
    labelEn: "Comment current move",
    description: "Abre a caixa rápida de comentário para o lance selecionado.",
    descriptionEn: "Open the quick comment dialog for the selected move.",
    group: "Anotação e Edição",
  },
  {
    action: "undo",
    label: "Desfazer edição",
    labelEn: "Undo edit",
    description: "Desfaz a última alteração feita na notação ou comentários.",
    descriptionEn: "Undo the last change in notation or comments.",
    group: "Anotação e Edição",
  },
  {
    action: "redo",
    label: "Refazer edição",
    labelEn: "Redo edit",
    description: "Refaz uma alteração desfeita recentemente.",
    descriptionEn: "Redo a recently undone edit.",
    group: "Anotação e Edição",
  },
  {
    action: "saveGame",
    label: "Salvar partida",
    labelEn: "Save game",
    description: "Salva a partida atual e suas anotações na base selecionada.",
    descriptionEn: "Save the current game and annotations to the active database.",
    group: "Anotação e Edição",
  },
  {
    action: "toggleEngine",
    label: "Ligar / pausar engine",
    labelEn: "Start / pause engine",
    description: "Ativa ou pausa a análise ao vivo da engine na posição atual.",
    descriptionEn: "Start or pause live engine analysis on the current position.",
    group: "Engine e Treino",
  },
  {
    action: "openTrainer",
    label: "Abrir Treinador de Aberturas",
    labelEn: "Open Opening Trainer",
    description: "Abre o painel de repertórios e repetição espaçada (SRS).",
    descriptionEn: "Open the repertoire and spaced-repetition (SRS) panel.",
    group: "Engine e Treino",
  },
  {
    action: "togglePlayVsEngine",
    label: "Jogar contra Engine",
    labelEn: "Play vs Engine",
    description: "Inicia ou encerra uma partida contra a engine a partir da posição atual.",
    descriptionEn: "Start or stop a game against the engine from the current position.",
    group: "Engine e Treino",
  },
  {
    action: "newFreeTab",
    label: "Nova aba (Tabuleiro Livre)",
    labelEn: "New tab (Free Board)",
    description: "Abre uma nova aba limpa de tabuleiro livre.",
    descriptionEn: "Open a clean new Free Board tab.",
    group: "Engine e Treino",
  },
  {
    action: "setupPosition",
    label: "Montar posição",
    labelEn: "Position setup",
    description: "Ativa ou encerra o editor visual de montagem de posição FEN.",
    descriptionEn: "Toggle the visual FEN position setup editor.",
    group: "Engine e Treino",
  },
];

export function resolveShortcuts(saved?: Partial<KeyboardShortcuts>): KeyboardShortcuts {
  return {
    ...DEFAULT_KEYBOARD_SHORTCUTS,
    ...(saved || {}),
  };
}

/** Normalize a KeyboardEvent into a canonical shortcut string like "c", "Ctrl+s", "ArrowRight", "Space" */
export function eventToShortcut(e: KeyboardEvent): string | null {
  const rawKey = e.key;
  // Ignore standalone modifier presses
  if (
    rawKey === "Control" ||
    rawKey === "Shift" ||
    rawKey === "Alt" ||
    rawKey === "Meta"
  ) {
    return null;
  }

  let keyPart = rawKey;
  if (e.code === "Space" || rawKey === " ") {
    keyPart = "Space";
  } else if (keyPart.length === 1) {
    keyPart = keyPart.toLowerCase();
  }

  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  // Keep Shift when combined with Ctrl/Alt or non-character keys, or uppercase letter if explicitly shifted
  if (e.shiftKey) {
    if (mods.length > 0 || keyPart.length > 1 || (keyPart >= "a" && keyPart <= "z")) {
      mods.push("Shift");
    }
  }

  return mods.length > 0 ? `${mods.join("+")}+${keyPart}` : keyPart;
}

export function matchesShortcut(e: KeyboardEvent, binding: string | undefined): boolean {
  if (!binding) return false;
  const pressed = eventToShortcut(e);
  if (!pressed) return false;
  return pressed.toLowerCase() === binding.trim().toLowerCase();
}

export function formatShortcutLabel(binding: string | undefined): string {
  if (!binding) return "Desativado";
  const parts = binding.split("+");
  return parts
    .map((p) => {
      switch (p) {
        case "ArrowLeft":
          return "←";
        case "ArrowRight":
          return "→";
        case "ArrowUp":
          return "↑";
        case "ArrowDown":
          return "↓";
        case "Space":
          return "Espaço";
        case "Home":
          return "Home";
        case "End":
          return "End";
        case "Escape":
          return "Esc";
        case "Backspace":
          return "Backspace";
        case "Delete":
          return "Del";
        default:
          return p.length === 1 ? p.toUpperCase() : p;
      }
    })
    .join(" + ");
}
