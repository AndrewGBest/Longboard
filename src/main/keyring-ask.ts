// Asking for the desktop keyring's password on a screen of Longboard's own,
// before the main window exists and before the engine has asked the keyring
// for anything. A locked keyring otherwise answers with a window of the
// desktop's, which a remote cannot type into (docs/DECISIONS.md, 2026-12-04).
//
// The window here is small in what it can do: one view in a session of its
// own, kept in memory only, showing the screens' page with one preload
// (src/keyring). It is gone before the browser is built.
import { app, BaseWindow, ipcMain, WebContentsView, type IpcMainEvent } from 'electron';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type BootData, type BridgeMessage, type LayerOptions } from '../shared/actions';
import { KEYRING_PASSWORD_MAX, keyringName, type KeyringAnswer, type KeyringAsk } from '../shared/keyrings';
import { typableText } from '../shared/osk';
import { playerKeyInfo } from '../shared/player-keys';
import { type DesktopKeyring } from './keyring-unlock';

const ASK_URL = 'longboard://keyring/';

export interface AskDeps {
  keyring: DesktopKeyring;
  options: Pick<LayerOptions, 'dev' | 'automation' | 'keys' | 'buttons'>;
  fullscreen: boolean;
  size?: [number, number] | undefined;
}

/**
 * Shows the screen until the keyring is open. Resolves true when it is,
 * false when the screen could not do its work and the keyring is left to ask
 * for itself. "Close Longboard" on the screen quits and never resolves.
 */
export function askForKeyring(deps: AskDeps): Promise<boolean> {
  return new Promise((resolve) => {
    const { keyring } = deps;
    const win = new BaseWindow({
      width: deps.size?.[0] ?? 1280,
      height: deps.size?.[1] ?? 720,
      useContentSize: true,
      fullscreen: deps.fullscreen,
      backgroundColor: '#0b0e13',
      autoHideMenuBar: true,
      title: app.getName(),
    });
    win.removeMenu();
    const view = new WebContentsView({
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        preload: join(__dirname, 'keyring.js'),
        partition: 'longboard-keyring',
      },
    });
    view.setBackgroundColor('#0b0e13');
    const wc = view.webContents;
    wc.session.protocol.handle('longboard', (request) =>
      request.url === ASK_URL
        ? new Response(readFileSync(join(__dirname, 'chrome.html')), {
            headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
          })
        : new Response('not found', { status: 404 }),
    );
    // The page goes nowhere and opens nothing.
    wc.on('will-navigate', (event) => event.preventDefault());
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));

    let ask: KeyringAsk = {
      kind: keyring.status.kind,
      making: keyring.status.state === 'none',
      busy: false,
      problem: null,
    };
    const show = (next: Partial<KeyringAsk>): void => {
      ask = { ...ask, ...next };
      if (!wc.isDestroyed()) wc.send('longboard:keyring-ask', ask);
    };
    const mine = (event: IpcMainEvent): boolean => event.sender === wc && event.senderFrame === wc.mainFrame;

    const onBoot = (event: IpcMainEvent): void => {
      if (!mine(event) || event.senderFrame?.url !== ASK_URL) {
        event.returnValue = null;
        return;
      }
      const boot: BootData & { ask: KeyringAsk } = {
        options: { ...deps.options, surface: 'chrome', logins: false },
        profile: null,
        ask,
      };
      event.returnValue = boot;
    };
    // The layer's messages, the few that mean something here: the on-screen keyboard's letters and keys.
    const onMessage = (event: IpcMainEvent, msg: BridgeMessage): void => {
      if (!mine(event) || !msg || typeof msg !== 'object') return;
      if (msg.kind === 'typeText') {
        const text = typableText(msg.text);
        if (text) void wc.insertText(text);
      } else if (msg.kind === 'playerKey') {
        const info = playerKeyInfo(msg.key);
        if (!info) return;
        wc.sendInputEvent({ type: 'keyDown', keyCode: info.code });
        if (info.char) wc.sendInputEvent({ type: 'char', keyCode: info.char });
        wc.sendInputEvent({ type: 'keyUp', keyCode: info.code });
      } else if (msg.kind === 'exit') app.quit();
    };
    let done = false;
    const finish = (opened: boolean): void => {
      if (done) return;
      done = true;
      ipcMain.off('longboard:boot', onBoot);
      ipcMain.off('longboard:msg', onMessage);
      ipcMain.off('longboard:keyring', onAnswer);
      win.off('closed', onClosed);
      // The browser's window is made at once after this; this one goes when that is up, so the screen never shows the desktop between.
      setTimeout(() => {
        if (!wc.isDestroyed()) wc.close();
        if (!win.isDestroyed()) win.destroy();
      }, 1500);
      resolve(opened);
    };
    const onAnswer = (event: IpcMainEvent, msg: KeyringAnswer): void => {
      if (!mine(event) || !msg || typeof msg !== 'object' || ask.busy) return;
      if (msg.kind === 'quit') return app.quit();
      if (msg.kind !== 'password' || typeof msg.password !== 'string' || msg.password.length > KEYRING_PASSWORD_MAX)
        return;
      show({ busy: true, problem: null });
      void keyring.open(msg.password).then((result) => {
        if (result === 'ok') return finish(true);
        const name = keyringName(ask.kind);
        show({
          busy: false,
          problem:
            result === 'wrong'
              ? `That is not ${name}'s password. Nothing was changed; try again.`
              : `${name} could not be ${ask.making ? 'made' : 'opened'} from here. Try again, or close ${app.getName()} and open it from the desktop.`,
        });
      });
    };
    // The window closed by the desktop (Alt+F4, a task switcher): the person wants out.
    const onClosed = (): void => app.quit();
    ipcMain.on('longboard:boot', onBoot);
    ipcMain.on('longboard:msg', onMessage);
    ipcMain.on('longboard:keyring', onAnswer);
    win.on('closed', onClosed);
    win.on('focus', () => !wc.isDestroyed() && (wc.focus(), wc.send('longboard:front', true)));
    win.on('blur', () => !wc.isDestroyed() && wc.send('longboard:front', false));
    wc.on('render-process-gone', () => finish(false));
    wc.on('did-fail-load', () => finish(false));

    const fit = (): void => {
      const [w, h] = win.getContentSize();
      view.setBounds({ x: 0, y: 0, width: w ?? 1280, height: h ?? 720 });
    };
    win.contentView.addChildView(view);
    fit();
    win.on('resize', fit);
    void wc.loadURL(ASK_URL).then(
      () => !wc.isDestroyed() && wc.focus(),
      () => finish(false),
    );
  });
}
