const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("basychessDesktop", {
  isElectron: true,
  setLanguage: (lang) => ipcRenderer.send("basychess:set-language", lang),
  onMenuAction: (callback) => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on("basychess:menu-action", listener);
    return () => ipcRenderer.removeListener("basychess:menu-action", listener);
  },
  getAppInfo: () => ipcRenderer.invoke("basychess:get-app-info"),
  checkForUpdates: () => ipcRenderer.invoke("basychess:check-updates"),
  downloadAndInstallUpdate: (payload) => ipcRenderer.invoke("basychess:download-install-update", payload),
  cancelUpdateDownload: () => ipcRenderer.invoke("basychess:cancel-update"),
  openExternal: (url) => ipcRenderer.invoke("basychess:open-external", url),
  onUpdateProgress: (callback) => {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on("basychess:update-progress", listener);
    return () => ipcRenderer.removeListener("basychess:update-progress", listener);
  },
});
