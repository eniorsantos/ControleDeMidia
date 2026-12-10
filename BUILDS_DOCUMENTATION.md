# MediaCast Player — Documentação de Builds Desktop & Mobile

**Versão:** Player v3.4.2  
**Data:** Dezembro 2026  
**Aplicação Base:** `media-player-app` (React 18 + Vite, ~5000 linhas)  
**Arquitetura:** Single-file SPA compilada para Web / Electron / Capacitor

---

## 📦 Visão Geral dos Builds

| Plataforma | Tecnologia | Artefatos | Distribuição |
|------------|------------|-----------|--------------|
| **Windows** | Electron 31 + NSIS | `.exe` (instalador), `.exe` (portable) | MDM, Site, USB |
| **Linux** | Electron 31 + electron-builder | `.AppImage`, `.deb` | Repositório interno, Site |
| **Android** | Capacitor 6 + Gradle | `.apk` (debug/release), `.aab` (Play Store) | Play Store, MDM, APK direto |

---

## 🖥️ BUILD DESKTOP — Electron (Windows + Linux)

### Estrutura do Projeto
```
media-player-builds/desktop/
├── package.json              # Config Electron + electron-builder
├── main.js                   # Processo principal (Main Process)
├── preload.js                # Preload script (IPC seguro, contextIsolation)
├── vite.config.js            # Vite config (base: './')
├── index.html                # Entry HTML
├── src/                      # Source React (sincronizado do media-player-app)
│   ├── main.jsx              # Entry point com detecção Electron
│   ├── media-player-app.jsx  # App principal (~5000 linhas)
│   └── electron-integration.js # Bridge Electron APIs → React
├── build/                    # Recursos de build
│   ├── icon.svg              # Ícone fonte (SVG)
│   ├── generate-icons.js     # Script gera PNGs (sharp)
│   └── installer.nsh         # NSIS custom script (Windows)
└── dist/                     # Output Vite build (gitignored)
```

### Pré-requisitos

| SO | Requisitos |
|----|------------|
| **Windows** | Node.js 18+, Python 3, **Visual Studio Build Tools 2022** (C++ workload) |
| **Linux** | Node.js 18+, `build-essential`, `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev` |

### Instalação
```bash
cd media-player-builds/desktop
npm install
```

### Geração de Ícones
```bash
cd build
npm install sharp
node generate-icons.js
# Gera: icon-16.png ... icon-512.png, icon.png, icon-512.png

# Para .ico (Windows) — ImageMagick:
magick convert icon.svg -define icon:auto-resize=256,128,64,48,32,16 icon.ico
# Ou online: https://convertio.co/svg-ico/
```

**Estrutura necessária em `build/`:**
```
build/
├── icon.ico          # Windows (múltiplos tamanhos)
├── icon.png          # Linux 256x256
├── icon-512.png      # AppImage
└── icon.svg          # Fonte
```

---

### Scripts de Build

| Comando | Descrição | Saída (`dist-electron/`) |
|---------|-----------|---------------------------|
| `npm run dev` | Dev com hot-reload (Vite + Electron) | — |
| `npm run build:win` | Build Windows (NSIS + Portable) | `MediaCast Player Setup 3.4.2.exe`, `MediaCast-Player-3.4.2-portable.exe` |
| `npm run build:linux` | Build Linux (AppImage + .deb) | `MediaCast-Player-3.4.2.AppImage`, `mediacast-player_3.4.2_amd64.deb` |
| `npm run build` | Todos os targets | Todos acima |

---

### Configurações Principais (package.json → build)

```json
{
  "appId": "com.mediacast.player",
  "productName": "MediaCast Player",
  "win": {
    "target": ["nsis", "portable"],
    "icon": "build/icon.ico"
  },
  "linux": {
    "target": ["AppImage", "deb"],
    "icon": "build/icon.png",
    "category": "AudioVideo"
  },
  "nsis": {
    "oneClick": false,
    "allowToChangeInstallationDirectory": true,
    "createDesktopShortcut": true,
    "createStartMenuShortcut": true,
    "include": "build/installer.nsh"
  }
}
```

