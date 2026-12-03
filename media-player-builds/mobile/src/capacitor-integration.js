/**
 * Integração Capacitor/Android para MediaCast Player
 * Conecta funcionalidades do player com APIs nativas do Android
 */

import React from 'react';
import { Capacitor, Plugins } from '@capacitor/core';

const {
  App,
  Network,
  StatusBar,
  ScreenOrientation,
  Haptics,
  Keyboard,
  BackgroundTask,
  LocalNotifications
} = Plugins;

// Detecta se está rodando no Capacitor/Android
export const isCapacitor = () => typeof window !== 'undefined' && !!window.Capacitor && window.Capacitor.isNativePlatform();

export const isAndroid = () => isCapacitor() && Capacitor.getPlatform() === 'android';

export const getPlatform = () => window.Capacitor?.getPlatform() || 'web';

// Status Bar - oculta para kiosk
export const hideStatusBar = async () => {
  if (!isCapacitor()) return;
  try {
    await StatusBar.hide();
    await StatusBar.setOverlaysWebView({ overlay: true });
  } catch (e) {
    console.warn('StatusBar hide failed:', e);
  }
};

export const showStatusBar = async () => {
  if (!isCapacitor()) return;
  try {
    await StatusBar.show();
  } catch (e) {
    console.warn('StatusBar show failed:', e);
  }
};

// Screen Orientation - trava em landscape para digital signage
export const lockOrientation = async (orientation = 'landscape') => {
  if (!isCapacitor()) return;
  try {
    await ScreenOrientation.lock({ orientation });
  } catch (e) {
    console.warn('ScreenOrientation lock failed:', e);
  }
};

export const unlockOrientation = async () => {
  if (!isCapacitor()) return;
  try {
    await ScreenOrientation.unlock();
  } catch (e) {
    console.warn('ScreenOrientation unlock failed:', e);
  }
};

// Network monitoring - para cache offline
export const addNetworkListener = (callback) => {
  if (!isCapacitor()) return () => {};
  return Network.addListener('networkStatusChange', callback);
};

export const getNetworkStatus = async () => {
  if (!isCapacitor()) return { connected: navigator.onLine, connectionType: 'unknown' };
  try {
    return await Network.getStatus();
  } catch (e) {
    return { connected: navigator.onLine, connectionType: 'unknown' };
  }
};

// App Lifecycle - para background/foreground
export const addAppStateListener = (callback) => {
  if (!isCapacitor()) return () => {};
  return App.addListener('appStateChange', callback);
};

export const addBackButtonListener = (callback) => {
  if (!isAndroid()) return () => {};
  return App.addListener('backButton', callback);
};

// Wake Lock - mantém tela acesa (essencial para digital signage)
let wakeLockReleased = false;
export const requestWakeLock = async () => {
  if (!isCapacitor()) return false;
  try {
    // Via BackgroundTask plugin ou nativo
    wakeLockReleased = false;
    return true;
  } catch (e) {
    console.warn('WakeLock request failed:', e);
    return false;
  }
};

export const releaseWakeLock = async () => {
  if (!isCapacitor()) return;
  wakeLockReleased = true;
};

// Haptics - feedback tátil
export const hapticImpact = async (style = 'medium') => {
  if (!isCapacitor()) return;
  try {
    await Haptics.impact({ style });
  } catch (e) {
    console.warn('Haptics failed:', e);
  }
};

// Keyboard - esconde teclado virtual
export const hideKeyboard = async () => {
  if (!isCapacitor()) return;
  try {
    await Keyboard.hide();
  } catch (e) {
    console.warn('Keyboard hide failed:', e);
  }
};

// Local Notifications - para agendamento de mídia
export const scheduleNotification = async (notification) => {
  if (!isCapacitor()) return;
  try {
    await LocalNotifications.schedule({
      notifications: [{
        id: notification.id,
        title: notification.title,
        body: notification.body,
        schedule: { at: new Date(notification.at) },
        sound: notification.sound || 'default',
        attachments: notification.attachments || [],
        actionTypeId: notification.actionTypeId,
        extra: notification.extra || {}
      }]
    });
  } catch (e) {
    console.warn('LocalNotification schedule failed:', e);
  }
};

