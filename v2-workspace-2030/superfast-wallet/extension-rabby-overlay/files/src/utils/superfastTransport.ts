import {
  assertSuperfastServiceAllowed,
  isSuperfastBuild,
} from './superfastBuild';

type TransportContext = {
  fetch?: typeof fetch;
  XMLHttpRequest?: typeof XMLHttpRequest;
  Request?: typeof Request;
  location?: { href: string };
  document?: { baseURI: string };
  chrome?: { runtime?: { id?: string } };
};

const installed = Symbol.for('superfast.extension.transport.v1');

function isOwnExtensionContext(context: TransportContext): boolean {
  const id = context.chrome?.runtime?.id;
  if (!id || !context.location?.href) return false;
  const location = new URL(context.location.href);
  return location.protocol === 'chrome-extension:' && location.hostname === id;
}

function resolveURL(value: string, context: TransportContext): URL {
  return new URL(value, context.document?.baseURI || context.location?.href);
}

function assertAllowed(url: URL) {
  // DNS considers a final dot equivalent to the same absolute domain.
  const normalized = new URL(url.href);
  normalized.hostname = normalized.hostname.replace(/\.+$/, '');
  assertSuperfastServiceAllowed(normalized.href);
}

function fetchTarget(
  input: RequestInfo | URL,
  context: TransportContext
): { input: RequestInfo | URL; url: URL } {
  // Use the native, brand-checked getter: a plain object with a forged .url
  // must not bypass the URL that fetch will actually use.
  const getRequestURL =
    context.Request &&
    Object.getOwnPropertyDescriptor(context.Request.prototype, 'url')?.get;
  if (getRequestURL && typeof input === 'object' && input !== null) {
    let requestURL: string | undefined;
    try {
      requestURL = getRequestURL.call(input);
    } catch {
      // A URL or other stringifiable input is not a native Request.
    }
    if (typeof requestURL === 'string') {
      return { input, url: resolveURL(requestURL, context) };
    }
  }
  // Snapshot URL/string conversion once, avoiding a changing toString() between
  // validation and native transport invocation.
  const url = resolveURL(String(input), context);
  return { input: url.href, url };
}

/**
 * Guard direct fetch/XHR requests in this extension's own background/UI/offscreen
 * context only. This is not a browser network firewall: image/frame loads,
 * WebSocket, other realms and native XHR redirects are outside its scope.
 * HTTP(S) fetch redirects fail explicitly rather than crossing the domain guard.
 */
export function installSuperfastTransport(
  context: TransportContext = globalThis
): boolean {
  if (!isSuperfastBuild() || !isOwnExtensionContext(context)) return false;
  const state = context as TransportContext & { [installed]?: boolean };
  if (state[installed]) return true;

  if (typeof context.fetch === 'function') {
    const originalFetch = context.fetch;
    context.fetch = async function guardedFetch(input, init) {
      const target = fetchTarget(input, context);
      assertAllowed(target.url);
      const options =
        target.url.protocol === 'http:' || target.url.protocol === 'https:'
          ? { ...init, redirect: 'error' as const }
          : init;
      return Reflect.apply(originalFetch, context, [target.input, options]);
    };
  }

  if (context.XMLHttpRequest) {
    const prototype = context.XMLHttpRequest.prototype;
    const originalOpen = prototype.open;
    const originalSend = prototype.send;
    const denied = new WeakMap<XMLHttpRequest, unknown>();
    prototype.open = function guardedOpen(
      this: XMLHttpRequest,
      ...args: unknown[]
    ) {
      let url: URL;
      try {
        url = resolveURL(String(args[1]), context);
        assertAllowed(url);
      } catch (error) {
        // A failed reopen must not allow send() against an earlier open URL.
        denied.set(this, error);
        throw error;
      }
      const result = Reflect.apply(originalOpen, this, [
        args[0],
        url.href,
        ...args.slice(2),
      ]);
      denied.delete(this);
      return result;
    } as XMLHttpRequest['open'];
    prototype.send = function guardedSend(this: XMLHttpRequest, ...args) {
      if (denied.has(this)) throw denied.get(this);
      return Reflect.apply(originalSend, this, args);
    };
  }

  Object.defineProperty(state, installed, { value: true });
  return true;
}

// Webpack prepends this entry only to extension-owned contexts. The runtime
// origin check also prevents accidentally patching a DApp's page globals.
installSuperfastTransport();
