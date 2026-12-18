import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, Menu, shell, dialog, ipcMain } from "electron";
import { startBasychessServer } from "../server/dist/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const GITHUB_REPO = "notasonline/Basychess";
const GITHUB_URL = `https://github.com/${GITHUB_REPO}`;
const UPDATE_TEMP_DIR = path.join(os.tmpdir(), "BasyChess-Update");

function resolveUnpacked(p) {
  const unpacked = p.replace("app.asar", "app.asar.unpacked");
  return fs.existsSync(unpacked) ? unpacked : p;
}

let mainWindow = null;
let runningServer = null;
let activeUpdateAbort = null;

function resolveDataDir() {
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return path.join(process.env.PORTABLE_EXECUTABLE_DIR, "BasyChessData");
  }
  if (app.isPackaged) {
    return path.join(app.getPath("userData"), "data");
  }
  return path.join(PROJECT_ROOT, "data");
}

function getAppVersion() {
  try {
    const pkgPath = path.join(PROJECT_ROOT, "package.json");
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      if (pkg?.version) return String(pkg.version);
    }
  } catch {}
  return app.getVersion() || "1.0.0";
}

function detectInstallMode() {
  if (!app.isPackaged) return "dev";
  if (process.platform === "win32") {
    return process.env.PORTABLE_EXECUTABLE_FILE ? "win-portable" : "win-setup";
  }
  if (process.platform === "linux") {
    return process.env.APPIMAGE ? "linux-appimage" : "linux-deb";
  }
  return "dev";
}

/** Clean up any leftover installer/binary downloaded by a previous update so disk space NEVER accumulates */
function cleanupUpdateTempDir() {
  try {
    if (fs.existsSync(UPDATE_TEMP_DIR)) {
      fs.rmSync(UPDATE_TEMP_DIR, { recursive: true, force: true });
    }
  } catch {}
}