---

### main.js — Recursos Nativos

| Feature | Implementação |
|---------|---------------|
| **Kiosk Mode** | `mainWindow.setKiosk(true)` automático em produção |
| **Frameless** | `frame: false` para tela cheia real |
| **Auto-play** | `autoplayPolicy: 'no-user-gesture-required'` |
| **Single Instance** | `app.requestSingleInstanceLock()` previne múltiplas instâncias |
| **IPC Handlers** | `kiosk`, `fullscreen`, `displays`, `auto-start`, `quit`, `restart` |
| **Security** | `contextIsolation: true`, `sandbox: true`, `webSecurity: !isDev` |

---

### preload.js — APIs Expostas (`window.electronAPI`)

```javascript
window.electronAPI = {
  platform: () => 'win32' | 'linux',
  version: () => '3.4.2',
  isPackaged: () => boolean,
  setKiosk: (bool) => void,
  setFullscreen: (bool) => void,
  quit: () => void,
  restart: () => void,
  getDisplays: () => Display[],
  getPrimaryDisplay: () => Display,
  setAutoStart: (bool) => boolean
};
```

---

### electron-integration.js — Hook React

```javascript
import { useElectron } from './electron-integration';

function MeuComponente() {
  const {
    isElectron,
    isPackaged,
    version,
    platform,
    setKiosk,
    setFullscreen,
    getDisplays,
    getPrimaryDisplay,
    setAutoStart,
    quit,
    restart
  } = useElectron();

  // Exemplo: Kiosk toggle via tecla K
  useEffect(() => {
    const handler = async (e) => {
      if (e.key === 'k' || e.key === 'K') {
        const enabled = !isKioskMode;
        await setKiosk(enabled);
        setIsKioskMode(enabled);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Exemplo: Resolução customizada via display info
  const setupCustomResolution = async () => {
    const displays = await getDisplays();
    const primary = await getPrimaryDisplay();
    // primary.workArea = { width, height } → usa para customWidth/customHeight
  };
}
```

---

### Windows — NSIS Installer (`build/installer.nsh`)

| Feature | Status |
|---------|--------|
| Página customizada (protoco + auto-start) | ✅ |
| Registro de protocolo `mediacast://` | ✅ |
| Auto-start no boot (`HKLM\...\Run`) | ✅ |
| Regra de firewall (comunicação local) | ✅ |
| Atalhos Desktop + Menu Iniciar | ✅ |
| Desinstalação limpa | ✅ |

**Assinatura de Código (Produção):**
```bash
export CSC_LINK=/path/to/cert.p12      # Certificado .p12
export CSC_KEY_PASSWORD=senha_do_cert
npm run build:win
# electron-builder assina automaticamente
```

---

### Linux — AppImage + .deb

**Dependências de Build (Ubuntu/Debian):**
```bash
sudo apt install build-essential libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev
```

**AppImage:**
- Executável único, roda em qualquer distro
- `chmod +x MediaCast-Player-3.4.2.AppImage && ./MediaCast-Player-3.4.2.AppImage`
- Requer `libfuse2` no sistema alvo

**.deb:**
- `sudo dpkg -i mediacast-player_3.4.2_amd64.deb`
- Entrada no menu de aplicações
- Dependências declaradas no control file

---

### Integração com Player App (Recursos Desktop)

| Funcionalidade | API Electron | Uso no Player |
|----------------|--------------|---------------|
| **Kiosk Mode** | `setKiosk(true/false)` | Tecla K, botão UI, auto-iniciar |
| **Fullscreen** | `setFullscreen(true/false)` | Fallback se kiosk falhar |
| **Custom Fullscreen** | *(estado interno `isFS`)* | Tecla F / botão ▩ — **usa width/height do Admin Panel** |
| **Detecção Display** | `getDisplays()`, `getPrimaryDisplay()` | Settings → Resolução Personalizada |
| **Auto-start** | `setAutoStart(true/false)` | Settings → Opções Avançadas |
| **Sair/Reiniciar** | `quit()`, `restart()` | Menu/HUD, auto-update futuro |

