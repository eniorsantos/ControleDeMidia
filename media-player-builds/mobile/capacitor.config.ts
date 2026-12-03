/// <reference types="@capacitor/cli" />

import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mediacast.player',
  appName: 'MediaCast Player',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true // Permite HTTP em desenvolvimento
  },
  android: {
    buildOptions: {
      keystorePath: 'release.keystore',
      keystoreAlias: 'mediacast'
    },
    minWebViewVersion: 90,
    allowMixedContent: true,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    // Permissões necessárias
    permissions: [
      'android.permission.INTERNET',
      'android.permission.ACCESS_NETWORK_STATE',
      'android.permission.ACCESS_WIFI_STATE',
      'android.permission.WAKE_LOCK',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
      'android.permission.SYSTEM_ALERT_WINDOW', // Para overlay/kiosk
      'android.permission.KIOSK_MODE' // Android 9+
    ],
    // Configurações de build
    compileSdkVersion: 34,
    targetSdkVersion: 34,
    minSdkVersion: 24,
    // Gradle properties
    gradleProperties: {
      'android.enableJetifier': true,
      'android.useAndroidX': true
    }
  },
  ios: {
    // Para futuro iOS
    contentInset: 'automatic',
    scrollEnabled: false,
    limitsNavigationsToAppBoundDomains: true
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      launchAutoHide: true,
      backgroundColor: '#000000',
      showSpinner: false
    },
    StatusBar: {
      style: 'dark',
      backgroundColor: '#000000',
      overlaysWebView: true
    },
    Keyboard: {
      resize: 'none',
      style: 'dark',
      resizeOnFullScreen: true
    },
    Network: {
      // Configuração de network monitoring
    },
    App: {
      launchUrl: '/',
      // Auto-restart em crash
      handleJavascriptErrors: true
    }
  }
};

export default config;