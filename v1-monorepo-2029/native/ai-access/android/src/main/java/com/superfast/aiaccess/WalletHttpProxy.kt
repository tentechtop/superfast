package com.superfast.aiaccess

import android.content.Context
import com.facebook.react.modules.network.OkHttpClientFactory
import com.facebook.react.modules.network.OkHttpClientProvider
import java.io.IOException
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.ProxySelector
import java.net.SocketAddress
import java.net.URI
import java.net.URL
import java.util.concurrent.atomic.AtomicLong
import java.util.WeakHashMap
import okhttp3.OkHttpClient
import org.json.JSONObject

/** Per-wallet HTTP proxy. No system-wide proxy, TLS bypass, auth or direct fallback. */
object WalletHttpProxy {
  data class Config(val enabled: Boolean, val host: String, val port: Int) {
    fun json(): String = JSONObject().put("enabled", enabled).put("host", host).put("port", port).toString()
  }
  private val lock = Any()
  private var context: Context? = null
  private var current = Config(false, "", 7890)
  private var blocked = false
  private val clients = WeakHashMap<OkHttpClient, Boolean>()
  private val connections = HashSet<HttpURLConnection>()
  val generation = AtomicLong(0)
  val installed: Boolean get() = synchronized(lock) { context != null }

  fun validate(enabled: Boolean, host: String, port: Int): Config {
    val h = host.trim().removePrefix("[").removeSuffix("]").lowercase()
    if (port !in 1..65535 || h.length > 253 || (enabled && h.isEmpty())) throw IllegalArgumentException("PROXY_CONFIG")
    if (h.isNotEmpty()) {
      if (h.any { it.code !in 33..126 } || h.any { it in "/\\@?#%" }) throw IllegalArgumentException("PROXY_CONFIG")
      val parsed = try { URI("http", null, h, port, "/", null, null) } catch (_: Exception) { throw IllegalArgumentException("PROXY_CONFIG") }
      if (parsed.host == null || parsed.rawUserInfo != null) throw IllegalArgumentException("PROXY_CONFIG")
      if (!h.contains(':') && h.split('.').any { it.isEmpty() || it.length > 63 || it.startsWith('-') || it.endsWith('-') || !it.all { c -> c.isLetterOrDigit() || c == '-' } }) throw IllegalArgumentException("PROXY_CONFIG")
      if (h.all { it.isDigit() || it == '.' } && (h.split('.').size != 4 || h.split('.').any { it.toIntOrNull() !in 0..255 })) throw IllegalArgumentException("PROXY_CONFIG")
    }
    return Config(enabled, h, port)
  }

  fun install(app: Context) = synchronized(lock) {
    if (context != null) return@synchronized
    context = app.applicationContext
    val stored = context!!.getSharedPreferences("superfast_http_proxy_v1", Context.MODE_PRIVATE).getString("config", null)
    if (stored != null) try {
      if (stored.length > 1024) throw IllegalArgumentException("PROXY_CONFIG")
      val j = JSONObject(stored)
      if (j.length() != 3 || j.opt("enabled") !is Boolean || j.opt("host") !is String || j.opt("port") !is Int) throw IllegalArgumentException("PROXY_CONFIG")
      current = validate(j.getBoolean("enabled"), j.getString("host"), j.getInt("port"))
    } catch (_: Exception) { blocked = true }
    val selector = object : ProxySelector() {
      override fun select(uri: URI): List<Proxy> = listOf(proxy())
      override fun connectFailed(uri: URI, sa: SocketAddress, ioe: IOException) { /* Never add DIRECT. */ }
    }
    OkHttpClientProvider.setOkHttpClientFactory(OkHttpClientFactory {
      OkHttpClientProvider.createClientBuilder().proxySelector(selector).retryOnConnectionFailure(false).build().also {
        synchronized(lock) { clients[it] = true }
      }
    })
  }

  fun read(): Config = synchronized(lock) {
    if (blocked) throw IllegalStateException("PROXY_STORAGE")
    current
  }
  fun proxy(): Proxy = synchronized(lock) {
    if (blocked) throw IOException("PROXY_STORAGE")
    if (current.enabled) Proxy(Proxy.Type.HTTP, InetSocketAddress.createUnresolved(current.host, current.port)) else Proxy.NO_PROXY
  }
  fun save(value: Config) = synchronized(lock) {
    val app = context ?: throw IllegalStateException("PROXY_UNAVAILABLE")
    // Cancel old routes before accepting the replacement. Existing pooled
    // direct sockets cannot survive a switch to a proxy.
    generation.incrementAndGet()
    for (connection in connections.toList()) try { connection.disconnect() } catch (_: Exception) { }
    for (client in clients.keys.toList()) { client.dispatcher.cancelAll(); client.connectionPool.evictAll() }
    val saved = app.getSharedPreferences("superfast_http_proxy_v1", Context.MODE_PRIVATE).edit().putString("config", value.json()).commit()
    if (!saved) { blocked = true; throw IllegalStateException("PROXY_STORAGE") }
    current = value
    blocked = false
  }
  fun open(url: URL): HttpURLConnection = synchronized(lock) {
    // Admin has not opted into wallet proxy routing; retain its existing path.
    val connection = (if (context == null) url.openConnection() else url.openConnection(proxy())) as HttpURLConnection
    if (context != null) connections.add(connection)
    connection
  }
  fun release(connection: HttpURLConnection?) = synchronized(lock) { connections.remove(connection); Unit }
}
