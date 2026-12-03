const { contextBridge, ipcRenderer } = require('electron');

// Expondo APIs seguras para o renderer process
contextBridge.exposeInMainWorld('electronAPI', {
  // Info da plataforma
  platform: () => ipcRenderer.invoke('electron:platform'),
  version: () => ipcRenderer.invoke('electron:version'),
  isPackaged: () => ipcRenderer.invoke('electron:is-packaged'),

  // Controle de janela
  setKiosk: (enabled) => ipcRenderer.send('electron:kiosk', enabled),
  setFullscreen: (enabled) => ipcRenderer.send('electron:fullscreen', enabled),
  quit: () => ipcRenderer.send('electron:quit'),
  restart: () => ipcRenderer.send('electron:restart'),

  // Display info (para configuração de resolução customizada)
  getDisplays: () => ipcRenderer.invoke('electron:displays'),
  getPrimaryDisplay: () => ipcRenderer.invoke('electron:primary-display'),

  // Auto-start
  setAutoStart: (enabled) => ipcRenderer.invoke('electron:set-auto-start', enabled),

  // Event listeners
  onKioskChange: (callback) => {
    // Se necessário, implementar via ipcRenderer.on
  }
});

// Detecta se está rodando no Electron
contextBridge.exposeInMainWorld('isElectron', true);

// Polyfill para navigator.mediaSession (controle de mídia via teclas de hardware)
if (!navigator.mediaSession) {
  Object.defineProperty(navigator, 'mediaSession', {
    value: {
      setActionHandler: () => {},
      metadata: null,
      playbackState: 'none'
    },
    writable: true
  });
}

console.log('[MediaCast] Preload carregado - Electron API disponível');