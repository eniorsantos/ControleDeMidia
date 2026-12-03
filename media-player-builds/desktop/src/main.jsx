import React from "react";
import ReactDOM from "react-dom/client";
import App from "./media-player-app.jsx";

// Injeção de Electron API no window para uso pelo App
if (typeof window !== 'undefined' && window.electronAPI) {
  // Polyfill para navigator.mediaSession se necessário
  if (!navigator.mediaSession) {
    Object.defineProperty(navigator, 'mediaSession', {
      value: {
        setActionHandler: () => {},
        metadata: null,
        playbackState: 'none'
      },
      writable: true,
      configurable: true
    });
  }

  // Expor info de plataforma globalmente
  window.__MEDIACAST_ELECTRON__ = {
    platform: 'electron',
    isPackaged: false,
    version: '3.4.0'
  };

  // Inicializa electronAPI assincronamente
  window.electronAPI.isPackaged().then(packaged => {
    window.__MEDIACAST_ELECTRON__.isPackaged = packaged;
  });

  window.electronAPI.version().then(v => {
    window.__MEDIACAST_ELECTRON__.version = v;
  });

  console.log('[MediaCast] Electron environment detected');
} else {
  window.__MEDIACAST_ELECTRON__ = {
    platform: 'web',
    isPackaged: false,
    version: '3.4.0'
  };
  console.log('[MediaCast] Web environment (browser)');
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);