---

### Checklist de Release Desktop

- [ ] Ícones gerados (`.ico`, `.png` 256x256, 512x512)
- [ ] Build Windows testado (instalador NSIS + Portable)
- [ ] Build Linux testado (AppImage + .deb)
- [ ] Assinatura de código Windows (certificado EV recomendado)
- [ ] Testado em máquina limpa (sem Node.js)
- [ ] Auto-start funciona (reiniciar SO)
- [ ] Protocolo `mediacast://` abre o app
- [ ] Kiosk mode (F11 / K) funciona e sai com Esc
- [ ] Single instance: segunda execução foca janela existente

---

### Troubleshooting Desktop

| Problema | Solução |
|----------|---------|
| `node-gyp` falha no Windows | Instale VS Build Tools 2022 + Python 3 |
| AppImage não roda no Linux | `chmod +x *.AppImage`; instale `libfuse2` |
| Janela branca no Linux (dev) | `webSecurity: false` no `main.js` |
| Windows Defender bloqueia instalador | Assine com certificado EV Code Signing |
| Kiosk não sai com Esc | Implementar handler `ipcMain.on('electron:kiosk', false)` |
| Múltiplas instâncias abertas | `app.requestSingleInstanceLock()` já previne |

---

## 📱 BUILD MOBILE — Capacitor (Android)

### Estrutura do Projeto
```
media-player-builds/mobile/
├── package.json              # Config Capacitor + Vite
├── capacitor.config.ts       # Configuração Capacitor
├── vite.config.js            # Vite config (base: './')
├── index.html                # Entry HTML
├── src/                      # Source React (sincronizado do media-player-app)
│   ├── main.jsx              # Entry point com detecção Capacitor
│   ├── media-player-app.jsx  # App principal (~5000 linhas)
│   └── capacitor-integration.js # Bridge Capacitor/Android APIs
├── android/                  # Projeto Android nativo (Gradle)
│   ├── build.gradle          # Top-level Gradle
│   ├── settings.gradle       # Includes Capacitor plugins
│   ├── gradle.properties     # JVM args, AndroidX, etc.
│   └── app/
│       ├── build.gradle      # App-level Gradle
│       ├── proguard-rules.pro # ProGuard rules
│       └── src/main/
│           ├── AndroidManifest.xml
│           ├── java/com/mediacast/player/
│           │   ├── MainActivity.java      # Kiosk, WakeLock, Immersive
│           │   └── MediaPlaybackService.java # Foreground service
│           └── res/
│               ├── xml/
│               │   ├── network_security_config.xml
│               │   └── device_admin_receiver.xml
│               ├── values/
│               │   ├── strings.xml
│               │   ├── styles.xml
│               │   └── colors.xml
│               └── drawable/
│                   └── splash_background.xml
└── dist/                     # Output Vite build (gitignored)
```

### Pré-requisitos

- **Node.js 18+**
- **Android Studio** (latest) com:
  - Android SDK 34 (API 34)
  - Build Tools 34.0.0
  - NDK 26.x
  - Platform Tools
- **JDK 11+** (incluído no Android Studio)
- **Device/Emulator** Android 7.0+ (API 24+)

### Instalação
```bash
cd media-player-builds/mobile
npm install
npx cap sync
```

---

### capacitor.config.ts — Configuração Principal

```typescript
{
  appId: 'com.mediacast.player',
  appName: 'MediaCast Player',
  webDir: 'dist',
  server: { 
    androidScheme: 'https', 
    cleartext: true  // Permite HTTP em dev
  },
  android: {
    minWebViewVersion: 90,
    allowMixedContent: true,
    captureInput: true,
    permissions: [
      'INTERNET',
      'ACCESS_NETWORK_STATE',
      'WAKE_LOCK',
      'FOREGROUND_SERVICE',
      'FOREGROUND_SERVICE_MEDIA_PLAYBACK',
      'RECEIVE_BOOT_COMPLETED',
      'SYSTEM_ALERT_WINDOW',
      'REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
      'KIOSK_MODE'
    ]
  },
  plugins: {
    SplashScreen: { launchShowDuration: 2000, backgroundColor: '#000000' },
    StatusBar: { style: 'dark', backgroundColor: '#000000' },
    Keyboard: { resize: 'none' }
  }
}
```

