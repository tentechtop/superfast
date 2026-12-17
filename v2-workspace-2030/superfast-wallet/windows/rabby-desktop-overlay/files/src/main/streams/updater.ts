import { handleIpcMainInvoke, onIpcMainEvent } from '../utils/ipcMainEvents';
const disabled = 'Automatic updates are not configured for superfast Wallet';
onIpcMainEvent('check-if-new-release', (event, reqid) => {
  event.reply('check-if-new-release', { reqid, hasNewRelease: false, needAlertUpgrade: false, releaseVersion: null, releaseNote: disabled });
});
handleIpcMainInvoke('check-download-availble', async () => ({ error: disabled, isValid: false, downloadURL: '' }));
handleIpcMainInvoke('get-release-note', async () => ({ error: disabled, result: '' }));
handleIpcMainInvoke('verify-update-package', async () => ({ error: disabled, isValid: false }));
onIpcMainEvent('start-download', (event, reqid) => {
 event.reply('download-release-progress-updated', { originReqId: reqid, download: { progress: null, isEnd: true, downloadFailed: true } });
});
onIpcMainEvent('quit-and-upgrade', (event, reqid) => { event.reply('quit-and-upgrade', { reqid }); });
