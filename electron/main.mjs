import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, Menu, shell, dialog } from "electron";
import { startBasychessServer } from "../server/dist/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

function resolveUnpacked(p) {
  const unpacked = p.replace("app.asar", "app.asar.unpacked");
  return fs.existsSync(unpacked) ? unpacked : p;
}

let mainWindow = null;
let runningServer = null;

function resolveDataDir() {
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return path.join(process.env.PORTABLE_EXECUTABLE_DIR, "BasyChessData");
  }
  if (app.isPackaged) {
    return path.join(app.getPath("userData"), "data");
  }
  return path.join(PROJECT_ROOT, "data");
}

function sendAction(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("basychess:menu-action", action);
  }
}

function buildNativeMenu() {
  const template = [
    {
      label: "Arquivo",
      submenu: [
        {
          label: "Nova Aba (Tabuleiro Livre)",
          accelerator: "CmdOrCtrl+T",
          click: () => sendAction("new-free-tab"),
        },
        {
          label: "Salvar Partida Atual",
          accelerator: "CmdOrCtrl+S",
          click: () => sendAction("save-game"),
        },
        { type: "separator" },
        {
          label: "Importar / Exportar (PGN, ZIP, FEN, JSON)...",
          accelerator: "CmdOrCtrl+I",
          click: () => sendAction("open-import"),
        },
        {
          label: "Importar do Chess.com / Lichess...",
          click: () => sendAction("open-online"),
        },
        { type: "separator" },
        { role: "quit", label: "Sair do BasyChess" },
      ],
    },
    {
      label: "Base de Dados",
      submenu: [
        {
          label: "Baixar Bases Públicas (TWIC, Lendas, Lichess Elite)...",
          click: () => sendAction("open-public-catalog"),
        },
        {
          label: "Gerenciar / Excluir Bases de Dados...",
          accelerator: "CmdOrCtrl+D",
          click: () => sendAction("open-db-manager"),
        },
        {
          label: "Importar Partidas...",
          click: () => sendAction("open-import"),
        },
      ],
    },
    {
      label: "Tabuleiro",
      submenu: [
        {
          label: "Tabuleiro Livre (Nova Aba)",
          click: () => sendAction("new-free-tab"),
        },
        {
          label: "Montar Posição (Editor de Tabuleiro)",
          accelerator: "CmdOrCtrl+E",
          click: () => sendAction("setup-position"),
        },
      ],
    },
    {
      label: "Engine",
      submenu: [
        {
          label: "Gerenciar / Baixar Engines UCI...",
          click: () => sendAction("open-engines"),
        },
      ],
    },
    {
      label: "Visualizar",
      submenu: [
        {
          label: "Modo Foco / Zen (Minimizar Distrações)",
          accelerator: "F11",
          click: () => sendAction("toggle-zen"),
        },
        {
          label: "Expandir Tabuleiro (Recolher Painel Lateral)",
          accelerator: "CmdOrCtrl+B",
          click: () => sendAction("toggle-right-panel"),
        },
        { type: "separator" },
        {
          label: "Alternar Modo Claro / Escuro",
          click: () => sendAction("toggle-theme"),
        },
        {
          label: "Aparência, Tabuleiros e Peças...",
          click: () => sendAction("open-design"),
        },
        { type: "separator" },
        { role: "zoomIn", label: "Aumentar Zoom" },
        { role: "zoomOut", label: "Diminuir Zoom" },
        { role: "resetZoom", label: "Zoom Padrão" },
        { type: "separator" },
        { role: "reload", label: "Recarregar Interface" },
      ],
    },
    {
      label: "Ajuda",
      submenu: [
        {
          label: "Sobre o BasyChess",
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: "info",
              title: "Sobre o BasyChess",
              message: "BasyChess — Base de Dados e Análise",
              detail:
                "Software desktop híbrido (Motor Nativo C++20 .bc4 + Interface React/Electron) com árvore dinâmica profunda, engines UCI nativas e relatório completo de partidas.",
            });
          },
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createMainWindow() {
  const dataDir = resolveDataDir();
  const clientDist = resolveUnpacked(path.join(PROJECT_ROOT, "client", "dist"));
  const iconPath = resolveUnpacked(path.join(__dirname, "assets", "icon.png"));

  runningServer = await startBasychessServer({
    port: 0, // Auto-select free local port (never conflicts!)
    dataDir,
    clientDist,
  });

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: "BasyChess — Base de Dados e Análise",
    icon: iconPath,
    backgroundColor: "#0d1117",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.maximize();
  mainWindow.show();

  buildNativeMenu();

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(`http://127.0.0.1:${runningServer.port}`);
  mainWindow.focus();
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      await createMainWindow();
    } catch (err) {
      dialog.showErrorBox("Erro ao iniciar o BasyChess", String(err?.stack || err));
      app.quit();
    }
  });

  app.on("window-all-closed", async () => {
    if (runningServer) {
      await runningServer.close().catch(() => {});
      runningServer = null;
    }
    app.quit();
  });
}
