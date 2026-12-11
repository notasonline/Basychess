import {
  DEFAULT_KEYBOARD_SHORTCUTS,
  KeyboardShortcuts,
  ShortcutAction,
} from "@basychess/shared";

export interface ShortcutMeta {
  action: ShortcutAction;
  label: string;
  description: string;
  group: "Navegação e Tabuleiro" | "Anotação e Edição" | "Engine e Treino";
}

export const SHORTCUT_META_LIST: ShortcutMeta[] = [
  {
    action: "prevMove",
    label: "Voltar lance",
    description: "Retrocede um meio-lance na partida ou variante atual.",
    group: "Navegação e Tabuleiro",
  },
  {
    action: "nextMove",
    label: "Avançar lance",
    description: "Avança um meio-lance (ou abre o seletor quando houver variantes).",
    group: "Navegação e Tabuleiro",
  },
  {
    action: "firstMove",
    label: "Ir para o início",
    description: "Salta imediatamente para a posição inicial da partida.",
    group: "Navegação e Tabuleiro",
  },
  {
    action: "lastMove",
    label: "Ir para o final",
    description: "Salta até o último lance da linha atual.",
    group: "Navegação e Tabuleiro",
  },
  {
    action: "flipBoard",
    label: "Inverter tabuleiro",
    description: "Gira o tabuleiro entre perspectiva das Brancas e Pretas.",
    group: "Navegação e Tabuleiro",
  },
  {
    action: "toggleZenMode",
    label: "Modo Foco (50/50)",
    description: "Alterna o modo tela limpa 50% tabuleiro / 50% análise ou treino.",
    group: "Navegação e Tabuleiro",
  },
  {
    action: "commentMove",
    label: "Comentar lance atual",
    description: "Abre a caixa rápida de comentário para o lance selecionado.",
    group: "Anotação e Edição",
  },
  {
    action: "undo",
    label: "Desfazer edição",
    description: "Desfaz a última alteração feita na notação ou comentários.",
    group: "Anotação e Edição",
  },
  {
    action: "redo",
    label: "Refazer edição",
    description: "Refaz uma alteração desfeita recentemente.",
    group: "Anotação e Edição",
  },
  {
    action: "saveGame",
    label: "Salvar partida",
    description: "Salva a partida atual e suas anotações na base selecionada.",
    group: "Anotação e Edição",
  },
  {
    action: "toggleEngine",
    label: "Ligar / pausar engine",
    description: "Ativa ou pausa a análise ao vivo da engine na posição atual.",
    group: "Engine e Treino",
  },
  {
    action: "openTrainer",
    label: "Abrir Treinador de Aberturas",
    description: "Abre o painel de repertórios e repetição espaçada (SRS).",
    group: "Engine e Treino",
  },
  {
    action: "togglePlayVsEngine",
    label: "Jogar contra Engine",
    description: "Inicia ou encerra uma partida contra a engine a partir da posição atual.",
    group: "Engine e Treino",
  },
  {
    action: "newFreeTab",
    label: "Nova aba (Tabuleiro Livre)",
    description: "Abre uma nova aba limpa de tabuleiro livre.",
    group: "Engine e Treino",
  },
  {
    action: "setupPosition",
    label: "Montar posição",
    description: "Ativa ou encerra o editor visual de montagem de posição FEN.",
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