---

### MainActivity.java — Recursos Nativos

| Feature | Implementação |
|---------|---------------|
| **Immersive Fullscreen** | `SYSTEM_UI_FLAG_IMMERSIVE_STICKY` oculta status/nav bar |
| **Wake Lock** | `PARTIAL_WAKE_LOCK` mantém CPU acordada durante reprodução |
| **KioskPlugin** | `enableKioskMode()`, `disableKioskMode()`, `setScreenBrightness()`, `keepScreenOn()`, `isDeviceOwner()` |
| **BootReceiver** | Auto-start no `BOOT_COMPLETED` |
| **AdminReceiver** | Device Admin para kiosk real (Device Owner) |

---

### AndroidManifest.xml — Permissões

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.WAKE_LOCK" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />
<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />
<uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />
<uses-permission android:name="android.permission.KIOSK_MODE" />
<uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />
```

---

### capacitor-integration.js — APIs JavaScript

```javascript
// Network
addNetworkListener((status) => { connected, connectionType })
getNetworkStatus() => { connected, connectionType }

// Screen
lockOrientation('landscape') / unlockOrientation()
setImmersiveFullscreen(true/false)

// Wake Lock
requestWakeLock() / releaseWakeLock()

// Haptics
hapticImpact('light'|'medium'|'heavy')

// App Lifecycle
addAppStateListener(({ isActive }) => {})
addBackButtonListener(() => {}) // Previne back button em kiosk

// Notifications
scheduleNotification({ id, title, body, at: Date })

// Kiosk Init
initKioskMode() // lock orientation + hide status bar + wake lock
```

**Hook React (`useCapacitor`):**
```javascript
import { useCapacitor } from './capacitor-integration';

function MeuComponente() {
  const {
    isCapacitor,
    isAndroid,
    networkStatus,
    lockOrientation,
    setImmersiveFullscreen,
    requestWakeLock,
    initKioskMode
  } = useCapacitor();

  useEffect(() => {
    if (isCapacitor) initKioskMode();
  }, []);
}
```

---

### Scripts de Build

| Comando | Descrição | Saída |
|---------|-----------|-------|
| `npm run dev` | Dev server Vite (porta 5173) | — |
| `npm run build` | Vite build + cap sync | `dist/` |
| `npm run build:android` | Build debug via Capacitor CLI | `android/app/build/outputs/apk/debug/app-debug.apk` |
| `npm run build:android:prod` | **Produção**: Vite build + cap sync + gradle assembleRelease | `android/app/build/outputs/apk/release/app-release-3.4.2.apk` |
| `npm run open:android` | Abre Android Studio | — |
| `npm run run:android` | Run no device/emulator conectado | — |

---

### Build Manual (Gradle Direto)

```bash
cd android

# Debug APK
./gradlew assembleDebug
# app/build/outputs/apk/debug/app-debug.apk

# Release AAB (Play Store)
./gradlew bundleRelease
# app/build/outputs/bundle/release/app-release-3.4.2.aab

# Release APK (Distribuição direta)
./gradlew assembleRelease
# app/build/outputs/apk/release/app-release-3.4.2.apk
```

---

### Assinatura de Release

**1. Gerar Keystore:**
```bash
keytool -genkeypair -v \
  -keystore release.keystore \
  -alias mediacast \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -storepass SUA_SENHA_KEYSTORE \
  -keypass SUA_SENHA_KEY
