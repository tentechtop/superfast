import { parseRuntimeStatus } from './schema';
import type { RuntimeStatus } from './generated/runtime';

export type { RuntimeStatus } from './generated/runtime';
export { parseRuntimeStatus } from './schema';

export type ClientErrorCode =
  'INVALID_ENDPOINT' | 'TIMEOUT' | 'CANCELLED' | 'UNAVAILABLE' | 'HTTP_ERROR' | 'INVALID_RESPONSE';
export class NodeClientError extends Error {
  constructor(
    public readonly code: ClientErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'NodeClientError';
  }
}

export function normalizeEndpoint(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new NodeClientError('INVALID_ENDPOINT', '请输入完整的节点地址');
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== '/' && url.pathname !== '')
  )
    throw new NodeClientError('INVALID_ENDPOINT', '节点地址不能包含凭证、路径或查询参数');
  const loopback =
    url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
    throw new NodeClientError('INVALID_ENDPOINT', '远程节点需要 HTTPS，本机可使用 HTTP');
  return url.origin;
}

export async function getRuntimeStatus(
  endpoint: string,
  options: { signal?: AbortSignal; timeoutMs?: number; fetch?: typeof fetch } = {},
): Promise<RuntimeStatus> {
  const origin = normalizeEndpoint(endpoint);
  const timeoutMs = options.timeoutMs ?? 5000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000)
    throw new NodeClientError('INVALID_ENDPOINT', '请求超时配置无效');
  const controller = new AbortController();
  let timedOut = false;
  const cancel = () => controller.abort();
  if (options.signal?.aborted) throw new NodeClientError('CANCELLED', '已取消连接');
  options.signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const response = await (options.fetch ?? fetch)(`${origin}/v1/runtime`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      redirect: 'error',
    });
    if (controller.signal.aborted) throw new Error('aborted');
    if (!response.ok) throw new NodeClientError('HTTP_ERROR', `节点返回 HTTP ${response.status}`);
    if (!(response.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json'))
      throw new NodeClientError('INVALID_RESPONSE', '节点返回格式不兼容');
    const declaredSize = response.headers.get('content-length');
    if (declaredSize && (!/^\d+$/.test(declaredSize) || Number(declaredSize) > 65536))
      throw new NodeClientError('INVALID_RESPONSE', '节点响应超出大小限制');
    const body = await response.text();
    if (controller.signal.aborted) throw new Error('aborted');
    if (body.length > 65536) throw new NodeClientError('INVALID_RESPONSE', '节点响应超出大小限制');
    try {
      return parseRuntimeStatus(JSON.parse(body) as unknown);
    } catch {
      throw new NodeClientError('INVALID_RESPONSE', '节点接口版本或数据格式不兼容');
    }
  } catch (error) {
    if (timedOut) throw new NodeClientError('TIMEOUT', '节点响应超时');
    if (controller.signal.aborted) throw new NodeClientError('CANCELLED', '已取消连接');
    if (error instanceof NodeClientError) throw error;
    throw new NodeClientError('UNAVAILABLE', '无法连接节点，请检查地址和运行状态');
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
  }
}

// A query snapshot is not an ongoing health probe, identity trust or a chain session.
export type RuntimeConnectionState =
  | { kind: 'idle' }
  | { kind: 'connecting'; endpoint: string }
  | { kind: 'snapshot'; endpoint: string; status: RuntimeStatus; checkedAt: number }
  | {
      kind: 'stale';
      endpoint: string;
      status: RuntimeStatus;
      checkedAt: number;
      reason: 'expired' | 'inactive';
    }
  | { kind: 'error'; code: ClientErrorCode; message: string };

export class RuntimeConnection {
  private state: RuntimeConnectionState = { kind: 'idle' };
  private readonly listeners = new Set<() => void>();
  private readonly request: typeof getRuntimeStatus;
  private readonly now: () => number;
  private readonly freshnessMs: number;
  private generation = 0;
  private pending: AbortController | null = null;
  private expiry: ReturnType<typeof setTimeout> | null = null;
  private active = true;
  private disposed = false;

  constructor(
    options: {
      request?: typeof getRuntimeStatus;
      now?: () => number;
      freshnessMs?: number;
    } = {},
  ) {
    this.request = options.request ?? getRuntimeStatus;
    this.now = options.now ?? Date.now;
    this.freshnessMs = options.freshnessMs ?? 15000;
    if (!Number.isInteger(this.freshnessMs) || this.freshnessMs < 1 || this.freshnessMs > 60000)
      throw new RangeError('Runtime snapshot freshness must be between 1 and 60000 ms');
  }

  getState = (): RuntimeConnectionState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    if (this.disposed) return () => {};
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private publish(state: RuntimeConnectionState) {
    this.state = state;
    for (const listener of [...this.listeners]) listener();
  }

  private invalidate() {
    this.generation += 1;
    this.pending?.abort();
    this.pending = null;
    if (this.expiry !== null) clearTimeout(this.expiry);
    this.expiry = null;
    return this.generation;
  }

  clear() {
    if (this.disposed) return;
    this.invalidate();
    this.publish({ kind: 'idle' });
  }

  setActive(active: boolean) {
    if (this.disposed || active === this.active) return;
    this.active = active;
    if (active) return;
    this.invalidate();
    if (this.state.kind === 'snapshot' || this.state.kind === 'stale')
      this.publish({ ...this.state, kind: 'stale', reason: 'inactive' });
    else this.publish({ kind: 'idle' });
  }

  async connect(input: string): Promise<void> {
    if (this.disposed || !this.active) return;
    const generation = this.invalidate();
    let endpoint: string;
    try {
      endpoint = normalizeEndpoint(input);
    } catch (error) {
      this.publish({
        kind: 'error',
        code: 'INVALID_ENDPOINT',
        message: error instanceof NodeClientError ? error.message : '节点地址无效',
      });
      return;
    }
    const controller = new AbortController();
    this.pending = controller;
    this.publish({ kind: 'connecting', endpoint });
    let status: RuntimeStatus;
    try {
      status = await this.request(endpoint, { signal: controller.signal });
    } catch (error) {
      if (generation !== this.generation || this.disposed || !this.active) return;
      this.pending = null;
      this.publish({
        kind: 'error',
        code: error instanceof NodeClientError ? error.code : 'UNAVAILABLE',
        message: error instanceof NodeClientError ? error.message : '连接失败',
      });
      return;
    }
    if (generation !== this.generation || this.disposed || !this.active) return;
    this.pending = null;
    this.expiry = setTimeout(() => {
      this.expiry = null;
      if (generation === this.generation && this.state.kind === 'snapshot')
        this.publish({ ...this.state, kind: 'stale', reason: 'expired' });
    }, this.freshnessMs);
    this.publish({ kind: 'snapshot', endpoint, status, checkedAt: this.now() });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.invalidate();
    this.listeners.clear();
    this.state = { kind: 'idle' };
  }
}
