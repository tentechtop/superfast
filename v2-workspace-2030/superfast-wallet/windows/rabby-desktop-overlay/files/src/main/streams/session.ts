import fs from 'fs';
import path from 'path';

import { app, protocol, session, shell } from 'electron';
import { firstValueFrom } from 'rxjs';
import { ElectronChromeExtensions } from '@rabby-wallet/electron-chrome-extensions';
import * as Sentry from '@sentry/electron/main';

import { isRabbyXPage } from '@/isomorphic/url';
import { trimWebContentsUserAgent } from '@/isomorphic/string';
import {
  IS_RUNTIME_PRODUCTION,
  PROTOCOL_ENS,
  PROTOCOL_IPFS,
  PROTOCOL_LOCALFS,
  RABBY_INTERNAL_PROTOCOL,
} from '../../isomorphic/constants';
import { getAssetPath, getShellPageUrl, preloadPath } from '../utils/app';
import { getBindLog } from '../utils/log';
import { fromMainSubject, valueToMainSubject } from './_init';
import {
  createWindow,
  findByWindowId,
  getWindowFromBrowserWindow,
  getTabbedWindowFromWebContents,
  removeWindowRecord,
  createRabbyxNotificationWindow,
} from './tabbedBrowserWindow';
import { firstEl } from '../../isomorphic/array';
import {
  getRabbyExtId,
  getSessionInsts,
  getWebuiExtId,
} from '../utils/stream-helpers';
import { checkOpenAction } from '../utils/tabs';
import { getWindowFromWebContents, switchToBrowserTab } from '../utils/browser';
import { rewriteSessionWebRequestHeaders } from '../utils/webRequest';
import { checkProxyViaBrowserView, setSessionProxy } from '../utils/appNetwork';
import {
  getFullAppProxyConf,
  getMainWindowDappViewZoomPercent,
  isEnableServeDappByHttp,
} from '../store/desktopApp';
import {
  createHardwareConnectPageWindow,
  stopOpenConnectHardwareWindow,
} from '../utils/hardwareConnect';
import { getBlockchainExplorers } from '../store/dynamicConfig';
import { appInterpretors, registerSessionProtocol } from '../utils/protocol';
import {
  trustSuperfastExtension,
  emitIpcMainEvent,
  onIpcMainInternalEvent,
} from '../utils/ipcMainEvents';
import { safeOpenExternalURL } from '../utils/security';

const sesLog = getBindLog('session', 'bgGrey');

const manifestExists = async (dirPath: string) => {
  if (!dirPath) return false;
  const manifestPath = path.join(dirPath, 'manifest.json');
  try {
    return fs.statSync(manifestPath).isFile();
  } catch {
    return false;
  }
};

async function loadExtensions(sess: Electron.Session, extensionsPath: string) {
  // Only the source-built, compatible desktop extension is loaded.
  const extPath = path.join(extensionsPath, 'rabby');
  if (!await manifestExists(extPath)) throw new Error('Build and stage the local superfast RabbyX extension first');
  const manifest = JSON.parse(fs.readFileSync(path.join(extPath, 'manifest.json'), 'utf8'));
  const manifestName = /^__MSG_/.test(manifest.name)
    ? JSON.parse(fs.readFileSync(path.join(extPath, '_locales', manifest.default_locale, 'messages.json'), 'utf8'))[manifest.name.slice(6, -2)]?.message
    : manifest.name;
  if (!/^superfast\b/i.test(manifestName) || !(manifest.background?.scripts || manifest.background?.page === 'background.html') || manifest.manifest_version !== 2) {
    throw new Error('A compatible branded desktop background-page extension is required');
  }
  trustSuperfastExtension(extPath, 'wallet');
  const ext = await sess.loadExtension(extPath, { allowFileAccess: true });
  valueToMainSubject('rabbyExtensionLoaded', ext);
  const extensions = [ext];

  return extensions;
}

export async function defaultSessionReadyThen() {
  return firstValueFrom(fromMainSubject('sessionReady'));
}

async function checkProxyValidOnBootstrap() {
  const appProxyConf = await getFullAppProxyConf();

  if (appProxyConf.proxyType === 'none') {
    return {
      shouldApplyProxyOnBoot: false,
      appProxyConf,
    };
  }

  checkProxyViaBrowserView('https://google.com', appProxyConf).then(
    (result) => {
      if (!IS_RUNTIME_PRODUCTION) {
        sesLog(`[checkProxyValidOnBootstrap] valid: ${result.valid}`);
      }
    }
  );

  return {
    shouldApplyProxyOnBoot: true,
    appProxyConf,
  };
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: RABBY_INTERNAL_PROTOCOL.slice(0, -1),
    privileges: { standard: true, supportFetchAPI: true, stream: true },
  },
  {
    scheme: PROTOCOL_IPFS.slice(0, -1),
    privileges: { standard: true, supportFetchAPI: true },
  },
  {
    scheme: PROTOCOL_ENS.slice(0, -1),
    privileges: { standard: true, supportFetchAPI: true },
  },
  {
    scheme: PROTOCOL_LOCALFS.slice(0, -1),
    privileges: { standard: true, supportFetchAPI: true },
  },
  // {
  //   scheme: 'file:'.slice(0, -1),
  //   privileges: { standard: true, corsEnabled: false, allowServiceWorkers: true, supportFetchAPI: true },
  // },
]);