```

**2. Configurar (NÃO commite `keystore.properties`):**
```properties
# android/keystore.properties
storeFile=release.keystore
storePassword=SUA_SENHA_KEYSTORE
keyAlias=mediacast
keyPassword=SUA_SENHA_KEY
```

**3. Ou use variáveis de ambiente (CI/CD):**
```bash
export KEYSTORE_PATH=release.keystore
export KEYSTORE_PASSWORD=xxx
export KEYSTORE_ALIAS=mediacast
export KEY_PASSWORD=xxx
```

---

### Modo Kiosk no Android

#### Nível 1: Screen Pinning (Fallback — sem Device Owner)
- Usuário ativa: **Config > Segurança > Fixar tela**
- App solicita: `startLockTask()`
- Sai com: Gestura de navegação + botão voltar

#### Nível 2: Device Owner (Kiosk Real — Recomendado Produção)

**Provisionamento (uma vez):**
```bash
# Via adb (Android 7+)
adb shell dpm set-device-owner com.mediacast.player/.MainActivity\$AdminReceiver

# Ou NFC bump (factory provisioning / zero-touch)
```

**Efeitos do Device Owner:**
- `lockTaskMode` automático — **não pode sair do app**
- Barra de navegação/status ocultas permanentemente
- Auto-start garantido no boot
- Configurações de sistema bloqueadas
- Desinstalação impedida
- Políticas gerenciadas via MDM

**Verificação no App:**
```javascript
const { isDeviceOwner } = await Capacitor.Plugins.KioskPlugin.isDeviceOwner();

if (isDeviceOwner) {
  await Capacitor.Plugins.KioskPlugin.enableKioskMode(); // Kiosk total
} else {
  // Fallback: Screen Pinning (requer interação usuário)
}
```

---

### Network Security Config

`android/app/src/main/res/xml/network_security_config.xml`:
- **Dev**: HTTP permitido para `10.0.2.2` (emulador), `localhost`, redes privadas
- **Prod**: Apenas HTTPS (system trust anchors)
- **Debug**: Certificados de usuário aceitos

---

### Battery Optimization

```xml
<uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />
```

No app: solicita ao usuário ignorar otimização — **essencial para reprodução 24/7** sem hibernação.

---

### Checklist de Teste Android

- [ ] App abre em **landscape forçado**
- [ ] Status bar oculta (**immersive fullscreen**)
- [ ] Tela não apaga (**wake lock** ativo)
- [ ] Network detection: online/offline toast funciona
- [ ] Cache offline: mídia roda sem internet (IndexedDB)
- [ ] Kiosk mode: não sai com botão home/voltar/recente
- [ ] Auto-start: reinicia device → app abre automaticamente
- [ ] Signed URL: carrega playlist via HTTPS (backend)
- [ ] Logs: POST `/playlist-logs/` funciona (idempotência)
- [ ] Orientação: trava em landscape (não rota)
- [ ] Permissões solicitadas corretamente (overlay, battery, etc.)
- [ ] `minSdkVersion 24` compatível com devices alvo

---

### Troubleshooting Android

| Problema | Solução |
|----------|---------|
| `SDK location not found` | `export ANDROID_HOME=$HOME/Android/Sdk` no `.bashrc`/`.zshrc` |
| WebView carrega HTTP vazio | `cleartext: true` no `capacitor.config.ts` + `network_security_config.xml` |
| Kiosk não funciona | Verifique Device Owner provisioning; use Screen Pinning fallback |
| App mata em background | `FOREGROUND_SERVICE` + `startForeground` + `WakeLock` em `MediaPlaybackService` |
| `SYSTEM_ALERT_WINDOW` negado | Usuário deve conceder em Config > Apps > Acesso especial > Exibir sobre outros apps |
| Orientação não trava | `android:screenOrientation="landscape"` no Manifest + `lockOrientation()` |
| Keystore não encontrado | Crie `android/keystore.properties` ou use env vars no CI |
| ProGuard remove código | Mantenha `-keep class com.getcapacitor.**` no `proguard-rules.pro` |

---

### Distribuição Android

| Canal | Artefato | Processo |
|-------|----------|----------|
| **Play Store** | `.aab` | `./gradlew bundleRelease` → Upload Play Console → Tracks |
| **Direct APK** | `.apk` | `./gradlew assembleRelease` → MDM, site interno, USB |
| **Enterprise (MDM)** | `.apk`/`.aab` | Configure como **Device Owner** via MDM (Zero-touch, NFC, DPC) → Push silencioso |

---

## 🔧 Configurações Comuns (Ambos Builds)

### Variáveis de Ambiente de Build

```bash
# Desktop — Assinatura Windows
export CSC_LINK=/path/to/cert.p12
export CSC_KEY_PASSWORD=senha_do_cert