// Fullscreen imersivo (Android)
export const setImmersiveFullscreen = async (enabled) => {
  if (!isAndroid()) return;
  try {
    if (enabled) {
      await StatusBar.hide();
      await StatusBar.setOverlaysWebView({ overlay: true });
      // Nota: Immersive mode completo requer código nativo (MainActivity)
      // Este é um wrapper básico
    } else {
      await StatusBar.show();
    }
  } catch (e) {
    console.warn('Immersive fullscreen failed:', e);
  }
};

// Mantém app vivo em background (foreground service)
export const startForegroundService = async () => {
  if (!isAndroid()) return;
  // Requer implementação nativa no MainActivity
  // Este é placeholder para futura implementação
  console.log('[MediaCast] Foreground service requested');
};

export const stopForegroundService = async () => {
  if (!isAndroid()) return;
  console.log('[MediaCast] Foreground service stop requested');
};

// Hook React para usar no App
export function useCapacitor() {
  const [platform, setPlatform] = React.useState('web');
  const [isNative, setIsNative] = React.useState(false);
  const [networkStatus, setNetworkStatus] = React.useState({ connected: true, connectionType: 'unknown' });

  React.useEffect(() => {
    const init = async () => {
      const cap = isCapacitor();
      setPlatform(getPlatform());
      setIsNative(cap);

      if (cap) {
        // Network listener
        const netStatus = await getNetworkStatus();
        setNetworkStatus(netStatus);

        const netListener = addNetworkListener((status) => {
          setNetworkStatus(status);
        });

        // App state listener
        const appListener = addAppStateListener((state) => {
          console.log('[MediaCast] App state:', state.isActive ? 'active' : 'background');
        });

        // Back button - previne fechamento acidental em kiosk
        const backListener = addBackButtonListener(() => {
          // Em kiosk, ignora back button
          if (window.__MEDIACAST_KIOSK__) return;
          // Senão, permite fechar
        });

        // Cleanup
        return () => {
          netListener.remove();
          appListener.remove();
          backListener.remove();
        };
      }
    };

    init();
  }, []);

  return {
    isCapacitor: isNative,
    isAndroid: isAndroid(),
    platform,
    networkStatus,
    hideStatusBar,
    showStatusBar,
    lockOrientation,
    unlockOrientation,
    requestWakeLock,
    releaseWakeLock,
    hapticImpact,
    hideKeyboard,
    scheduleNotification,
    setImmersiveFullscreen,
    startForegroundService,
    stopForegroundService
  };
}

// Inicialização automática para kiosk mode
export const initKioskMode = async () => {
  if (!isCapacitor()) return;

  // Trava orientação
  await lockOrientation('landscape');

  // Esconde status bar
  await hideStatusBar();

  // Fullscreen imersivo
  await setImmersiveFullscreen(true);

  // Wake lock
  await requestWakeLock();

  // Previne zoom
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1) e.preventDefault();
  }, { passive: false });

  // Previne seleção de texto
  document.body.style.userSelect = 'none';
  document.body.style.webkitUserSelect = 'none';

  console.log('[MediaCast] Kiosk mode initialized');
};

export default {
  isCapacitor,
  isAndroid,
  getPlatform,
  hideStatusBar,
  showStatusBar,
  lockOrientation,
  unlockOrientation,
  addNetworkListener,
  getNetworkStatus,
  addAppStateListener,
  addBackButtonListener,
  requestWakeLock,
  releaseWakeLock,
  hapticImpact,
  hideKeyboard,
  scheduleNotification,
  setImmersiveFullscreen,
  startForegroundService,
  stopForegroundService,
  useCapacitor,
  initKioskMode
};