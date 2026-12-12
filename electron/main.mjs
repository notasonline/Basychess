import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, Menu, shell, dialog, ipcMain } from "electron";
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

function buildNativeMenu(lang = "pt") {
  const en = lang === "en";
  const tr = (ptStr, enStr) => (en ? enStr : ptStr);
  const template = [
    {
      label: tr("Arquivo", "File"),
      submenu: [
        {
          label: tr("Nova Aba (Tabuleiro Livre)", "New Tab (Free Board)"),
          accelerator: "CmdOrCtrl+T",
          click: () => sendAction("new-free-tab"),
        },
        {
          label: tr("Salvar Partida Atual", "Save Current Game"),
          accelerator: "CmdOrCtrl+S",
          click: () => sendAction("save-game"),
        },
        { type: "separator" },
        {
          label: tr("Importar / Exportar (PGN, ZIP, FEN, JSON)...", "Import / Export (PGN, ZIP, FEN, JSON)..."),
          accelerator: "CmdOrCtrl+I",
          click: () => sendAction("open-import"),
        },
        {
          label: tr("Importar do Chess.com / Lichess...", "Import from Chess.com / Lichess..."),
          click: () => sendAction("open-online"),
        },
        { type: "separator" },
        { role: "quit", label: tr("Sair do BasyChess", "Exit BasyChess") },
      ],
    },
    {
      label: tr("Base de Dados", "Database"),
      submenu: [
        {
          label: tr("Baixar Bases Públicas (TWIC, Lendas, Lichess Elite)...", "Download Public Databases (TWIC, Legends, Lichess Elite)..."),
          click: () => sendAction("open-public-catalog"),
        },
        {
          label: tr("Gerenciar / Excluir Bases de Dados...", "Manage / Delete Databases..."),
          accelerator: "CmdOrCtrl+D",
          click: () => sendAction("open-db-manager"),
        },
        {
          label: tr("Importar Partidas...", "Import Games..."),
          click: () => sendAction("open-import"),
        },
      ],
    },
    {
      label: tr("Tabuleiro", "Board"),
      submenu: [
        {
          label: tr("Tabuleiro Livre (Nova Aba)", "Free Board (New Tab)"),
          click: () => sendAction("new-free-tab"),
        },
        {
          label: tr("Montar Posição (Editor de Tabuleiro)", "Setup Position (Board Editor)"),
          accelerator: "CmdOrCtrl+E",
          click: () => sendAction("setup-position"),
        },
      ],
    },
    {
      label: "Engine",
      submenu: [
        {
          label: tr("Gerenciar / Baixar Engines UCI...", "Manage / Download UCI Engines..."),
          click: () => sendAction("open-engines"),
        },
      ],
    },
    {
      label: tr("Visualizar", "View"),
      submenu: [
        {
          label: tr("Modo Foco (Minimizar Distrações)", "Focus Mode (Minimize Distractions)"),
          accelerator: "F11",
          click: () => sendAction("toggle-zen"),
        },
        {
          label: tr("Expandir Tabuleiro (Recolher Painel Lateral)", "Expand Board (Hide Side Panel)"),
          accelerator: "CmdOrCtrl+B",
          click: () => sendAction("toggle-right-panel"),
        },
        { type: "separator" },
        {
          label: tr("Alternar Modo Claro / Escuro", "Toggle Light / Dark Mode"),
          click: () => sendAction("toggle-theme"),
        },
        {
          label: tr("Aparência, Tabuleiros e Peças...", "Appearance, Boards and Pieces..."),
          click: () => sendAction("open-design"),
        },
        { type: "separator" },
        { role: "zoomIn", label: tr("Aumentar Zoom", "Zoom In") },
        { role: "zoomOut", label: tr("Diminuir Zoom", "Zoom Out") },
        { role: "resetZoom", label: tr("Zoom Padrão", "Reset Zoom") },
        { type: "separator" },
        { role: "reload", label: tr("Recarregar Interface", "Reload Interface") },
      ],
    },
    {
      label: tr("Ajuda", "Help"),
      submenu: [
        {
          label: tr("Sobre o BasyChess", "About BasyChess"),
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: "info",
              title: tr("Sobre o BasyChess", "About BasyChess"),
              message: tr("BasyChess — Base de Dados e Análise", "BasyChess — Chess Database and Analysis"),
              detail: tr(
                "Software desktop híbrido (Motor Nativo C++20 .bc4 + Interface React/Electron) com árvore dinâmica profunda, engines UCI nativas e relatório completo de partidas.",
                "Hybrid desktop software (Native C++20 .bc4 Core + React/Electron UI) with deep opening tree, native UCI engines, player dossier, studies, and full game reports."
              ),
            });
          },
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

ipcMain.on("basychess:set-language", (_event, lang) => {
  buildNativeMenu(lang === "en" ? "en" : "pt");
});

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
