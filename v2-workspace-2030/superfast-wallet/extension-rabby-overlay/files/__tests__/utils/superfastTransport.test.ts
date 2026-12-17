/** @jest-environment node */
import { installSuperfastTransport } from '@/utils/superfastTransport';

const extensionID = 'abcdefghijklmnopabcdefghijklmnop';
const extensionURL = 'chrome-extension://' + extensionID + '/popup.html';

function fixture() {
  const response = new Response('{"ok":true}', {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  const fetchReceivers: unknown[] = [];
  const nativeFetch = jest.fn(async function (
    this: unknown,
    _input: RequestInfo | URL,
    _init?: RequestInit
  ) {
    fetchReceivers.push(this);
    return response;
  });
  const nativeOpen = jest.fn();
  const nativeSend = jest.fn();
  class FakeXHR {
    open(...args: unknown[]) {
      return nativeOpen.apply(this, args);
    }
    send(...args: unknown[]) {
      return nativeSend.apply(this, args);
    }
  }
  const context = {
    fetch: (nativeFetch as unknown) as typeof fetch,
    XMLHttpRequest: (FakeXHR as unknown) as typeof XMLHttpRequest,
    Request,
    location: { href: extensionURL },
    document: { baseURI: extensionURL },
    chrome: { runtime: { id: extensionID } },
  };
  return {
    context,
    nativeFetch,
    nativeOpen,
    nativeSend,
    response,
    fetchReceivers,
  };
}

describe('superfast extension transport', () => {
  const previous = process.env.SUPERFAST_BUILD;
  beforeEach(() => {
    process.env.SUPERFAST_BUILD = 'true';
  });
  afterAll(() => {
    if (previous === undefined) delete process.env.SUPERFAST_BUILD;
    else process.env.SUPERFAST_BUILD = previous;
  });

  test.each([
    'https://rabby.io/',
    'https://api.rabby.io/v1/feedback/app/upload',
    'https://static.debank.com/bridge_dapp_chains.json',
    'https://debank.com/',
    'https://API.RABBY.IO.:443/a',
    'https://nested.static.debank.com./a',
  ])('rejects direct fetch before native dispatch: %s', async (url) => {
    const { context, nativeFetch } = fixture();
    expect(installSuperfastTransport(context)).toBe(true);
    await expect(context.fetch(url)).rejects.toThrow('unavailable');
    expect(nativeFetch).not.toHaveBeenCalled();
  });

  test.each([
    'https://api.rabby.io/upload',
    'https://STATIC.DEBANK.COM./image',
  ])('rejects direct XHR open/send before native dispatch: %s', (url) => {
    const { context, nativeOpen, nativeSend } = fixture();
    installSuperfastTransport(context);
    const xhr = new context.XMLHttpRequest();
    expect(() => xhr.open('POST', url)).toThrow('unavailable');
    expect(() => xhr.send('screenshot')).toThrow('unavailable');
    expect(nativeOpen).not.toHaveBeenCalled();
    expect(nativeSend).not.toHaveBeenCalled();
  });

  test('accepts user RPC, preserves options/results and rejects HTTP redirects', async () => {
    const { context, nativeFetch, response, fetchReceivers } = fixture();
    installSuperfastTransport(context);
    const controller = new AbortController();
    const init: RequestInit = {
      method: 'POST',
      body: '{"method":"eth_chainId"}',
      signal: controller.signal,
    };
    await expect(context.fetch('http://127.0.0.1:8545', init)).resolves.toBe(
      response
    );
    expect(nativeFetch).toHaveBeenCalledWith('http://127.0.0.1:8545/', {
      ...init,
      redirect: 'error',
    });
    expect(fetchReceivers[0]).toBe(context);
    expect(init.redirect).toBeUndefined();
    await context.fetch('https://rpc.example.org', { redirect: 'follow' });
    expect(nativeFetch.mock.calls[1][1]).toMatchObject({ redirect: 'error' });
  });

  test('supports native Request inputs without consuming or replacing their body', async () => {
    const { context, nativeFetch, response } = fixture();
    installSuperfastTransport(context);
    const allowed = new Request('https://rpc.example.org', {
      method: 'POST',
      body: 'rpc',
    });
    await expect(context.fetch(allowed)).resolves.toBe(response);
    expect(nativeFetch).toHaveBeenCalledWith(allowed, { redirect: 'error' });
    expect(allowed.bodyUsed).toBe(false);
    nativeFetch.mockClear();
    await expect(
      context.fetch(new Request('https://api.rabby.io/a'))
    ).rejects.toThrow('unavailable');
    expect(nativeFetch).not.toHaveBeenCalled();
  });

  test('supports URL inputs, relative local resources and data URLs', async () => {
    const { context, nativeFetch } = fixture();
    installSuperfastTransport(context);
    await expect(
      context.fetch(new URL('https://static.debank.com/a'))
    ).rejects.toThrow('unavailable');
    await context.fetch(new URL('https://notdebank.com/rpc'));
    expect(nativeFetch).toHaveBeenLastCalledWith('https://notdebank.com/rpc', {
      redirect: 'error',
    });
    await context.fetch('./locales/en/messages.json');
    expect(nativeFetch).toHaveBeenLastCalledWith(
      'chrome-extension://' + extensionID + '/locales/en/messages.json',
      undefined
    );
    await context.fetch('data:text/plain,preview');
    expect(nativeFetch).toHaveBeenLastCalledWith(
      'data:text/plain,preview',
      undefined
    );
  });

  test('resolves protocol-relative upstream URLs and snapshots URL coercion', async () => {
    const { context, nativeFetch } = fixture();
    installSuperfastTransport(context);
    await expect(context.fetch('//api.rabby.io/x')).rejects.toThrow(
      'unavailable'
    );
    const toString = jest
      .fn()
      .mockReturnValueOnce('https://rpc.example.org')
      .mockReturnValue('https://api.rabby.io');
    await context.fetch(({ toString } as unknown) as URL);
    expect(toString).toHaveBeenCalledTimes(1);
    expect(nativeFetch).toHaveBeenLastCalledWith('https://rpc.example.org/', {
      redirect: 'error',
    });
    await expect(
      context.fetch(({
        url: 'https://rpc.example.org',
        toString: () => 'https://api.rabby.io',
      } as unknown) as Request)
    ).rejects.toThrow('unavailable');
  });

  test('XHR preserves direct RPC arguments and body, and blocks send after denied reopen', () => {
    const { context, nativeOpen, nativeSend } = fixture();
    installSuperfastTransport(context);
    const xhr = new context.XMLHttpRequest();
    xhr.open(
      'POST',
      new URL('http://127.0.0.1:8545/rpc'),
      true,
      'user',
      'password'
    );
    xhr.send('rpc');
    expect(nativeOpen).toHaveBeenCalledWith(
      'POST',
      'http://127.0.0.1:8545/rpc',
      true,
      'user',
      'password'
    );
    expect(nativeSend).toHaveBeenCalledWith('rpc');
    nativeSend.mockClear();
    expect(() => xhr.open('POST', 'https://api.rabby.io/a')).toThrow(
      'unavailable'
    );
    expect(() => xhr.send('blocked')).toThrow('unavailable');
    expect(nativeSend).not.toHaveBeenCalled();
    xhr.open('GET', './locales/en/messages.json');
    xhr.send();
    expect(nativeOpen).toHaveBeenLastCalledWith(
      'GET',
      'chrome-extension://' + extensionID + '/locales/en/messages.json'
    );
    expect(nativeSend).toHaveBeenCalledTimes(1);
  });

  test('does not swallow underlying fetch/XHR transport failures', async () => {
    const { context, nativeFetch, nativeOpen, nativeSend } = fixture();
    installSuperfastTransport(context);
    const failure = new Error('transport failed');
    nativeFetch.mockRejectedValueOnce(failure);
    await expect(context.fetch('https://rpc.example.org')).rejects.toBe(
      failure
    );
    const xhr = new context.XMLHttpRequest();
    nativeOpen.mockImplementationOnce(() => {
      throw failure;
    });
    expect(() => xhr.open('GET', 'https://rpc.example.org')).toThrow(failure);
    xhr.open('GET', 'https://rpc.example.org');
    nativeSend.mockImplementationOnce(() => {
      throw failure;
    });
    expect(() => xhr.send()).toThrow(failure);
  });

  test('repeat installation keeps the same wrappers and dispatches once', async () => {
    const { context, nativeFetch, nativeOpen } = fixture();
    installSuperfastTransport(context);
    const fetchWrapper = context.fetch;
    const openWrapper = context.XMLHttpRequest.prototype.open;
    installSuperfastTransport(context);
    expect(context.fetch).toBe(fetchWrapper);
    expect(context.XMLHttpRequest.prototype.open).toBe(openWrapper);
    await context.fetch('https://rpc.example.org');
    const xhr = new context.XMLHttpRequest();
    xhr.open('GET', 'https://rpc.example.org');
    expect(nativeFetch).toHaveBeenCalledTimes(1);
    expect(nativeOpen).toHaveBeenCalledTimes(1);
  });

  test('non-superfast builds and DApp/other-extension realms are left unchanged', () => {
    const { context, nativeFetch } = fixture();
    process.env.SUPERFAST_BUILD = 'false';
    expect(installSuperfastTransport(context)).toBe(false);
    expect(context.fetch).toBe(nativeFetch);
    process.env.SUPERFAST_BUILD = 'true';
    context.location.href = 'https://dapp.example.org/';
    expect(installSuperfastTransport(context)).toBe(false);
    context.location.href =
      'chrome-extension://' + 'p'.repeat(32) + '/popup.html';
    expect(installSuperfastTransport(context)).toBe(false);
    expect(context.fetch).toBe(nativeFetch);
  });

  test('background service workers need no document or XMLHttpRequest', async () => {
    const { context, nativeFetch } = fixture();
    const worker = {
      fetch: context.fetch,
      Request,
      location: context.location,
      chrome: context.chrome,
    };
    expect(installSuperfastTransport(worker)).toBe(true);
    await expect(worker.fetch('https://static.debank.com/a')).rejects.toThrow(
      'unavailable'
    );
    expect(nativeFetch).not.toHaveBeenCalled();
  });
});
