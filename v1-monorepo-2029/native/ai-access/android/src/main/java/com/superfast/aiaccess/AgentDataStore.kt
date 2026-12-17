package com.superfast.aiaccess

import android.content.Context
import org.json.JSONObject

/** App notes and resumable nonfinancial work only. Separate key/AAD/file from credentials and funds. */
internal class AgentDataStore(context: Context) {
  private val config = AiConfigVault(context)
  private val vault = AiConfigVault(context, AppVaultDomain.AGENT) { validate(it) }
  companion object { private val lock = Any() }
  private fun validate(json: String): String {
    // Full JSON parsing rejects duplicate names and escaped credential echoes.
    AiPolicy.validateBody(json, "\u0000")
    val configured = config.read()?.let { AiPolicy.parseConfig(it) }
    if (configured != null) AiPolicy.validateBody(json, configured.apiKey)
    if (Regex("(?i)(sk-[A-Za-z0-9_-]{8,}|-----BEGIN .*PRIVATE KEY-----|(?:mnemonic|seed phrase|助记词)\\s*[:=]|(?:private[_ -]?key|私钥)\\s*[:=]\\s*(?:0x)?[0-9a-f]{64}\\b)").containsMatchIn(json)) throw AiFailure("AI_CONFIG")
    val obj = JSONObject(json)
    if (obj.opt("version") != 1 || obj.opt("revision") !is Number || !obj.has("memories") || !obj.has("tasks")) throw AiFailure("AI_CONFIG")
    val revision = obj.getDouble("revision")
    if (!revision.isFinite() || revision < 1 || revision > 9007199254740991.0 || revision % 1.0 != 0.0) throw AiFailure("AI_CONFIG")
    return json
  }
  fun read(): String? = synchronized(lock) { vault.read() }
  fun write(expected: Double, json: String) = synchronized(lock) {
    if (!expected.isFinite() || expected < 0 || expected > 9007199254740990.0 || expected % 1.0 != 0.0) throw AiFailure("AI_CONFIG")
    val old = vault.read()
    val revision = if (old == null) 0.0 else JSONObject(old).getDouble("revision")
    if (revision != expected) throw AiFailure("AI_CONFLICT")
    val next = validate(json)
    if (JSONObject(next).getDouble("revision") != expected + 1.0) throw AiFailure("AI_CONFLICT")
    vault.write(next)
  }
}
