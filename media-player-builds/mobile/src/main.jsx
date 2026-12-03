import React from "react";
import ReactDOM from "react-dom/client";
import App from "./media-player-app.jsx";

// Capacitor integration
if (typeof window !== 'undefined' && window.Capacitor) {
  // Polyfills para APIs nativas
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

  window.__MEDIACAST_CAPACITOR__ = {
    platform: window.Capacitor.getPlatform(),
    isNative: window.Capacitor.isNativePlatform(),
    version: '3.4.0'
  };

  console.log('[MediaCast] Capacitor environment detected:', window.Capacitor.getPlatform());
} else {
  window.__MEDIACAST_CAPACITOR__ = {
    platform: 'web',
    isNative: false,
    version: '3.4.0-web'
  };
  console.log('[MediaCast] Web environment (browser)');
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);