# 📱 MediaCast Player Mobile — Capacitor/Android Build

Build para **Android** (APK/AAB) usando Capacitor 6.

## 🚀 Quick Start

```bash
cd media-player-builds/mobile
npm install
npx cap sync
npm run build:android:prod  # Build release AAB/APK
```

## 📁 Estrutura

```
mobile/
├── package.json              # Config Capacitor + Vite
├── capacitor.config.ts       # Configuração Capacitor
├── vite.config.js            # Vite config (base: './')
├── index.html                # Entry HTML
├── src/                      # Source React (copiado do media-player-app)
│   ├── main.jsx              # Entry point com Capacitor detection
│   ├── media-player-app.jsx  # App principal (~3500 linhas)
│   └── capacitor-integration.js # Bridge Capacitor/Android APIs
├── android/                  # Projeto Android nativo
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

## ⚙️ Configurações Principais

### capacitor.config.ts
```typescript
{
  appId: 'com.mediacast.player',
  appName: 'MediaCast Player',
  webDir: 'dist',
  server: { androidScheme: 'https', cleartext: true },
  android: {
    minWebViewVersion: 90,
    allowMixedContent: true,
    captureInput: true,
    permissions: [
      'INTERNET', 'ACCESS_NETWORK_STATE', 'WAKE_LOCK',
      'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK',
      'RECEIVE_BOOT_COMPLETED', 'SYSTEM_ALERT_WINDOW',
      'REQUEST_IGNORE_BATTERY_OPTIMIZATIONS', 'KIOSK_MODE'
    ]
  },
  plugins: {
    SplashScreen: { launchShowDuration: 2000, backgroundColor: '#000000' },
    StatusBar: { style: 'dark', backgroundColor: '#000000' },
    Keyboard: { resize: 'none' }
  }
}
```

### MainActivity.java — Recursos Nativos
- **Immersive Fullscreen**: `SYSTEM_UI_FLAG_IMMERSIVE_STICKY`
- **Wake Lock**: `PARTIAL_WAKE_LOCK` mantém CPU acordada
- **Kiosk Plugin** (`KioskPlugin`):
  - `enableKioskMode()` / `disableKioskMode()`
  - `setScreenBrightness(0-1)`
  - `keepScreenOn(true/false)`
  - `isDeviceOwner()` — verifica Device Owner
- **BootReceiver**: Auto-start no `BOOT_COMPLETED`
- **AdminReceiver**: Device Admin para kiosk real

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

## 🔌 Capacitor Plugins (JavaScript Bridge)

### capacitor-integration.js APIs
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

### Hook React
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

## 🏗️ Build Process

### Debug APK
```bash
cd android
./gradlew assembleDebug
# app/build/outputs/apk/debug/app-debug.apk
```

### Release AAB (Play Store)
```bash
cd android
./gradlew bundleRelease
# app/build/outputs/bundle/release/app-release.aab
```

### Release APK (Direct)
```bash
cd android
./gradlew assembleRelease
# app/build/outputs/apk/release/app-release.apk
```

### Via npm (Recomendado)
```bash
npm run build:android:prod
# 1. vite build → dist/
# 2. npx cap sync android
# 3. ./gradlew assembleRelease
```

## 🔐 Assinatura de Release

### Gerar Keystore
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

### Configurar (NÃO commite!)
Crie `android/keystore.properties`:
```properties
storeFile=release.keystore
storePassword=SUA_SENHA_KEYSTORE
keyAlias=mediacast
keyPassword=SUA_SENHA_KEY
```

Ou use variáveis de ambiente no CI/CD:
```bash
export KEYSTORE_PATH=release.keystore
export KEYSTORE_PASSWORD=xxx
export KEYSTORE_ALIAS=mediacast
export KEY_PASSWORD=xxx
```

## 📱 Modo Kiosk no Android

### Nível 1: Screen Pinning (Sem Device Owner)
- Usuário ativa: Config > Segurança > Fixar tela
- App solicita: `startLockTask()`
- Sai com: Gestura de navegação + botão voltar (se não device owner)

### Nível 2: Device Owner (Kiosk Real)
**Requer provisionamento:**
```bash
# Via adb (Android 7+)
adb shell dpm set-device-owner com.mediacast.player/.MainActivity\$AdminReceiver

