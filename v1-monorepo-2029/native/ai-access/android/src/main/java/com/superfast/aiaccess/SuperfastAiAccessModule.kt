package com.superfast.aiaccess

import android.os.SystemClock
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.ReadableType
import com.facebook.react.common.LifecycleState
import java.nio.charset.CharacterCodingException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.ScheduledThreadPoolExecutor
import java.util.concurrent.SynchronousQueue
import java.util.concurrent.ThreadFactory
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/** No synchronous bridge method, provider logging, tools or wallet signing API. */
class SuperfastAiAccessModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context), LifecycleEventListener {
  private val hostContext = context
  private val vault = AiConfigVault(context.applicationContext)
  private val agentData = AgentDataStore(context.applicationContext)
  private val sequence = AtomicInteger(0)
  private fun threads(kind: String) = ThreadFactory { action ->
    Thread(action, "superfast-ai-$kind-${sequence.incrementAndGet()}").apply { isDaemon = true }
  }
  private val network = ThreadPoolExecutor(4, 4, 0L, TimeUnit.MILLISECONDS,
    SynchronousQueue(), threads("http"), ThreadPoolExecutor.AbortPolicy())
  private val storage = ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS,
    ArrayBlockingQueue(4), threads("config"), ThreadPoolExecutor.AbortPolicy())
  private val timer = ScheduledThreadPoolExecutor(1, threads("deadline")).apply {
    removeOnCancelPolicy = true
    setExecuteExistingDelayedTasksAfterShutdownPolicy(false)
  }
  private val requestLock = Any()
  private val active = HashMap<Int, RequestState>()
  private val configs = ConcurrentHashMap<ConfigTask, Boolean>()
  @Volatile private var unavailable = false
  @Volatile private var foreground = false

  init {
    hostContext.addLifecycleEventListener(this)
    synchronized(requestLock) {
      foreground = hostContext.lifecycleState == LifecycleState.RESUMED
    }
  }

  private fun foregroundReady(): Boolean =
    !unavailable && foreground && hostContext.lifecycleState == LifecycleState.RESUMED

  override fun onHostResume() {
    synchronized(requestLock) {
      // RN may queue an initial resume notification. It must not reopen
      // networking if the actual host has paused or this module was destroyed.
      foreground = !unavailable && hostContext.lifecycleState == LifecycleState.RESUMED
    }
  }

  override fun onHostPause() {
    val requests = synchronized(requestLock) {
      foreground = false
      active.values.toList()
    }
    for (state in requests) state.abort("AI_CANCELLED")
  }

  override fun onHostDestroy() = onHostPause()

  override fun getName(): String = "SuperfastAiAccess"

  private fun reject(promise: Promise, code: String) {
    // Never hand an exception or provider text to the bridge.
    try { promise.reject(code, code) } catch (_: Throwable) { }
  }

  private inner class ConfigTask(private val promise: Promise, private val action: () -> Any?) : Runnable {
    private val settled = AtomicBoolean(false)
    fun cancel(code: String) {
      if (settled.compareAndSet(false, true)) reject(promise, code)
      configs.remove(this)
    }
    override fun run() {
      try {
        if (unavailable || settled.get()) throw AiFailure("AI_UNAVAILABLE")
        val result = action()
        if (unavailable) throw AiFailure("AI_UNAVAILABLE")
        if (settled.compareAndSet(false, true)) promise.resolve(result)
      } catch (failure: AiFailure) {
        cancel(failure.code)
      } catch (_: Throwable) {
        cancel("AI_STORAGE")
      } finally { configs.remove(this) }
    }
  }

  private fun config(promise: Promise, action: () -> Any?) {
    synchronized(requestLock) {
      if (unavailable) { reject(promise, "AI_UNAVAILABLE"); return }
      val task = ConfigTask(promise, action)
      configs[task] = true
      try { storage.execute(task) } catch (_: RejectedExecutionException) {
        task.cancel(if (unavailable) "AI_UNAVAILABLE" else "AI_BUSY")
      }
    }
  }

  @ReactMethod fun readConfig(promise: Promise) = config(promise) { vault.read() }
  @ReactMethod fun writeConfig(json: String, promise: Promise) = config(promise) { vault.write(json); null }
  @ReactMethod fun clearConfig(promise: Promise) = config(promise) { vault.clear(); null }
  @ReactMethod fun readAgentData(promise: Promise) = config(promise) { agentData.read() }
  @ReactMethod fun writeAgentData(expected: Double, json: String, promise: Promise) = config(promise) { agentData.write(expected, json); null }

  private data class RequestInput(val id: Int, val url: String, val method: String, val key: String, val body: String)

  private fun input(map: ReadableMap): RequestInput {
    try {
      val expected = setOf("id", "url", "method", "apiKey", "body")
      val names = HashSet<String>()
      val iterator = map.keySetIterator()
      while (iterator.hasNextKey()) names.add(iterator.nextKey())
      if (names != expected || map.getType("id") != ReadableType.Number ||
        expected.filter { it != "id" }.any { map.getType(it) != ReadableType.String }) throw AiFailure("AI_CONFIG")
      val id = map.getDouble("id")
      if (!id.isFinite() || id < 1 || id > Int.MAX_VALUE || id != id.toInt().toDouble()) throw AiFailure("AI_CONFIG")
      val url = map.getString("url") ?: throw AiFailure("AI_CONFIG")
      val method = map.getString("method") ?: throw AiFailure("AI_CONFIG")
      val key = map.getString("apiKey") ?: throw AiFailure("AI_CONFIG")
      val body = map.getString("body") ?: throw AiFailure("AI_CONFIG")
      AiPolicy.requireKey(key)
      AiPolicy.requestUri(url, method)
      if ((method == "GET" && body.isNotEmpty()) || (method == "POST" && body.isEmpty())) throw AiFailure("AI_CONFIG")
      return RequestInput(id.toInt(), url, method, key, body)
    } catch (_: Throwable) { throw AiFailure("AI_CONFIG") }
  }

  private inner class RequestState(val data: RequestInput, private val promise: Promise) {
    private val proxyGeneration = WalletHttpProxy.generation.get()
    private val settled = AtomicBoolean(false)
    private val connectionLock = Any()
    @Volatile private var stopped: String? = null
    private var connection: HttpURLConnection? = null
    @Volatile private var deadline: ScheduledFuture<*>? = null
    val startedAt = SystemClock.elapsedRealtime()

    fun installDeadline(value: ScheduledFuture<*>) = synchronized(connectionLock) {
      deadline = value
      // Cancellation can arrive after registration but before the timer is
      // assigned. Such a request must not leave a queued one-minute timer.
      if (settled.get()) value.cancel(false)
    }

    fun attach(value: HttpURLConnection): Boolean = synchronized(connectionLock) {
      if (stopped != null) { WalletHttpProxy.release(value); value.disconnect(); false }
      else { connection = value; true }
    }
    fun check() {
      if (WalletHttpProxy.installed && proxyGeneration != WalletHttpProxy.generation.get()) throw AiFailure("AI_CANCELLED")
      stopped?.let { throw AiFailure(it) }
      if (unavailable) throw AiFailure("AI_UNAVAILABLE")
      if (!foregroundReady()) throw AiFailure("AI_CANCELLED")
      if (SystemClock.elapsedRealtime() - startedAt >= AiPolicy.TOTAL_TIMEOUT_MS) throw AiFailure("AI_TIMEOUT")
    }
    fun abort(code: String) {
      val owned: HttpURLConnection?
      synchronized(connectionLock) {
        if (stopped != null || settled.get()) return
        stopped = code
        owned = connection
      }
      failure(code)
      try { owned?.disconnect() } catch (_: Throwable) { }
      WalletHttpProxy.release(owned)
    }
    fun failure(code: String) {
      if (settled.compareAndSet(false, true)) reject(promise, code)
      deadline?.cancel(false)
    }
    fun success(status: Int, body: String) {
      synchronized(requestLock) {
        // Serialize successful settlement against the pause acceptance point.
        check()
        val result = Arguments.createMap().apply { putInt("status", status); putString("body", body) }
        check()
        if (settled.compareAndSet(false, true)) {
          deadline?.cancel(false)
          promise.resolve(result)
        }
      }
    }
    fun release() {
      deadline?.cancel(false)
      val owned = synchronized(connectionLock) { val current = connection; connection = null; current }
      WalletHttpProxy.release(owned)
      try { owned?.disconnect() } catch (_: Throwable) { }
      synchronized(requestLock) { if (active[data.id] === this) active.remove(data.id) }
    }
  }

  @ReactMethod fun request(map: ReadableMap, promise: Promise) {
    if (!foregroundReady()) { reject(promise, "AI_UNAVAILABLE"); return }
    val data = try { input(map) } catch (_: Throwable) { reject(promise, "AI_CONFIG"); return }
    val state = RequestState(data, promise)
    synchronized(requestLock) {
      if (!foregroundReady()) { reject(promise, "AI_UNAVAILABLE"); return }
      // The JS adapter owns process-wide allocation. This instance only
      // manages currently active requests and never grows a history ledger.
      if (active.containsKey(data.id)) { reject(promise, "AI_CONFIG"); return }
      if (active.size >= 4) { reject(promise, "AI_BUSY"); return }
      active[data.id] = state
    }
    try {
      state.installDeadline(timer.schedule({ state.abort("AI_TIMEOUT") }, AiPolicy.TOTAL_TIMEOUT_MS, TimeUnit.MILLISECONDS))
      network.execute { runRequest(state) }
    } catch (_: RejectedExecutionException) {
      state.failure(if (unavailable) "AI_UNAVAILABLE" else "AI_BUSY")
      state.release()
    }
  }

  private fun runRequest(state: RequestState) {
    try {
      state.check()
      val data = state.data
      if (data.method == "POST") AiPolicy.validateBody(data.body, data.key)
      state.check()
      val connection = WalletHttpProxy.open(AiPolicy.requestUri(data.url, data.method).toURL())
      if (!state.attach(connection)) { state.check(); throw AiFailure("AI_CANCELLED") }
      connection.instanceFollowRedirects = false
      connection.useCaches = false
      connection.connectTimeout = 10000
      connection.readTimeout = 20000
      connection.requestMethod = data.method
      connection.setRequestProperty("Accept", "application/json")
      connection.setRequestProperty("Authorization", "Bearer ${data.key}")
      if (data.method == "POST") {
        val body = data.body.toByteArray(Charsets.UTF_8)
        connection.doOutput = true
        connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        connection.setFixedLengthStreamingMode(body.size)
        state.check()
        connection.outputStream.use { output -> state.check(); output.write(body) }
      }
      state.check()
      val status = connection.responseCode
      if (status !in 100..599) throw AiFailure("AI_NETWORK")
      state.check()
      if (status !in 200..299) {
        // No getErrorStream, provider error body or redirect target request.
        state.success(status, "")
        return
      }
      val body = connection.inputStream.use { input -> ChunkedUtf8Reader.read(input) { state.check() } }
      state.success(status, body)
    } catch (failure: AiFailure) {
      state.failure(failure.code)
    } catch (_: SocketTimeoutException) {
      state.failure("AI_TIMEOUT")
    } catch (_: CharacterCodingException) {
      state.failure("AI_RESPONSE")
    } catch (_: OutOfMemoryError) {
      state.failure("AI_MEMORY")
    } catch (_: Throwable) {
      state.failure("AI_NETWORK")
    } finally { state.release() }
  }

  @ReactMethod fun cancel(id: Double) {
    if (!id.isFinite() || id < 1 || id > Int.MAX_VALUE || id != id.toInt().toDouble()) return
    val state = synchronized(requestLock) { active[id.toInt()] }
    state?.abort("AI_CANCELLED")
  }

  override fun invalidate() {
    val requests: List<RequestState>
    val pendingConfig: List<ConfigTask>
    synchronized(requestLock) {
      unavailable = true
      foreground = false
      requests = active.values.toList()
      pendingConfig = configs.keys.toList()
    }
    hostContext.removeLifecycleEventListener(this)
    for (state in requests) state.abort("AI_UNAVAILABLE")
    for (task in pendingConfig) task.cancel("AI_UNAVAILABLE")
    network.shutdownNow()
    storage.shutdownNow()
    timer.shutdownNow()
    super.invalidate()
  }
}
