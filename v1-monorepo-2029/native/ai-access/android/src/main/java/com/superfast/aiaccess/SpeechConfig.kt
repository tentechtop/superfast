package com.superfast.aiaccess

import android.content.Context
import org.json.JSONObject

/** Separate encrypted audio configuration; never exports a saved credential. */
internal class SpeechConfig(context: Context) {
  private val chat = AiConfigVault(context)
  private val vault = AiConfigVault(context, AppVaultDomain.VOICE) { parse(it, false).json() }
  data class Config(val source: String, val endpoint: String, val apiKey: String, val model: String) {
    fun json(): String = JSONObject().put("source", source).put("endpoint", endpoint)
      .put("apiKey", apiKey).put("model", model).toString()
    fun publicJson(): String = JSONObject().put("source", source).put("endpoint", endpoint)
      .put("hasKey", apiKey.isNotEmpty()).put("model", model).toString()
  }
  private fun parse(json: String, allowEmptyKey: Boolean): Config {
    if (json.toByteArray(Charsets.UTF_8).size > AiPolicy.CONFIG_LIMIT) throw AiFailure("CONFIG")
    // Reuse strict duplicate/decoded-key validation, independently of credentials.
    AiPolicy.validateBody(json, "\u0000")
    val j = JSONObject(json)
    val keys = j.keys().asSequence().toSet()
    if (keys != setOf("source", "endpoint", "apiKey", "model") || keys.any { j.get(it) !is String }) throw AiFailure("CONFIG")
    val source = j.getString("source")
    val model = j.getString("model")
    if (!Regex("[A-Za-z0-9][A-Za-z0-9._:/-]*").matches(model)) throw AiFailure("CONFIG")
    if (source == "chat") {
      if (j.getString("endpoint").isNotEmpty() || j.getString("apiKey").isNotEmpty()) throw AiFailure("CONFIG")
      return Config(source, "", "", model)
    }
    if (source != "custom") throw AiFailure("CONFIG")
    val endpoint = AiPolicy.normalizeEndpoint(j.getString("endpoint"))
    val key = j.getString("apiKey")
    if (!allowEmptyKey || key.isNotEmpty()) AiPolicy.requireKey(key)
    return Config(source, endpoint, key, model)
  }
  private fun stored(): Config = vault.read()?.let { parse(it, false) } ?: Config("chat", "", "", "gpt-4o-mini-transcribe")
  fun readPublic(): String = stored().publicJson()
  fun write(json: String) {
    var next = parse(json, true)
    if (next.source == "custom" && next.apiKey.isEmpty()) {
      val old = stored()
      if (old.source != "custom" || old.endpoint != next.endpoint || old.apiKey.isEmpty()) throw AiFailure("CONFIG")
      next = next.copy(apiKey = old.apiKey)
    }
    vault.write(next.json())
  }
  fun effective(): Config {
    val saved = stored()
    if (saved.source == "custom") return saved
    val configured = chat.read()?.let { AiPolicy.parseConfig(it) } ?: throw AiFailure("CONFIG")
    if (configured.endpoint != "https://api.openai.com") throw AiFailure("VOICE_CONFIG")
    return saved.copy(endpoint = configured.endpoint, apiKey = configured.apiKey)
  }
}