firstValueFrom(fromMainSubject('userAppReady')).then(async () => {
  // sub.unsubscribe();
  const mainSession = session.defaultSession;

  const dappSafeViewSession = session.fromPartition('dappSafeView');
  const checkingViewSession = session.fromPartition('checkingView');
  const checkingProxySession = session.fromPartition('checkingProxy');

  const allSessions = {
    mainSession,
    dappSafeViewSession,
    checkingViewSession,
    checkingProxySession,
  };

  valueToMainSubject('sessionReady', allSessions);
  Object.entries(allSessions).forEach(([name, sess]) => {
    // Remove Electron to closer emulate Chrome's UA
    const userAgent = trimWebContentsUserAgent(sess.getUserAgent());
    sess.setUserAgent(userAgent);

    rewriteSessionWebRequestHeaders(sess, name as keyof IAppSession);
  });

  registerSessionProtocol(
    [
      { session: mainSession, name: 'mainSession' },
      {
        session: checkingProxySession,
        name: 'checkingProxySession',
      },
      {
        session: checkingViewSession,
        name: 'checkingViewSession',
      },
    ],
    appInterpretors['superfast-internal:']
  );
  registerSessionProtocol(
    [
      { session: mainSession, name: 'mainSession' },
      {
        session: checkingProxySession,
        name: 'checkingProxySession',
      },
      {
        session: checkingViewSession,
        name: 'checkingViewSession',
      },
    ],
    appInterpretors['superfast-ipfs:']
  );
  registerSessionProtocol(
    [
      {
        session: checkingViewSession,
        name: 'checkingViewSession',
      },
    ],
    appInterpretors['superfast-ens:']
  );
  registerSessionProtocol(
    [
      { session: mainSession, name: 'mainSession' },
      {
        session: checkingProxySession,
        name: 'checkingProxySession',
      },
      {
        session: checkingViewSession,
        name: 'checkingViewSession',
      },
    ],
    appInterpretors['superfast-fs:']
  );

  emitIpcMainEvent('__internal_main:app:enable-ipfs-support', true);

  app.userAgentFallback = trimWebContentsUserAgent(mainSession.getUserAgent());

  // must after sessionReady
  const result = await checkProxyValidOnBootstrap();

  const realProxy = { ...result.appProxyConf, applied: false };

  if (result.shouldApplyProxyOnBoot) {
    setSessionProxy(mainSession, realProxy);
    setSessionProxy(dappSafeViewSession, realProxy);
    setSessionProxy(checkingViewSession, realProxy);

    realProxy.applied = true;

    sesLog(`[bootstrap] proxy config applied.`);
  } else if (result.appProxyConf.proxyType !== 'none') {
    sesLog(`[bootstrap] proxy config NOT applied.`);
  } else {
    sesLog(`[bootstrap] no proxy config.`);
  }

  valueToMainSubject('appRuntimeProxyConf', realProxy);

  mainSession.setPreloads([preloadPath]);

  // @notice: make sure all customized plugins loaded after ElectronChromeExtensions initialized
  const chromeExtensions = new ElectronChromeExtensions({
    session: mainSession,

    preloadPath,

    createTab: async (details, ctx) => {
      const win =
        typeof details.windowId === 'number' &&
        findByWindowId(details.windowId);

      if (!win) {
        const errMsg = `Unable to find windowId=${details.windowId}`;
        const err = new Error(errMsg);
        if (!IS_RUNTIME_PRODUCTION) throw err;

        // allow error in production, just
        Sentry.captureException(err);
        console.error(errMsg);
        return;
      }

      const { sender } = ctx.event;
      const fromWc = sender.hostWebContents || sender;
      const fromWindow = getWindowFromWebContents(ctx.event.sender);

      const fromURL = fromWc.getURL();
      const rabbyExtId = await getRabbyExtId();

      const actionInfo = checkOpenAction(win.tabs, {
        fromUrl: fromURL || '',
        toUrl: details.url || '',
        fromSameWindow: fromWindow === win.window,
        rabbyExtId,
        blockchainExplorers: getBlockchainExplorers(),
      });

      switch (actionInfo.action) {
        case 'open-hardware-connect': {
          const stopResult = stopOpenConnectHardwareWindow(actionInfo);

          if (stopResult.stopped) {
            stopResult.nextFunc?.();
            return false;
          }

          const { window, tab, asyncDestroyWindowIfNeed } =
            await createHardwareConnectPageWindow(
              actionInfo.pageURL,
              actionInfo
            );

          asyncDestroyWindowIfNeed?.();

          return [tab.tabWebContents, window];
        }
        case 'activate-tab': {
          switchToBrowserTab(actionInfo.tabId, win);

          // TODO: make sure actionInfo.openedTab existed
          return [
            actionInfo.openedTab!.tabWebContents!,
            actionInfo.openedTab!.window!,
          ];
        }
        case 'open-external': {
          safeOpenExternalURL(actionInfo.externalUrl);
          return false;
        }
        case 'deny': {
          return false;
        }
        default: {
          const tab = await win.createTab({
            topbarStacks: {
              navigation: win.getMeta().hasNavigationBar,
            },
            initDetails: details,
            dappZoomPercent: getMainWindowDappViewZoomPercent(),
          });

          if (details.url) tab.loadURL(details.url);
          else if (!IS_RUNTIME_PRODUCTION) {
            // for open new tab
            getWebuiExtId().then((webuiExtensionId) => {
              tab.loadURL(getShellPageUrl('debug-new-tab', webuiExtensionId));
            });
          }

          if (typeof details.active === 'boolean' ? details.active : true)
            win.tabs.select(tab.tabId);

          return [
            tab.tabWebContents as Electron.WebContents,
            tab.window,
          ] as any;
        }
      }
    },

    assignTabDetails: (details, tab) => {
      if (!details.url) {
        const window = findByWindowId(details.windowId);
        const foundTab = window?.tabs.get(tab.id);
        details.url = foundTab?.getInitialUrl() || '';
        if (foundTab && foundTab.tabWebContents) {
          details.status = foundTab.tabWebContents.isLoading()
            ? 'loading'
            : 'complete';
        }
      }
    },

    getTabbedBrowserWindowBehavior: (ctx) => {
      const tabbedWin = getWindowFromBrowserWindow(ctx.window);

      return {
        keepRefWindowOnAllTabsClosed: !!tabbedWin?.isMainWindow(),
      };
    },

    selectTab: (tab, browserWindow) => {
      const win = getWindowFromBrowserWindow(browserWindow);
      win?.tabs.select(tab.id);
    },
    removeTab: (tab, browserWindow) => {
      const win = getWindowFromBrowserWindow(browserWindow);
      win?.tabs.remove(tab.id);
    },

    windowsGetCurrent: async (currentWin, { lastFocusedWindow, event }) => {
      if (!currentWin) {
        return (
          getTabbedWindowFromWebContents(event.sender)?.window ||
          lastFocusedWindow
        );
      }

      return currentWin;
    },

    createWindow: async (details, ctx) => {
      const inputUrl = firstEl(details.url || '');
      const tabUrl =
        inputUrl || getShellPageUrl('debug-new-tab', await getWebuiExtId());

      const rabbyExtId = await getRabbyExtId();
      const isNotification = isRabbyXPage(inputUrl, rabbyExtId, 'notification');

      if (isNotification) {
        return createRabbyxNotificationWindow({
          url: tabUrl,
          width: details.width,
          height: details.height,
        });
      }

      const win = await createWindow({
        defaultTabUrl: tabUrl,
        windowType: details.type,
        window: {
          width: details.width,
          height: details.height,
          type: details.type,
        },
      });
      return win.window;
    },
    removeWindow: async (browserWindow) => {
      removeWindowRecord(browserWindow).then((tabbedWin) =>
        tabbedWin?.destroy()
      );
    },
  });

  trustSuperfastExtension(getAssetPath('desktop_shell'), 'shell');
  const webuiExtension = await mainSession.loadExtension(
    getAssetPath('desktop_shell'),
    { allowFileAccess: true }
  );
  valueToMainSubject('webuiExtensionReady', webuiExtension);

  await loadExtensions(mainSession!, getAssetPath('chrome_exts'));

  valueToMainSubject('electronChromeExtensionsReady', chromeExtensions);
});

let ipfsSupported = false;
onIpcMainInternalEvent(
  '__internal_main:app:enable-ipfs-support',
  async (enabled) => {
    if (!isEnableServeDappByHttp()) return;

    if (ipfsSupported) return;
    ipfsSupported = true;

    const { mainSession } = await getSessionInsts();

    registerSessionProtocol(
      { session: mainSession, name: 'mainSession' },
      appInterpretors['http:']
    );

    // mainSession.protocol.uninterceptProtocol('http');
  }
);