# Android — Assinatura
export KEYSTORE_PATH=release.keystore
export KEYSTORE_PASSWORD=senha_keystore
export KEYSTORE_ALIAS=mediacast
export KEY_PASSWORD=senha_key
```

### API Base URL (Build-time via Vite)

```bash
# Development
VITE_API_BASE=http://localhost:8000/api/v1 npm run dev

# Production
VITE_API_BASE=https://api.seudominio.com/api/v1 npm run build
# OU
VITE_API_BASE=https://api.seudominio.com/api/v1 npm run build:android:prod
```

**No código (Vite):**
```javascript
// vite.config.js
export default defineConfig({
  define: {
    'import.meta.env.VITE_API_BASE': JSON.stringify(process.env.VITE_API_BASE || 'http://localhost:8000/api/v1')
  }
});

// Uso no app
const API_BASE = import.meta.env.VITE_API_BASE;
```

### Versionamento

Atualize `version` em **3 locais**:

| Arquivo | Campo |
|---------|-------|
| `desktop/package.json` | `"version": "3.4.2"` |
| `mobile/package.json` | `"version": "3.4.2"` |
| `mobile/android/app/build.gradle` | `versionCode 342`, `versionName "3.4.2"` |

> **Nota:** `versionCode` = inteiro incremental (ex: 342 = 3.4.2), `versionName` = string semântica.

---

## 🔄 Sincronização do Código Base (`media-player-app`)

Os builds desktop/mobile **copiam** o source do `media-player-app`:

```bash
# Estrutura sincronizada:
media-player-app/
└── src/
    ├── main.jsx                 # → desktop/src/main.jsx, mobile/src/main.jsx
    ├── media-player-app.jsx     # → desktop/src/media-player-app.jsx, mobile/src/media-player-app.jsx
    ├── electron-integration.js  # → desktop/src/electron-integration.js (só desktop)
    ├── capacitor-integration.js # → mobile/src/capacitor-integration.js (só mobile)
    └── ...outros arquivos
```

**Fluxo recomendado:**
1. Desenvolva/teste no `media-player-app` (web: `npm run dev` na raiz)
2. Copie `src/` para `desktop/src/` e `mobile/src/`
3. Build desktop: `cd desktop && npm run build:win` / `build:linux`
4. Build mobile: `cd mobile && npm run build:android:prod`

> **Dica:** Use script de sincronização ou monorepo (Turborepo/Nx) para automatizar.

---

## 📋 Checklist Geral de Release v3.4.1

### Desktop
- [ ] Ícones gerados (`.ico`, `.png` 256x256, 512x512)
- [ ] Build Windows testado (NSIS + Portable)
- [ ] Build Linux testado (AppImage + .deb)
- [ ] Assinatura código Windows (certificado EV)
- [ ] Testado em máquina limpa
- [ ] Auto-start funciona
- [ ] Protocolo `mediacast://` abre app
- [ ] Kiosk mode (K) funciona

### Android
- [ ] Keystore release configurado
- [ ] AAB testado no Play Console (internal testing)
- [ ] APK release instalado em device físico
- [ ] Kiosk testado (Screen Pinning + Device Owner)
- [ ] Auto-start no boot verificado
- [ ] Wake lock mantém tela acesa
- [ ] Network detection funciona
- [ ] Cache offline IndexedDB funcional
- [ ] Permissões solicitadas corretamente
- [ ] `minSdkVersion 24` compatível

---

## 📄 Licença

**Proprietário — Uso interno autorizado.**

---

*Builds Documentation — MediaCast Player v3.4.1 — Dezembro 2026*