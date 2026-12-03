# 🖥️ MediaCast Player Desktop — Electron Build

Build para **Windows** (`.exe` NSIS + Portable) e **Linux** (AppImage + `.deb`).

## 🚀 Quick Start

```bash
cd media-player-builds/desktop
npm install
npm run dev          # Desenvolvimento com hot-reload
npm run build:win    # Build Windows
npm run build:linux  # Build Linux
```

## 📁 Estrutura

```
desktop/
├── package.json          # Config Electron + electron-builder
├── main.js               # Processo principal (main process)
├── preload.js            # Preload script (IPC seguro)
├── vite.config.js        # Vite config (base: './')
├── index.html            # Entry HTML
├── src/                  # Source React (copiado do media-player-app)
│   ├── main.jsx          # Entry point com Electron detection
│   ├── media-player-app.jsx  # App principal (~3500 linhas)
│   └── electron-integration.js # Bridge Electron APIs
├── build/                # Recursos de build
│   ├── icon.svg          # Ícone fonte (SVG)
│   ├── generate-icons.js # Script gera PNGs
│   └── installer.nsh     # NSIS custom script (Windows)
└── dist/                 # Output Vite build (gitignored)
```

## 🔧 Configurações Principais

### package.json — electron-builder
```json
{
  "build": {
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
    }
  }
}
```

### main.js — Recursos
- **Kiosk Mode**: `mainWindow.setKiosk(true)` automático em produção
- **Frameless**: `frame: false` para tela cheia real
- **Auto-play**: `autoplayPolicy: 'no-user-gesture-required'`
- **Single Instance**: `app.requestSingleInstanceLock()`
- **IPC Handlers**: kiosk, fullscreen, displays, auto-start, quit/restart
- **Security**: `contextIsolation: true`, `sandbox: true`, `webSecurity: !isDev`

### preload.js — APIs Expostas
```javascript
window.electronAPI = {
  platform: () => 'win32'|'linux',
  version: () => '3.4.0',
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

## 🎨 Ícones

### Gerar PNGs (Linux)
```bash
cd build
npm install sharp
node generate-icons.js
# Gera: icon-16.png ... icon-512.png, icon.png, icon-512.png
```

### Gerar .ico (Windows)
```bash
# ImageMagick
magick convert icon.svg -define icon:auto-resize=256,128,64,48,32,16 icon.ico

# Ou online: https://convertio.co/svg-ico/
```

### Estrutura necessária
```
build/
├── icon.ico          # Windows (múltiplos tamanhos)
├── icon.png          # Linux 256x256
├── icon-512.png      # AppImage
└── icon.svg          # Fonte
```

## 🏗️ Build Process

### Windows
```bash
npm run build:win
# 1. vite build → dist/
# 2. electron-builder --win
#    - Compila NSIS installer (build/installer.nsh)
#    - Gera portable.exe
# Saída: dist-electron/
#   MediaCast Player Setup 3.4.0.exe
#   MediaCast-Player-3.4.0-portable.exe
```

### Linux
```bash
npm run build:linux
# 1. vite build → dist/
# 2. electron-builder --linux
#    - AppImage (run anywhere)
#    - .deb (Debian/Ubuntu/Mint)
# Saída: dist-electron/
#   MediaCast-Player-3.4.0.AppImage
#   mediacast-player_3.4.0_amd64.deb
```

## 🪟 Windows — NSIS Installer Features

O `build/installer.nsh` adiciona:
- ✅ Página customizada: protocolo `mediacast://` + auto-start
- ✅ Registro de protocolo `mediacast://` (abre player via link)
- ✅ Auto-start no boot (registro `HKLM\...\Run`)
- ✅ Regra de firewall para comunicação local
- ✅ Atalhos Desktop + Menu Iniciar
- ✅ Desinstalação limpa (remove protocolo, auto-start, firewall)

