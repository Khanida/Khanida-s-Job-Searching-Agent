const { app, BrowserWindow, dialog, shell } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');

let serverProcess;
let mainWindow;
let serverUrl;
let quitting = false;

function startBackend() {
  return new Promise((resolve, reject) => {
    const appRoot = app.getAppPath();
    const serverEntry = path.join(appRoot, 'dist-server', 'server.mjs');
    serverProcess = spawn(process.execPath, [serverEntry], {
      cwd: process.resourcesPath,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        NODE_ENV: 'production',
        DESKTOP_MODE: 'true',
        HOST: '127.0.0.1',
        PORT: '0',
        APP_ROOT: appRoot,
        JOB_AGENT_DATA_DIR: app.getPath('userData'),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let output = '';
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('The local Job Agent server did not start within 25 seconds.'));
      }
    }, 25000);

    serverProcess.stdout.on('data', (chunk) => {
      output += chunk.toString();
      const match = output.match(/DESKTOP_SERVER_READY:(\d+)/);
      if (match && !settled) {
        settled = true;
        clearTimeout(timeout);
        resolve(Number(match[1]));
      }
      if (output.length > 4000) output = output.slice(-2000);
    });

    serverProcess.stderr.on('data', (chunk) => {
      console.error('[Job Agent server]', chunk.toString());
    });

    serverProcess.once('error', (error) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        reject(error);
      }
    });

    serverProcess.once('exit', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        reject(new Error(`The local Job Agent server exited before starting (code ${code}).`));
      } else if (!quitting) {
        dialog.showErrorBox('Job Agent stopped', 'The local server stopped unexpectedly. Reopen Job Agent to try again.');
      }
    });
  });
}

async function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 980,
    minHeight: 680,
    show: false,
    backgroundColor: '#0b1020',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    let isLocalOrigin = false;
    try {
      isLocalOrigin = Boolean(serverUrl) && new URL(url).origin === new URL(serverUrl).origin;
    } catch {}
    if (!isLocalOrigin) {
      event.preventDefault();
      if (url.startsWith('https://') || url.startsWith('http://')) shell.openExternal(url);
    }
  });

  await mainWindow.loadURL(serverUrl);
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  try {
    const port = await startBackend();
    serverUrl = `http://127.0.0.1:${port}`;
    await createMainWindow();
  } catch (error) {
    dialog.showErrorBox(
      'Could not start Job Agent',
      error instanceof Error ? error.message : String(error)
    );
    app.quit();
  }

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0 && serverUrl) {
      await createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  quitting = true;
  if (serverProcess && !serverProcess.killed) serverProcess.kill();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
