package com.superfast.aiaccess

import com.facebook.react.bridge.*
import com.facebook.react.common.LifecycleState
import java.net.HttpURLConnection
import java.net.URI
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

class WalletNetworkModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context), LifecycleEventListener {
  private val worker = ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS, ArrayBlockingQueue(4), { r -> Thread(r, "superfast-proxy").apply { isDaemon = true } }, ThreadPoolExecutor.AbortPolicy())
  @Volatile private var closed = false
  @Volatile private var probe: HttpURLConnection? = null
  private val pending = ConcurrentHashMap<Promise, AtomicBoolean>()
  init { context.addLifecycleEventListener(this) }
  override fun getName() = "SuperfastWalletNetwork"
  private fun task(p: Promise, run: () -> Any?) {
    if (closed || !WalletHttpProxy.installed) { p.reject("PROXY_UNAVAILABLE", "PROXY_UNAVAILABLE"); return }
    val settled = AtomicBoolean(false)
    pending[p] = settled
    fun fail(code: String) { if (settled.compareAndSet(false, true)) p.reject(code, code) }
    try { worker.execute {
      try { if (closed || settled.get()) throw IllegalStateException(); val result = run(); if (closed) throw IllegalStateException(); if (settled.compareAndSet(false, true)) p.resolve(result) }
      catch (_: IllegalArgumentException) { fail("PROXY_CONFIG") }
      catch (_: Exception) { fail("PROXY_UNAVAILABLE") }
      finally { pending.remove(p) }
    } } catch (_: Exception) { pending.remove(p); fail("PROXY_BUSY") }
  }
  @ReactMethod fun readProxy(p: Promise) = task(p) { WalletHttpProxy.read().json() }
  @ReactMethod fun writeProxy(map: ReadableMap, p: Promise) {
    val value = try {
      val keys = HashSet<String>(); val i = map.keySetIterator(); while (i.hasNextKey()) keys.add(i.nextKey())
      if (keys != setOf("enabled", "host", "port") || map.getType("enabled") != ReadableType.Boolean || map.getType("host") != ReadableType.String || map.getType("port") != ReadableType.Number) throw IllegalArgumentException()
      val port = map.getDouble("port")
      if (!port.isFinite() || port != port.toInt().toDouble()) throw IllegalArgumentException()
      WalletHttpProxy.validate(map.getBoolean("enabled"), map.getString("host") ?: "", port.toInt())
    } catch (_: Exception) { p.reject("PROXY_CONFIG", "PROXY_CONFIG"); return }
    task(p) { WalletHttpProxy.save(value); value.json() }
  }
  @ReactMethod fun testProxy(url: String, p: Promise) = task(p) {
    val uri = try { URI(url) } catch (_: Exception) { throw IllegalArgumentException() }
    val loopback = uri.host in setOf("127.0.0.1", "localhost", "[::1]", "::1")
    if (url.length > 2048 || uri.host == null || uri.rawUserInfo != null || uri.rawFragment != null || uri.rawQuery != null || (uri.scheme != "https" && !(uri.scheme == "http" && loopback))) throw IllegalArgumentException()
    if (context.lifecycleState != LifecycleState.RESUMED) throw IllegalStateException()
    val generation = WalletHttpProxy.generation.get()
    val connection = WalletHttpProxy.open(uri.toURL())
    probe = connection
    try {
      connection.instanceFollowRedirects = false
      connection.useCaches = false
      connection.requestMethod = "HEAD"
      connection.connectTimeout = 7000
      connection.readTimeout = 7000
      val status = connection.responseCode
      if (status !in 100..599 || closed || generation != WalletHttpProxy.generation.get() || context.lifecycleState != LifecycleState.RESUMED) throw IllegalStateException()
      status
    } finally { probe = null; WalletHttpProxy.release(connection); connection.disconnect() }
  }
  override fun onHostResume() { }
  override fun onHostPause() { try { probe?.disconnect() } catch (_: Exception) { } }
  override fun onHostDestroy() = onHostPause()
  override fun invalidate() { closed = true; onHostPause(); worker.shutdownNow(); for ((promise,settled) in pending) if (settled.compareAndSet(false,true)) promise.reject("PROXY_UNAVAILABLE","PROXY_UNAVAILABLE"); pending.clear(); context.removeLifecycleEventListener(this); super.invalidate() }
}
