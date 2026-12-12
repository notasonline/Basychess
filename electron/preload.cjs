const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("basychessDesktop", {
  isElectron: true,
  setLanguage: (lang) => ipcRenderer.send("basychess:set-language", lang),
  onMenuAction: (callback) => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on("basychess:menu-action", listener);
    return () => ipcRenderer.removeListener("basychess:menu-action", listener);
  },
});
