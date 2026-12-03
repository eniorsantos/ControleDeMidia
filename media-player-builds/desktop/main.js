const { app, BrowserWindow, screen, ipcMain, shell, Menu, nativeTheme } = require('electron');
const path = require('path');
const isDev = !app.isPackaged;

let mainWindow = null;
let isKioskMode = false;

// Configuração para kiosk mode e digital signage
function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;

  mainWindow = new BrowserWindow({
    width,
    height,
    fullscreen: false,
    frame: false, // Sem bordas - ideal para kiosk
    kiosk: false, // Controlado via IPC
    show: false,
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: !isDev, // Permite HTTP em dev
      allowRunningInsecureContent: isDev,
      autoplayPolicy: 'no-user-gesture-required' // Auto-play de vídeo
    },
    icon: path.join(__dirname, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png')
  });

  // Menu personalizado (apenas em dev)
  if (isDev) {
    const menu = Menu.buildFromTemplate([
      {
        label: 'MediaCast',
        submenu: [
          { role: 'reload', label: 'Recarregar' },
          { role: 'forceReload', label: 'Forçar Recarregar' },
          { role: 'toggleDevTools', label: 'DevTools' },
          { type: 'separator' },
          { role: 'quit', label: 'Sair' }
        ]
      },
      {
        label: 'Visualização',
        submenu: [
          { role: 'resetZoom', label: 'Zoom Original' },
          { role: 'zoomIn', label: 'Aumentar Zoom' },
          { role: 'zoomOut', label: 'Diminuir Zoom' },
          { type: 'separator' },
          { role: 'togglefullscreen', label: 'Tela Cheia' }
        ]
      }
    ]);
    Menu.setApplicationMenu(menu);
  } else {
    Menu.setApplicationMenu(null); // Sem menu em produção
  }

  // Carrega a aplicação
  const startUrl = isDev
    ? 'http://localhost:5174'
    : `file://${path.join(__dirname, 'dist', 'index.html')}`;

  mainWindow.loadURL(startUrl);

  // Mostra quando pronto
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (!isDev) {
      // Em produção, entra em kiosk após carregar
      mainWindow.setKiosk(true);
      isKioskMode = true;
    }
  });

  // Tratamento de erros
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    console.error('Falha ao carregar:', errorCode, errorDescription);
    if (isDev) return;
    // Retry em produção
    setTimeout(() => mainWindow.loadURL(startUrl), 5000);
  });

  // Previne navegação externa
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https:') || url.startsWith('http:')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Fecha limpo
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC handlers para controle do player
ipcMain.handle('electron:platform', () => process.platform);
ipcMain.handle('electron:version', () => app.getVersion());
ipcMain.handle('electron:is-packaged', () => app.isPackaged);

ipcMain.on('electron:kiosk', (event, enabled) => {
  if (mainWindow) {
    mainWindow.setKiosk(enabled);
    isKioskMode = enabled;
  }
});

ipcMain.on('electron:fullscreen', (event, enabled) => {
  if (mainWindow) {
    mainWindow.setFullScreen(enabled);
  }
});

ipcMain.on('electron:quit', () => {
  app.quit();
});

ipcMain.on('electron:restart', () => {
  app.relaunch();
  app.exit(0);
});

// Obter info do display para configuração de resolução
ipcMain.handle('electron:displays', () => {
  return screen.getAllDisplays().map(d => ({
    id: d.id,
    bounds: d.bounds,
    workArea: d.workArea,
    scaleFactor: d.scaleFactor,
    rotation: d.rotation,
    internal: d.internal
  }));
});

ipcMain.handle('electron:primary-display', () => {
  const d = screen.getPrimaryDisplay();
  return { bounds: d.bounds, workArea: d.workArea, scaleFactor: d.scaleFactor };
});

// Auto-start no boot (opcional)
ipcMain.handle('electron:set-auto-start', (event, enabled) => {
  app.setLoginItemSettings({
    openAtLogin: enabled,
    path: process.execPath,
    args: []
  });
  return app.getLoginItemSettings().openAtLogin;
});

// Single instance lock
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow();

    // Auto-reload em dev
    if (isDev) {
      const chokidar = require('chokidar');
      chokidar.watch([path.join(__dirname, 'main.js'), path.join(__dirname, 'preload.js')]).on('change', () => {
        app.relaunch();
        app.exit(0);
      });
    }
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (mainWindow === null) createWindow();
});

// Segurança: previne criação de novas janelas
app.on('web-contents-created', (event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});

// Tratamento de erros não capturados
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});