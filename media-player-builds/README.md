# 📦 MediaCast Player — Builds para Instalação

Versões empacotadas do MediaCast Player v3.4 para **Windows**, **Linux** e **Android**.

```
media-player-builds/
├── desktop/          # Electron (Windows .exe + Linux AppImage/.deb)
├── mobile/           # Capacitor (Android APK/AAB)
└── README.md         # Este arquivo
```

---

## 🖥️ Desktop (Windows + Linux) — Electron

### Pré-requisitos
- Node.js 18+
- Python 3 (para `node-gyp` em módulos nativos)
- **Windows**: Visual Studio Build Tools 2022 (C++ workload)
- **Linux**: `build-essential`, `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev`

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
# Para .ico (Windows): use ImageMagick ou https://convertio.co/svg-ico/
# magick convert icon.svg -define icon:auto-resize=256,128,64,48,32,16 icon.ico
```

### Desenvolvimento
```bash
npm run dev
# Inicia Vite (porta 5174) + Electron com hot-reload
```

### Build de Produção

#### Windows (.exe NSIS + Portable)
```bash
npm run build:win
# Saída: dist-electron/
# - MediaCast Player Setup 3.4.0.exe (instalador NSIS)
# - MediaCast-Player-3.4.0-portable.exe (portátil)
```

#### Linux (AppImage + .deb)
```bash
npm run build:linux
# Saída: dist-electron/
# - MediaCast-Player-3.4.0.AppImage
# - mediacast-player_3.4.0_amd64.deb
```

#### Todos os targets
```bash
npm run build
```

### Recursos do Build Desktop
| Feature | Windows | Linux |
|---------|---------|-------|
| Kiosk Mode (tela cheia travada) | ✅ | ✅ |
| Auto-start no boot | ✅ (Registro) | ⚠️ (systemd/user) |
| Protocolo `mediacast://` | ✅ | ⚠️ (manual) |
| Tray/Background | ✅ | ✅ |
| Auto-updater | ⚠️ (planejado) | ⚠️ (planejado) |
| Assinatura de código | Requer certificado | AppImage auto-assinado |

### Configurações Avançadas (NSIS)
O instalador Windows (`build/installer.nsh`) inclui:
- Registro de protocolo `mediacast://`
- Opção de auto-start no boot
- Regras de firewall
- Atalhos Desktop/Menu Iniciar

### Distribuição Windows (Produção)
1. Obtenha certificado de assinatura de código (EV Code Signing recomendado)
2. Configure `CSC_LINK` e `CSC_KEY_PASSWORD` no ambiente
3. `electron-builder` assina automaticamente

---

## 📱 Mobile (Android) — Capacitor

### Pré-requisitos
- Node.js 18+
- **Android Studio** (latest) com:
  - Android SDK 34
  - Build Tools 34.0.0
  - NDK 26.x
  - Platform Tools
- JDK 11+ (incluído no Android Studio)
- **Device/Emulator** Android 7.0+ (API 24+)

### Instalação
```bash
cd media-player-builds/mobile
npm install
npx cap sync
```

### Configuração de Assinatura (Release)
Crie `android/keystore.properties` (NÃO commite!):
```properties
storeFile=release.keystore
storePassword=SUA_SENHA_KEYSTORE
keyAlias=mediacast
keyPassword=SUA_SENHA_KEY
```

Gere o keystore:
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

### Desenvolvimento
```bash
# Opção 1: Live reload no device/emulator
npm run dev
npx cap run android -l --external

# Opção 2: Abre Android Studio
npm run open:android
```

### Build de Produção

#### Debug APK (teste)
```bash
cd android
./gradlew assembleDebug
# Saída: app/build/outputs/apk/debug/app-debug.apk
```

#### Release AAB (Play Store)
```bash
cd android
./gradlew bundleRelease
# Saída: app/build/outputs/bundle/release/app-release.aab
```

#### Release APK (distribuição direta)
```bash
cd android
./gradlew assembleRelease
# Saída: app/build/outputs/apk/release/app-release.apk
```

#### Via npm scripts
```bash
npm run build:android:prod
# Executa: vite build + cap sync + gradle assembleRelease
```