### Assinatura de Código (Produção)
```bash
# Variáveis de ambiente
export CSC_LINK=/path/to/cert.p12
export CSC_KEY_PASSWORD=senha_do_certificado

npm run build:win
# electron-builder assina automaticamente
```

## 🐧 Linux — AppImage + .deb

### Dependências de Build
```bash
# Ubuntu/Debian
sudo apt install build-essential libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev

# Fedora
sudo dnf install webkit2gtk4.1-devel gtk3-devel libappindicator-gtk3-devel
```

### AppImage
- Executável único, roda em qualquer distro
- `chmod +x MediaCast-Player-3.4.0.AppImage && ./MediaCast-Player-3.4.0.AppImage`
- Requer `libfuse2` no sistema alvo

### .deb
- Instala via `sudo dpkg -i mediacast-player_3.4.0_amd64.deb`
- Entrada no menu de aplicações
- Dependências declaradas no control file

## 🔌 Integração com Player App

### Detecção de Electron
```javascript
// Em media-player-app.jsx ou componente
const isElectron = window.electronAPI !== undefined;
const isPackaged = await window.electronAPI?.isPackaged();
```

### Kiosk Mode Toggle
```javascript
// Tecla K ou botão UI
const toggleKiosk = async () => {
  const enabled = !isKioskMode;
  await window.electronAPI.setKiosk(enabled);
  setIsKioskMode(enabled);
};
```

### Resolução Customizada (Display Info)
```javascript
// Para Settings → Resolução Personalizada
const displays = await window.electronAPI.getDisplays();
const primary = await window.electronAPI.getPrimaryDisplay();
// primary.workArea = { width, height } → usa para customWidth/customHeight
```

### Auto-start
```javascript
// Settings → Opções Avançadas
const enableAutoStart = async () => {
  const result = await window.electronAPI.setAutoStart(true);
  // Salva no registro (Windows) / systemd user (Linux)
};
```

## 🧪 Testes

### Smoke Test (Windows)
```powershell
# 1. Instala
.\MediaCast Player Setup 3.4.0.exe /S
# 2. Verifica registro protocolo
reg query HKCR\mediacast
# 3. Verifica auto-start
reg query HKLM\Software\Microsoft\Windows\CurrentVersion\Run /v "MediaCast Player"
# 4. Executa
"C:\Program Files\MediaCast Player\MediaCast Player.exe"
# 5. Testa kiosk: tecla K
# 6. Testa protocolo: start mediacast://playlist/minha-playlist
```

### Smoke Test (Linux)
```bash
# AppImage
chmod +x MediaCast-Player-3.4.0.AppImage
./MediaCast-Player-3.4.0.AppImage

# .deb
sudo dpkg -i mediacast-player_3.4.0_amd64.deb
mediacast-player  # via terminal ou menu
```

## 🐛 Problemas Conhecidos

| Issue | Workaround |
|-------|------------|
| Linux: janela branca em dev | `webSecurity: false` no `main.js` |
| Windows: Defender bloqueia instalador | Assine com certificado EV |
| Linux: AppImage não executa | `sudo apt install libfuse2` |
| Kiosk não sai com Esc | Implementar `ipcMain.on('electron:kiosk', false)` no menu |
| Múltiplas instâncias | `app.requestSingleInstanceLock()` já previne |

## 📦 Distribuição

### Windows
- **Instalador NSIS**: Para usuários finais (com auto-start, protocolo)
- **Portable**: Para pendrives, testes, ambientes restritos

### Linux
- **AppImage**: Distribuição universal (recomendado)
- **.deb**: Repositórios Debian/Ubuntu internos

### Auto-updater (Futuro)
```javascript
// main.js - adicionar
const { autoUpdater } = require('electron-updater');
autoUpdater.checkForUpdatesAndNotify();
```
Requer servidor de updates (GitHub Releases, S3, etc.)

---

## 📄 Licença

**Proprietário — Uso interno autorizado.**