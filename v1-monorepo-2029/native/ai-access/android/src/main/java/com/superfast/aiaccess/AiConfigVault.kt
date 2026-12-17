package com.superfast.aiaccess

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.system.Os
import android.system.OsConstants
import android.util.AtomicFile
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** API-service configuration only. Never use this vault for wallet keys. */
internal enum class AppVaultDomain(val stem: String) { CONFIG("config"), VOICE("voice"), AGENT("agent") }
internal class AiConfigVault(
  private val context: Context,
  private val domain: AppVaultDomain = AppVaultDomain.CONFIG,
  private val validate: (String) -> String = { AiPolicy.parseConfig(it).json() },
) {
  private val directory: File get() = context.noBackupFilesDir
  private val file: File get() = File(directory, "superfast-ai-${domain.stem}-v1.enc")
  private val atomic: AtomicFile get() = AtomicFile(file)
  private val alias = "superfast.aiaccess.${domain.stem}.v1"
  private val aad = "SuperfastAiAccess|${context.packageName}|${domain.stem}|1".toByteArray(Charsets.UTF_8)
  private val magic = "SFAICFG1".toByteArray(Charsets.US_ASCII)

  companion object {
    // Protects AtomicFile and key creation even during overlapping RN contexts.
    private val vaultLock = Any()
    private const val IV_BYTES = 12
    private const val TAG_BYTES = 16
  }

  private fun store(): KeyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

  private fun key(create: Boolean): SecretKey {
    val store = store()
    if (store.containsAlias(alias)) return store.getKey(alias, null) as? SecretKey ?: throw AiFailure("AI_STORAGE")
    if (!create) throw AiFailure("AI_STORAGE")
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
      init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setRandomizedEncryptionRequired(true).build())
      generateKey()
    }
  }

  private fun readEncrypted(): ByteArray = atomic.openRead().use { input ->
    val output = ByteArrayOutputStream()
    val buffer = ByteArray(4096)
    val maximum = if (domain == AppVaultDomain.AGENT) Int.MAX_VALUE else AiPolicy.CONFIG_LIMIT + magic.size + IV_BYTES + TAG_BYTES
    while (true) {
      val count = input.read(buffer)
      if (count == -1) break
      if (output.size() > maximum - count) throw AiFailure("AI_STORAGE")
      output.write(buffer, 0, count)
    }
    output.toByteArray()
  }

  private fun syncDirectory() {
    val descriptor = Os.open(directory.absolutePath, OsConstants.O_RDONLY, 0)
    try {
      if (!OsConstants.S_ISDIR(Os.fstat(descriptor).st_mode)) throw AiFailure("AI_STORAGE")
      Os.fsync(descriptor)
    } finally { Os.close(descriptor) }
  }

  fun read(): String? = synchronized(vaultLock) {
    try {
      if (!file.exists() && !File(file.path + ".bak").exists()) return@synchronized null
      val encrypted = readEncrypted()
      if (encrypted.size < magic.size + IV_BYTES + TAG_BYTES ||
        !MessageDigest.isEqual(magic, encrypted.copyOfRange(0, magic.size))) throw AiFailure("AI_STORAGE")
      val iv = encrypted.copyOfRange(magic.size, magic.size + IV_BYTES)
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.DECRYPT_MODE, key(false), GCMParameterSpec(128, iv))
      cipher.updateAAD(aad)
      val plain = cipher.doFinal(encrypted, magic.size + IV_BYTES, encrypted.size - magic.size - IV_BYTES)
      try { validate(AiPolicy.strictUtf8(plain)) } finally { plain.fill(0) }
    } catch (_: Throwable) {
      throw AiFailure("AI_STORAGE")
    }
  }

  fun write(json: String) = synchronized(vaultLock) {
    val plain = validate(json).toByteArray(Charsets.UTF_8)
    var stream: FileOutputStream? = null
    var finished = false
    try {
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.ENCRYPT_MODE, key(true), SecureRandom())
      val iv = cipher.iv
      if (iv.size != IV_BYTES) throw AiFailure("AI_STORAGE")
      cipher.updateAAD(aad)
      val ciphertext = cipher.doFinal(plain)
      val encrypted = magic + iv + ciphertext
      stream = atomic.startWrite()
      stream.write(encrypted)
      stream.fd.sync()
      atomic.finishWrite(stream)
      finished = true
      syncDirectory()
      // AtomicFile commit must have actually published the exact ciphertext.
      if (!MessageDigest.isEqual(encrypted, readEncrypted())) throw AiFailure("AI_STORAGE")
    } catch (_: Throwable) {
      if (!finished && stream != null) {
        try { atomic.failWrite(stream) } catch (_: Throwable) { }
      }
      throw AiFailure("AI_STORAGE")
    } finally {
      plain.fill(0)
    }
  }

  fun clear() = synchronized(vaultLock) {
    try {
      atomic.delete()
      if (file.exists() || File(file.path + ".bak").exists() || File(file.path + ".new").exists()) {
        throw AiFailure("AI_STORAGE")
      }
      syncDirectory()
      val store = store()
      if (store.containsAlias(alias)) store.deleteEntry(alias)
    } catch (_: Throwable) {
      throw AiFailure("AI_STORAGE")
    }
  }
}