### Recursos Android Específicos
| Feature | Status | Notas |
|---------|--------|-------|
| Kiosk Mode (Device Owner) | ✅ | Requer provisionamento |
| Kiosk Mode (Screen Pinning) | ✅ | Fallback sem device owner |
| Auto-start no boot | ✅ | `BOOT_COMPLETED` receiver |
| Wake Lock (tela acesa) | ✅ | `FOREGROUND_SERVICE` |
| Immersive Fullscreen | ✅ | `SYSTEM_UI_FLAG_IMMERSIVE_STICKY` |
| Network monitoring | ✅ | Capacitor Network plugin |
| Haptics | ✅ | Feedback tátil |
| Background playback | ⚠️ | Foreground Service parcial |
| Notificações de mídia | ⚠️ | Implementação básica |

### Modo Kiosk Real (Device Owner)
Para kiosk verdadeiro (não pode sair do app):
1. **Provisione o device** como Device Owner:
   ```bash
   # Via NFC bump ou adb (Android 7+)
   adb shell dpm set-device-owner com.mediacast.player/.MainActivity\$AdminReceiver
   ```
2. O app solicita ativação de admin na primeira execução
3. Em modo Device Owner: `lockTaskMode` automático, sem barra de navegação

### Permissões Especiais (Android 13+)
- `SYSTEM_ALERT_WINDOW` — overlay para kiosk
- `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` — evita hibernação
- `FOREGROUND_SERVICE_MEDIA_PLAYBACK` — reprodução em background
- `POST_NOTIFICATIONS` — notificações de status

---

## 🔧 Configurações Comuns

### Variáveis de Ambiente (Build)
```bash
# Desktop
export CSC_LINK=/path/to/cert.p12      # Windows code signing
export CSC_KEY_PASSWORD=senha_do_cert

# Android
export KEYSTORE_PATH=release.keystore
export KEYSTORE_PASSWORD=senha_keystore
export KEYSTORE_ALIAS=mediacast
export KEY_PASSWORD=senha_key
```

### API Base URL
Configure no `vite.config.js` ou via variável de build:
```bash
# Development
VITE_API_BASE=http://localhost:8000/api/v1 npm run dev

# Production
VITE_API_BASE=https://api.seudominio.com/api/v1 npm run build
```

### Versão
Atualize `version` em:
- `desktop/package.json`
- `mobile/package.json`
- `mobile/android/app/build.gradle` (`versionCode`, `versionName`)

---

## 📋 Checklist de Release

### Desktop
- [ ] Ícones gerados (`.ico`, `.png` 256x256, 512x512)
- [ ] Build Windows testado (instalador + portable)
- [ ] Build Linux testado (AppImage + .deb)
- [ ] Assinatura de código (Windows)
- [ ] Testado em máquina limpa (sem Node.js)
- [ ] Auto-start funciona
- [ ] Protocolo `mediacast://` abre o app
- [ ] Kiosk mode (F11 / K) funciona

### Android
- [ ] Keystore de release configurado
- [ ] AAB gerado e testado no Play Console (internal testing)
- [ ] APK release instalado em device físico
- [ ] Kiosk mode testado (Screen Pinning + Device Owner)
- [ ] Auto-start no boot verificado
- [ ] Wake lock mantém tela acesa
- [ ] Network detection (online/offline) funciona
- [ ] Cache offline IndexedDB funcional
- [ ] Permissões solicitadas corretamente
- [ ] `minSdkVersion 24` compatível com devices alvo

---

## 🐛 Troubleshooting

### Desktop
| Problema | Solução |
|----------|---------|
| `node-gyp` falha no Windows | Instale VS Build Tools 2022 + Python 3 |
| AppImage não roda no Linux | `chmod +x *.AppImage`; instale `libfuse2` |
| Janela branca no Linux | `webPreferences: { webSecurity: false }` em dev |
| Auto-start não funciona | Verifique `HKLM\Software\Microsoft\Windows\CurrentVersion\Run` |

### Android
| Problema | Solução |
|----------|---------|
| `SDK location not found` | `export ANDROID_HOME=$HOME/Android/Sdk` |
| `keystore not found` | Configure `keystore.properties` ou variáveis de ambiente |
| WebView não carrega HTTP | `network_security_config.xml` com `cleartextTrafficPermitted` |
| Kiosk não trava | Verifique Device Owner provisioning; use Screen Pinning como fallback |
| App fecha em background | `FOREGROUND_SERVICE` + `WakeLock` + `startForeground` |
| Erro de permissão `SYSTEM_ALERT_WINDOW` | Usuário deve conceder em Config > Apps > Acesso especial |

---

## 📄 Licença

**Proprietário — Uso interno autorizado.**

---

*Build scripts v3.4 — Dezembro 2026*