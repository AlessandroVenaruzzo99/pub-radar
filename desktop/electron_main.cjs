/**
 * Optional Electron wrapper for packaging PubRadar as a native desktop window.
 * Install electron only if you want a standalone binary: `npm i -D electron`.
 */
const path = require('node:path');
const { spawn } = require('node:child_process');
const { app, BrowserWindow } = require('electron');

let serverProc = null;
const PORT = process.env.PORT || '4173';

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 880,
    title: 'PubRadar',
    backgroundColor: '#F8F7F4',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  win.loadURL(`http://127.0.0.1:${PORT}`);
}

app.whenReady().then(() => {
  const serverPath = path.join(__dirname, '..', 'server', 'local_server.mjs');
  serverProc = spawn(process.execPath, [serverPath], {
    env: { ...process.env, PORT },
    stdio: 'ignore',
  });
  setTimeout(createWindow, 900);
});

app.on('window-all-closed', () => {
  if (serverProc) serverProc.kill();
  if (process.platform !== 'darwin') app.quit();
});
