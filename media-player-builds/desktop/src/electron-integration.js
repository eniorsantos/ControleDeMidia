/**
 * Integração Electron para MediaCast Player
 * Este módulo conecta as funcionalidades do player com as APIs nativas do Electron
 */

// Detecta se está rodando no Electron
export const isElectron = () => typeof window !== 'undefined' && !!(window.electronAPI || window.__MEDIACAST_ELECTRON__);

// Obtém a API do Electron
export const getElectronAPI = () => window.electronAPI;

// Controle de Kiosk Mode
export const setKioskMode = async (enabled) => {
  if (!isElectron()) return false;
  try {
    await window.electronAPI.setKiosk(enabled);
    return true;
  } catch (e) {
    console.error('Erro ao definir kiosk:', e);
    return false;
  }
};

// Controle de Fullscreen
export const setFullscreen = async (enabled) => {
  if (!isElectron()) return false;
  try {
    await window.electronAPI.setFullscreen(enabled);
    return true;
  } catch (e) {
    console.error('Erro ao definir fullscreen:', e);
    return false;
  }
};

// Sai da aplicação
export const quitApp = () => {
  if (!isElectron()) return;
  window.electronAPI.quit();
};

// Reinicia a aplicação
export const restartApp = () => {
  if (!isElectron()) return;
  window.electronAPI.restart();
};

// Obtém informações dos displays (para resolução customizada)
export const getDisplays = async () => {
  if (!isElectron()) return null;
  try {
    return await window.electronAPI.getDisplays();
  } catch (e) {
    console.error('Erro ao obter displays:', e);
    return null;
  }
};

export const getPrimaryDisplay = async () => {
  if (!isElectron()) return null;
  try {
    return await window.electronAPI.getPrimaryDisplay();
  } catch (e) {
    console.error('Erro ao obter display primário:', e);
    return null;
  }
};

// Configura auto-start
export const setAutoStart = async (enabled) => {
  if (!isElectron()) return false;
  try {
    return await window.electronAPI.setAutoStart(enabled);
  } catch (e) {
    console.error('Erro ao configurar auto-start:', e);
    return false;
  }
};

// Obtém versão do app
export const getAppVersion = async () => {
  if (!isElectron()) return '3.4.0-web';
  try {
    return await window.electronAPI.version();
  } catch {
    return '3.4.0-electron';
  }
};

// Verifica se está empacotado (produção)
export const isPackaged = async () => {
  if (!isElectron()) return false;
  try {
    return await window.electronAPI.isPackaged();
  } catch {
    return false;
  }
};

// Aplica resolução customizada via Electron (define bounds da janela)
export const applyCustomResolution = async (width, height) => {
  if (!isElectron()) return false;
  // Em Electron, isso seria feito via main process
  // Por enquanto, usa fullscreen + CSS scale no renderer
  return setFullscreen(true);
};

// Hook para usar no React
export function useElectron() {
  const [platform, setPlatform] = React.useState('web');
  const [version, setVersion] = React.useState('3.4.0');
  const [packaged, setPackaged] = React.useState(false);

  React.useEffect(() => {
    const init = async () => {
      if (isElectron()) {
        setPlatform('electron');
        const v = await getAppVersion();
        const p = await isPackaged();
        setVersion(v);
        setPackaged(p);
      }
    };
    init();
  }, []);

  return {
    isElectron: platform === 'electron',
    platform,
    version,
    packaged,
    setKioskMode,
    setFullscreen,
    quitApp,
    restartApp,
    getDisplays,
    getPrimaryDisplay,
    setAutoStart,
    applyCustomResolution
  };
}

// Precisa importar React
import React from 'react';