# Ou NFC bump (factory provisioning)
```

**Efeitos:**
- `lockTaskMode` automático — não pode sair do app
- Barra de navegação/status ocultas permanentemente
- Auto-start garantido no boot
- Configurações de sistema bloqueadas
- Desinstalação impedida

### Implementação no App
```javascript
// Verifica se é Device Owner
const { isDeviceOwner } = await Capacitor.Plugins.KioskPlugin.isDeviceOwner();

if (isDeviceOwner) {
  // Kiosk mode total
  await Capacitor.Plugins.KioskPlugin.enableKioskMode();
} else {
  // Fallback: Screen Pinning
  // Requer interação do usuário
}
```

## 🌐 Network Security Config

`android/app/src/main/res/xml/network_security_config.xml`:
- **Dev**: HTTP permitido para `10.0.2.2` (emulador), `localhost`, redes privadas
- **Prod**: Apenas HTTPS (system trust anchors)
- **Debug**: Certificados de usuário aceitos

## 🔋 Battery Optimization

```xml
<uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />
```

No app:
```javascript
// Solicita ao usuário ignorar otimização de bateria
// Essencial para reprodução 24/7 sem hibernação
```

## 🧪 Testes

### Emulador
```bash
# Cria AVD Android 14 (API 34)
# Recomendado: Pixel 7 Pro, 4GB RAM, GPU host

npm run dev
npx cap run android -l --external
```

### Device Físico
```bash
# USB Debugging ON
# Permite instalação de fontes desconhecidas

npx cap run android
# Ou
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

### Checklist de Teste
- [ ] App abre em landscape forçado
- [ ] Status bar oculta (immersive)
- [ ] Tela não apaga (wake lock)
- [ ] Network detection: online/offline toast
- [ ] Cache offline: mídia roda sem internet
- [ ] Kiosk mode: não sai com botão home/voltar
- [ ] Auto-start: reinicia device → app abre
- [ ] Signed URL: carrega playlist via HTTPS
- [ ] Logs: POST `/playlist-logs/` funciona
- [ ] Orientação: trava em landscape

## 🐛 Problemas Conhecidos

| Problema | Solução |
|----------|---------|
| `SDK location not found` | `export ANDROID_HOME=$HOME/Android/Sdk` no `.bashrc` |
| WebView carrega HTTP vazio | `cleartext: true` no `capacitor.config.ts` + `network_security_config.xml` |
| Kiosk não funciona | Verifique Device Owner provisioning; use Screen Pinning fallback |
| App mata em background | `FOREGROUND_SERVICE` + `startForeground` + `WakeLock` |
| `SYSTEM_ALERT_WINDOW` negado | Usuário deve conceder em Config > Apps > Acesso especial |
| Orientação não trava | `android:screenOrientation="landscape"` no Manifest + `lockOrientation()` |
| Keystore não encontrado | Crie `android/keystore.properties` ou use env vars |
| ProGuard remove código | Mantenha `-keep class com.getcapacitor.**` no `proguard-rules.pro` |

## 📦 Distribuição

### Play Store (AAB)
1. `./gradlew bundleRelease`
2. Upload `app-release.aab` no Play Console
3. Testing track → Internal → Closed → Open → Production

### Direct APK
1. `./gradlew assembleRelease`
2. Distribua `app-release.apk` via MDM, site interno, etc.
3. Requer "Instalar apps desconhecidos" habilitado

### Enterprise (MDM)
- Configure como **Device Owner** via MDM (Zero-touch, NFC, DPC)
- Push silencioso via MDM
- Políticas de kiosk gerenciadas pelo MDM

---

## 📄 Licença

**Proprietário — Uso interno autorizado.**