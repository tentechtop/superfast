package com.superfast.aiaccess

import android.Manifest
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.common.LifecycleState
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.nio.charset.CharacterCodingException
import java.util.UUID
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONObject

class SuperfastSpeechPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(WalletSpeechModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

/** A foreground gesture records private AAC and returns an API transcript as an editable draft. */
class WalletSpeechModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context), LifecycleEventListener {
  private val main = Handler(Looper.getMainLooper())
  private val worker = ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS, ArrayBlockingQueue(4),
    { r -> Thread(r, "superfast-voice-api").apply { isDaemon = true } }, ThreadPoolExecutor.AbortPolicy())
  private val settings = SpeechConfig(context.applicationContext)
  private val directory = File(context.cacheDir, "superfast-voice-v1")
  @Volatile private var closed = false
  private var current: Session? = null // Main looper only.
  companion object {
    private val filesLock = Any()
    private val liveFiles = HashSet<String>()
  }
  private inner class Session(val id: Int, val promise: Promise) {
    val cancelled = AtomicBoolean(false)
    var recorder: MediaRecorder? = null
    var file: File? = null
    var config: SpeechConfig.Config? = null
    var releasing = false
    var uploading = false
    var started = 0L
    var uploadStarted = 0L
    val proxyGeneration = WalletHttpProxy.generation.get()
    @Volatile var connection: HttpURLConnection? = null
    val timeout = Runnable { finish(this, "TIMEOUT", null) }
  }
  init {
    context.addLifecycleEventListener(this)
    synchronized(filesLock) {
      if (!directory.exists()) directory.mkdir()
      directory.listFiles()?.filter { it.name.startsWith("speech-") && it.name.endsWith(".m4a") && it.absolutePath !in liveFiles }
        ?.forEach { it.delete() }
    }
  }
  override fun getName() = "SuperfastWalletSpeech"
  private fun reject(promise: Promise, code: String) { try { promise.reject(code, code) } catch (_: Throwable) { } }
  private fun ready() = !closed && context.lifecycleState == LifecycleState.RESUMED
  @ReactMethod fun available(promise: Promise) { main.post {
    if (!ready()) reject(promise, "UNAVAILABLE") else promise.resolve(true)
  } }
  private fun submit(promise: Promise, action: () -> Unit) {
    if (closed) { reject(promise, "UNAVAILABLE"); return }
    try { worker.execute(action) } catch (_: RejectedExecutionException) { reject(promise, "BUSY") }
  }
  @ReactMethod fun readSettings(promise: Promise) { submit(promise) {
    try { if (!closed) promise.resolve(settings.readPublic()) else reject(promise, "UNAVAILABLE") } catch (_: Throwable) { reject(promise, "CONFIG") }
  } }
  @ReactMethod fun writeSettings(json: String, promise: Promise) { main.post {
    current?.let { finish(it, "CANCELLED", null) }
    submit(promise) { try { settings.write(json); if (!closed) promise.resolve(null) else reject(promise, "UNAVAILABLE") } catch (_: Throwable) { reject(promise, "CONFIG") } }
  } }
  @ReactMethod fun start(id: Double, promise: Promise) { main.post {
    if (!ready() || !id.isFinite() || id < 1 || id > Int.MAX_VALUE || id % 1.0 != 0.0) { reject(promise, "UNAVAILABLE"); return@post }
    if (current != null) { reject(promise, "BUSY"); return@post }
    if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { reject(promise, "PERMISSION"); return@post }
    val session = Session(id.toInt(), promise)
    current = session
    try { worker.execute {
      try {
        val config = settings.effective()
        main.post { if (current === session) begin(session, config) }
      } catch (failure: AiFailure) { main.post { finish(session, if (failure.code == "VOICE_CONFIG") "VOICE_CONFIG" else "CONFIG", null) } }
      catch (_: Throwable) { main.post { finish(session, "CONFIG", null) } }
    } } catch (_: RejectedExecutionException) { finish(session, "BUSY", null) }
  } }
  @Suppress("DEPRECATION")
  private fun begin(session: Session, config: SpeechConfig.Config) {
    if (!ready()) { finish(session, "CANCELLED", null); return }
    try {
      session.config = config
      synchronized(filesLock) {
        if (!directory.isDirectory) throw AiFailure("RECORDING")
        session.file = File.createTempFile("speech-", ".m4a", directory).also { liveFiles.add(it.absolutePath) }
      }
      val recorder = MediaRecorder()
      session.recorder = recorder
      recorder.setAudioSource(MediaRecorder.AudioSource.MIC)
      recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
      recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
      recorder.setAudioSamplingRate(44100)
      recorder.setAudioEncodingBitRate(64000)
      recorder.setOutputFile(session.file!!.absolutePath)
      recorder.setOnErrorListener { _, _, _ -> main.post { finish(session, "RECORDING", null) } }
      recorder.prepare()
      recorder.start()
      session.started = SystemClock.elapsedRealtime()
      if (session.releasing) stopSession(session)
    } catch (_: Throwable) { finish(session, "RECORDING", null) }
  }
  @ReactMethod fun stop(id: Double) { main.post {
    current?.takeIf { it.id.toDouble() == id && !it.uploading }?.let {
      it.releasing = true
      if (it.recorder != null) stopSession(it)
    }
  } }
  private fun stopSession(session: Session) {
    try {
      if (SystemClock.elapsedRealtime() - session.started < 350) { finish(session, "TOO_SHORT", null); return }
      session.recorder!!.stop()
      session.recorder!!.release()
      session.recorder = null
      if (session.file?.length() == 0L) throw AiFailure("RECORDING")
      session.uploading = true
      session.uploadStarted = SystemClock.elapsedRealtime()
      main.postDelayed(session.timeout, AiPolicy.TOTAL_TIMEOUT_MS)
      try { worker.execute { upload(session) } }
      catch (failure: RejectedExecutionException) { session.uploading = false; throw failure }
    } catch (_: Throwable) { finish(session, "RECORDING", null) }
  }
  private fun check(session: Session) {
    if (session.cancelled.get() || !ready() || session.proxyGeneration != WalletHttpProxy.generation.get()) throw AiFailure("CANCELLED")
    if (SystemClock.elapsedRealtime() - session.uploadStarted >= AiPolicy.TOTAL_TIMEOUT_MS) throw AiFailure("TIMEOUT")
  }
  private fun upload(session: Session) {
    var connection: HttpURLConnection? = null
    try {
      check(session)
      val config = session.config ?: throw AiFailure("CONFIG")
      val file = session.file ?: throw AiFailure("RECORDING")
      val multipart = AudioMultipart("superfast-" + UUID.randomUUID().toString(), config.model)
      val bytes = file.length()
      val owned = WalletHttpProxy.open(java.net.URI(config.endpoint + "/v1/audio/transcriptions").toURL())
      connection = owned
      session.connection = owned
      check(session)
      owned.instanceFollowRedirects = false
      owned.useCaches = false
      owned.connectTimeout = 10000
      owned.readTimeout = 20000
      owned.requestMethod = "POST"
      owned.setRequestProperty("Accept", "application/json")
      owned.setRequestProperty("Authorization", "Bearer " + config.apiKey)
      owned.setRequestProperty("Content-Type", multipart.contentType)
      owned.doOutput = true
      owned.setFixedLengthStreamingMode(multipart.length(bytes))
      file.inputStream().use { audio -> owned.outputStream.use { output -> multipart.write(audio, output, bytes) { check(session) } } }
      check(session)
      val status = owned.responseCode
      if (status !in 200..299) throw AiFailure(if (status in 100..599) "HTTP_" + status else "NETWORK")
      val body = owned.inputStream.use { ChunkedUtf8Reader.read(it) { check(session) } }
      check(session)
      try { AiPolicy.validateBody(body, config.apiKey) } catch (_: Throwable) { throw AiFailure("RESPONSE") }
      val result = JSONObject(body).opt("text")
      if (result !is String) throw AiFailure("RESPONSE")
      if (result.isBlank()) throw AiFailure("NO_SPEECH")
      if (Regex("(?i)(sk-[A-Za-z0-9_-]{8,}|-----BEGIN .*PRIVATE KEY-----|\\b(?:mnemonic|private[_ -]?key|seed phrase)\\s*[:=])").containsMatchIn(result)) throw AiFailure("SECRET")
      main.post { finish(session, null, result.trim()) }
    } catch (failure: AiFailure) { main.post { finish(session, failure.code, null) } }
    catch (_: SocketTimeoutException) { main.post { finish(session, "TIMEOUT", null) } }
    catch (_: CharacterCodingException) { main.post { finish(session, "RESPONSE", null) } }
    catch (_: OutOfMemoryError) { main.post { finish(session, "MEMORY", null) } }
    catch (_: Throwable) { main.post { finish(session, "NETWORK", null) } }
    finally {
      WalletHttpProxy.release(connection)
      try { connection?.disconnect() } catch (_: Throwable) { }
      session.connection = null
      deleteFile(session)
    }
  }
  @ReactMethod fun cancel(id: Double) { main.post { current?.takeIf { it.id.toDouble() == id }?.let { finish(it, "CANCELLED", null) } } }
  private fun deleteFile(session: Session) = synchronized(filesLock) {
    session.file?.let { it.delete(); liveFiles.remove(it.absolutePath) }
  }
  private fun finish(session: Session, requestedCode: String?, text: String?) {
    if (current !== session) return
    val code = if (requestedCode == null && (!ready() || session.cancelled.get() || session.proxyGeneration != WalletHttpProxy.generation.get())) "CANCELLED" else requestedCode
    current = null
    session.cancelled.set(true)
    main.removeCallbacks(session.timeout)
    try { session.recorder?.release() } catch (_: Throwable) { }
    session.recorder = null
    session.config = null
    try { session.connection?.disconnect() } catch (_: Throwable) { }
    if (!session.uploading) deleteFile(session)
    if (code == null && text != null) session.promise.resolve(text) else reject(session.promise, code ?: "UNAVAILABLE")
  }
  override fun onHostResume() { }
  override fun onHostPause() { main.post { current?.let { finish(it, "CANCELLED", null) } } }
  override fun onHostDestroy() = onHostPause()
  override fun invalidate() {
    closed = true
    main.post { current?.let { finish(it, "CANCELLED", null) }; worker.shutdown() }
    context.removeLifecycleEventListener(this)
    super.invalidate()
  }
}
