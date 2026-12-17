import '../../../superfast-wallet/index';
import { Linking } from 'react-native';
import { runPublicJournalRuntime } from './runtime';

const product = 'wallet';
const publicURI =
  /^superfast-journal-public:\/\/run\/([0-9a-f]{32})\?phase=(create|reopen|inputs)$/;
const zeroID = '0'.repeat(32);

function entryFailure(errorCode) {
  try {
    console.log(
      'SUPERFAST_JOURNAL_PUBLIC_ENTRY:' + JSON.stringify({ product, result: 'failed', errorCode }),
    );
  } catch {
    // A failing runtime does not provide successful test evidence.
  }
}

function readInitialURL() {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('INITIAL_URL')), 1500);
    Promise.resolve()
      .then(() => Linking.getInitialURL())
      .then(
        (uri) => {
          clearTimeout(timeout);
          resolve(uri);
        },
        () => {
          clearTimeout(timeout);
          reject(new Error('INITIAL_URL'));
        },
      );
  });
}

async function startPublicRun() {
  let uri = null;
  try {
    for (let attempt = 0; attempt <= 3; attempt++) {
      uri = await readInitialURL();
      if (uri !== null) break;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (uri === null) return;
    if (typeof uri !== 'string') throw new Error('INITIAL_URL');
  } catch {
    entryFailure('INITIAL_URL');
    return;
  }
  const match = publicURI.exec(uri);
  if (match === null || match[0] !== uri || match[1] === zeroID) return;
  try {
    await runPublicJournalRuntime(product, uri);
  } catch {
    entryFailure('ENTRY_RUNTIME');
  }
}

void startPublicRun().catch(() => entryFailure('ENTRY_RUNTIME'));
