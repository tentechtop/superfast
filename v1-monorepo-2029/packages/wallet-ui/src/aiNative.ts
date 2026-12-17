/** Android system API-credential and no-redirect HTTP bridge. No wallet keys. */
import { NativeModules } from 'react-native';
import {
  AiClientError,
  safeAiError,
  validateAiConfig,
  type AiConfig,
  type AiErrorCode,
  type AiHttpRequest,
  type AiTransport,
} from './aiClient';
interface Access {
  readConfig(): Promise<string | null>;
  writeConfig(json: string): Promise<void>;
  clearConfig(): Promise<void>;
  request(input: AiHttpRequest): Promise<{ status: number; body: string }>;
  cancel(id: number): void;
}
let nextID = 1;
export function allocateAiRequestId(): number {
  if (nextID > 2147483647) throw new AiClientError('UNAVAILABLE');
  return nextID++;
}
function access(): Access {
  const a = NativeModules.SuperfastAiAccess as Access | undefined;
  if (
    !a ||
    typeof a.readConfig !== 'function' ||
    typeof a.writeConfig !== 'function' ||
    typeof a.clearConfig !== 'function' ||
    typeof a.request !== 'function' ||
    typeof a.cancel !== 'function'
  )
    throw new AiClientError('UNAVAILABLE');
  return a;
}
function translate(error: unknown): never {
  if (error instanceof AiClientError) throw safeAiError(error, 'UNAVAILABLE');
  let code: unknown;
  try {
    if (error && typeof error === 'object') {
      const d = Object.getOwnPropertyDescriptor(error, 'code');
      if (d && Object.hasOwn(d, 'value')) code = d.value as unknown;
    }
  } catch {
    code = undefined;
  }
  const fixed: Record<string, AiErrorCode> = {
    AI_CONFIG: 'CONFIG',
    AI_NETWORK: 'NETWORK',
    AI_TIMEOUT: 'TIMEOUT',
    AI_CANCELLED: 'CANCELLED',
    AI_RESPONSE_LIMIT: 'RESPONSE_LIMIT',
    AI_RESPONSE: 'RESPONSE',
    AI_MEMORY: 'MEMORY',
    AI_UNAVAILABLE: 'UNAVAILABLE',
    AI_STORAGE: 'UNAVAILABLE',
    AI_BUSY: 'UNAVAILABLE',
  };
  throw new AiClientError(
    typeof code === 'string' && Object.hasOwn(fixed, code) ? fixed[code]! : 'UNAVAILABLE',
  );
}
export async function readAiConfig(): Promise<AiConfig | null> {
  try {
    const text = await access().readConfig();
    if (text === null) return null;
    if (typeof text !== 'string' || text.length > 32768) throw new AiClientError('CONFIG');
    return validateAiConfig(JSON.parse(text) as AiConfig);
  } catch (e) {
    translate(e);
  }
}
export async function writeAiConfig(config: AiConfig): Promise<void> {
  try {
    await access().writeConfig(JSON.stringify(validateAiConfig(config)));
  } catch (e) {
    translate(e);
  }
}
export async function clearAiConfig(): Promise<void> {
  try {
    await access().clearConfig();
  } catch (e) {
    translate(e);
  }
}
export const aiNativeTransport: AiTransport = Object.freeze({
  async request(input: AiHttpRequest) {
    try {
      return await access().request(input);
    } catch (e) {
      translate(e);
    }
  },
  cancel(id: number) {
    try {
      access().cancel(id);
    } catch {
      /* Local operation epoch still prevents a late response from being displayed. */
    }
  },
});
