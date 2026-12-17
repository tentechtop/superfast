/// <reference path="../../renderer/preload.d.ts" />

import path from 'path';
import { EventEmitter } from 'events';
import { allowSuperfastIPC, TrustedExtensionKind } from '@/isomorphic/superfast-ipc';
import Electron, { ipcMain } from 'electron';

ipcMain.setMaxListeners(Infinity);

const internalEvents = new EventEmitter();
internalEvents.setMaxListeners(Infinity);
const trustedPaths = new Map<string, TrustedExtensionKind>();
export function trustSuperfastExtension(directory: string, kind: TrustedExtensionKind) {
  trustedPaths.set(path.resolve(directory).toLowerCase(), kind);
}
function isAllowedSender(eventName: string, evt: Electron.IpcMainInvokeEvent) {
  const frame = evt.senderFrame;
  let extensionKind: TrustedExtensionKind | undefined;
  try {
    const url = new URL(frame?.url || '');
    if (url.protocol === 'chrome-extension:') {
      const ext = evt.sender.session.getExtension(url.hostname);
      if (ext) extensionKind = trustedPaths.get(path.resolve(ext.path).toLowerCase());
    }
  } catch { /* Invalid or unknown origin is denied by the policy. */ }
  return allowSuperfastIPC({ channel: eventName, url: frame?.url || '',
    mainFrame: !!frame && frame === evt.sender.mainFrame,
    dapp: !!(evt.sender as any).$isWebviewTab, extensionKind,
    background: evt.sender.getType() === 'backgroundPage' });
}

export function onIpcMainEvent<T extends IChannelsKey = IChannelsKey>(
  eventName: T,
  handler: (
    event: Electron.IpcMainEvent & {
      reply: {
        (eventName: T, response: ChannelMessagePayload[T]['response'][0]): any;
        <T2 extends MainInternals>(
          eventName: T2,
          response: MainInternalsMessagePayload[T2]
        ): any;
      };
    },
    ...args: ChannelMessagePayload[T]['send']
  ) => any
) {
  const wrappedHandler = (evt: Electron.IpcMainEvent, ...args: any[]) => {
    if (!isAllowedSender(eventName, evt)) return;

    // @ts-expect-error
    return handler(evt, ...args);
  };
  ipcMain.on(eventName, wrappedHandler as any);

  // dispose
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;

    return ipcMain.off(eventName, wrappedHandler as any);
  };

  dispose.handler = handler;

  return dispose;
}

export function onIpcMainSyncEvent<T extends ISendSyncKey = ISendSyncKey>(
  eventName: T,
  handler: (
    // disable reply for calling to `ipcRenderer.sendSync`
    event: IpcMainSendSyncEvent<ChannelSendSyncPayload[T]['returnValue']>,
    ...args: ChannelSendSyncPayload[T]['send']
  ) => any
) {
  const wrappedHandler = (evt: Electron.IpcMainEvent, ...args: any[]) => {
    if (!isAllowedSender(eventName, evt)) return;

    // @ts-expect-error
    return handler(evt, ...args);
  };
  ipcMain.on(eventName, wrappedHandler as any);

  // dispose
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    return ipcMain.off(eventName, wrappedHandler as any);
  };

  dispose.handler = handler;

  return dispose;
}

export function emitIpcMainEvent<T extends MainInternals = MainInternals>(
  eventName: T,
  ...args: MainInternalsMessagePayload[T]['send']
) {
  internalEvents.emit(eventName, ...args);
}

export function onIpcMainInternalEvent<T extends MainInternals = MainInternals>(
  eventName: T,
  handler: (...args: MainInternalsMessagePayload[T]['send']) => any
) {
  internalEvents.on(eventName, handler as any);

  // dispose
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    return internalEvents.off(eventName, handler as any);
  };

  dispose.handler = handler;

  return dispose;
}

export function onceIpcMainInternalEvent<
  T extends MainInternals = MainInternals
>(
  eventName: T,
  handler: (...args: MainInternalsMessagePayload[T]['send']) => any
) {
  internalEvents.once(eventName, handler as any);
}

export function sendToWebContents<T extends IPushEvents = IPushEvents>(
  webContents: Electron.WebContents | null | undefined,
  eventName: T & string,
  payload: M2RChanneMessagePayload[T] extends void
    ? null
    : M2RChanneMessagePayload[T]
) {
  webContents?.send(eventName, payload);
}

/**
 * @description you cannot repeat register handler for the same event
 */
export function handleIpcMainInvoke<T extends IInvokesKey = IInvokesKey>(
  eventName: T,
  handler: (
    event: Electron.IpcMainEvent,
    ...args: GetInvokeMethodParams<T>
  ) => ItOrItsPromise<GetInvokeMethodResponse<T>>
) {
  const wrappedHandler = (evt: Electron.IpcMainInvokeEvent, ...args: any[]) => {
    if (!isAllowedSender(eventName, evt)) throw new Error('Untrusted IPC sender');

    // @ts-expect-error
    return handler(evt, ...args);
  };
  ipcMain.handle(eventName, wrappedHandler);

  // dispose
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    return ipcMain.off(eventName, wrappedHandler);
  };

  dispose.handler = handler;

  return dispose;
}