function parseSemver(v) {
  const clean = String(v || "").trim().replace(/^v/i, "").split("-")[0];
  const parts = clean.split(".").map((n) => parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function isNewerVersion(latest, current) {
  const a = parseSemver(latest);
  const b = parseSemver(current);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

function pickReleaseAsset(assets, installMode) {
  const list = Array.isArray(assets) ? assets : [];
  if (installMode === "win-portable") {
    return list.find((a) => /portable\.exe$/i.test(a.name)) || list.find((a) => /\.exe$/i.test(a.name)) || null;
  }
  if (installMode === "win-setup" || installMode === "dev") {
    return list.find((a) => /setup.*\.exe$/i.test(a.name)) || list.find((a) => /\.exe$/i.test(a.name)) || null;
  }
  if (installMode === "linux-appimage") {
    return list.find((a) => /\.appimage$/i.test(a.name)) || null;
  }
  if (installMode === "linux-deb") {
    return list.find((a) => /\.deb$/i.test(a.name)) || null;
  }
  return list[0] || null;
}

async function checkForUpdatesFromGitHub() {
  const currentVersion = getAppVersion();
  const installMode = detectInstallMode();

  const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
    headers: {
      "User-Agent": `BasyChess/${currentVersion}`,
      Accept: "application/vnd.github+json",
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(`GitHub Releases respondeu HTTP ${res.status}`);
  }

  const release = await res.json();
  const latestVersion = String(release.tag_name || "").replace(/^v/i, "") || currentVersion;
  const hasUpdate = isNewerVersion(latestVersion, currentVersion);
  const asset = pickReleaseAsset(release.assets, installMode);

  return {
    currentVersion,
    latestVersion,
    hasUpdate,
    releaseName: String(release.name || `BasyChess v${latestVersion}`),
    releaseNotes: String(release.body || "").trim(),
    publishedAt: String(release.published_at || ""),
    releaseUrl: String(release.html_url || `${GITHUB_URL}/releases/latest`),
    installMode,
    assetName: asset?.name || null,
    assetSizeBytes: Number(asset?.size || 0),
    assetDownloadUrl: asset?.browser_download_url || null,
    checkedAt: new Date().toISOString(),
  };
}

function sendUpdateProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("basychess:update-progress", payload);
  }
}

async function downloadAndInstallUpdate({ downloadUrl, assetName, releaseUrl }) {
  const installMode = detectInstallMode();
  if (!downloadUrl || !assetName) {
    if (releaseUrl) await shell.openExternal(releaseUrl);
    return { ok: true, mode: "external" };
  }

  if (installMode === "dev") {
    await shell.openExternal(releaseUrl || downloadUrl);
    return { ok: true, mode: "external" };
  }

  // Always wipe any stale temp file first so space never accumulates
  cleanupUpdateTempDir();
  fs.mkdirSync(UPDATE_TEMP_DIR, { recursive: true });

  const safeName = path.basename(assetName).replace(/[^a-zA-Z0-9._-]/g, "_");
  const destPath =
    installMode === "linux-deb"
      ? path.join(app.getPath("downloads"), safeName)
      : path.join(UPDATE_TEMP_DIR, safeName);

  const abort = new AbortController();
  activeUpdateAbort = abort;

  try {
    sendUpdateProgress({
      stage: "downloading",
      percent: 1,
      downloadedBytes: 0,
      totalBytes: 0,
      message: `Conectando ao GitHub Releases (${safeName})...`,
    });

    const res = await fetch(downloadUrl, {
      headers: { "User-Agent": `BasyChess/${getAppVersion()}` },
      redirect: "follow",
      signal: abort.signal,
    });
    if (!res.ok || !res.body) {
      throw new Error(`Falha ao baixar atualização (HTTP ${res.status}).`);
    }

    const totalBytes = Number(res.headers.get("content-length") || 0);
    const reader = res.body.getReader();
    const outStream = fs.createWriteStream(destPath);
    let downloadedBytes = 0;
    let lastEmit = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          outStream.write(Buffer.from(value));
          downloadedBytes += value.byteLength;
          const now = Date.now();
          if (now - lastEmit >= 120 || downloadedBytes === totalBytes) {
            lastEmit = now;
            const percent =
              totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 50;
            sendUpdateProgress({
              stage: "downloading",
              percent,
              downloadedBytes,
              totalBytes,
              message: `Baixando ${safeName}...`,
            });
          }
        }
      }
    } finally {
      outStream.end();
      await new Promise((r) => outStream.on("finish", r));
    }

    if (abort.signal.aborted) {
      cleanupUpdateTempDir();
      return { ok: false, canceled: true };
    }

    const st = fs.statSync(destPath);
    if (st.size < 1_000_000) {
      throw new Error("Download incompleto ou corrompido. Tente novamente.");
    }

    sendUpdateProgress({
      stage: "installing",
      percent: 100,
      downloadedBytes: st.size,
      totalBytes: st.size,
      message: "Aplicando atualização...",
    });

    if (installMode === "win-setup") {
      if (runningServer) {
        await runningServer.close().catch(() => {});
        runningServer = null;
      }
      const child = spawn(destPath, [], {
        detached: true,
        stdio: "ignore",
        windowsHide: false,
      });
      child.unref();
      setTimeout(() => app.quit(), 350);
      return { ok: true, mode: "win-setup" };
    }

    if (installMode === "win-portable") {
      const currentExe = process.env.PORTABLE_EXECUTABLE_FILE;
      const targetDir = path.dirname(currentExe);
      const nextExe = path.join(targetDir, safeName);
      const swapBat = path.join(UPDATE_TEMP_DIR, "swap-portable.cmd");

      const batLines = [
        "@echo off",
        "ping -n 3 127.0.0.1 >nul",
        `move /Y "${destPath}" "${nextExe}" >nul`,
        nextExe.toLowerCase() !== currentExe.toLowerCase()
          ? `if exist "${currentExe}" del /F /Q "${currentExe}" >nul`
          : "rem same filename replaced in-place",
        `start "" "${nextExe}"`,
      ].join("\r\n");

      fs.writeFileSync(swapBat, batLines, "utf8");
      if (runningServer) {
        await runningServer.close().catch(() => {});
        runningServer = null;
      }
      const child = spawn("cmd.exe", ["/c", swapBat], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
      child.unref();
      setTimeout(() => app.quit(), 350);
      return { ok: true, mode: "win-portable" };
    }

    if (installMode === "linux-appimage") {
      fs.chmodSync(destPath, 0o755);
      const currentAppImage = process.env.APPIMAGE;
      const swapSh = path.join(UPDATE_TEMP_DIR, "swap-appimage.sh");
      const shScript = [
        "#!/bin/sh",
        "sleep 2",
        `mv -f "${destPath}" "${currentAppImage}"`,
        `chmod +x "${currentAppImage}"`,
        `"${currentAppImage}" >/dev/null 2>&1 &`,
      ].join("\n");
      fs.writeFileSync(swapSh, shScript, { mode: 0o755 });
      if (runningServer) {
        await runningServer.close().catch(() => {});
        runningServer = null;
      }
      const child = spawn("sh", [swapSh], {
        detached: true,
        stdio: "ignore",
      });
      child.unref();
      setTimeout(() => app.quit(), 350);
      return { ok: true, mode: "linux-appimage" };
    }

    if (installMode === "linux-deb") {
      shell.showItemInFolder(destPath);
      await shell.openPath(destPath).catch(() => {});
      sendUpdateProgress({
        stage: "ready",
        percent: 100,
        downloadedBytes: st.size,
        totalBytes: st.size,
        message: `Pacote salvo em Downloads (${safeName}). Instale via Gerenciador ou: sudo apt install "${destPath}"`,
      });
      return { ok: true, mode: "linux-deb", path: destPath };
    }

    return { ok: true, mode: installMode };
  } catch (err) {
    if (abort.signal.aborted) {
      cleanupUpdateTempDir();
      sendUpdateProgress({
        stage: "canceled",
        percent: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        message: "Download cancelado.",
      });
      return { ok: false, canceled: true };
    }
    cleanupUpdateTempDir();
    sendUpdateProgress({
      stage: "error",
      percent: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      message: err?.message || "Erro ao baixar atualização.",
    });
    throw err;
  } finally {
    if (activeUpdateAbort === abort) activeUpdateAbort = null;
  }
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
          label: tr("Verificar Atualizações...", "Check for Updates..."),
          click: () => sendAction("open-updates"),
        },
        {
          label: tr("Ajuda e Sobre o BasyChess...", "Help and About BasyChess..."),
          click: () => sendAction("open-help"),
        },
        { type: "separator" },
        {
          label: tr("Página Oficial no GitHub", "Official GitHub Page"),
          click: () => shell.openExternal(GITHUB_URL),
        },
        {
          label: tr("Relatar Bug / Sugerir Melhoria", "Report Bug / Feature Request"),
          click: () => shell.openExternal(`${GITHUB_URL}/issues`),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

ipcMain.on("basychess:set-language", (_event, lang) => {
  buildNativeMenu(lang === "en" ? "en" : "pt");
});

ipcMain.handle("basychess:get-app-info", () => ({
  version: getAppVersion(),
  installMode: detectInstallMode(),
  platform: process.platform,
  githubUrl: GITHUB_URL,
  releasesUrl: `${GITHUB_URL}/releases`,
}));

ipcMain.handle("basychess:check-updates", async () => {
  return checkForUpdatesFromGitHub();
});

ipcMain.handle("basychess:download-install-update", async (_event, payload) => {
  return downloadAndInstallUpdate(payload || {});
});

ipcMain.handle("basychess:cancel-update", () => {
  if (activeUpdateAbort) {
    activeUpdateAbort.abort();
    activeUpdateAbort = null;
    return { ok: true };
  }
  return { ok: false };
});

ipcMain.handle("basychess:open-external", async (_event, url) => {
  if (typeof url === "string" && /^https?:\/\//i.test(url)) {
    await shell.openExternal(url);
    return { ok: true };
  }
  return { ok: false };
});

async function createMainWindow() {
  // Automatically remove any leftover temporary installer from a previous update!
  cleanupUpdateTempDir();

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
