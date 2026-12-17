package com.superfast.aiaccess

import android.util.JsonReader
import android.util.JsonToken
import java.io.StringReader
import java.net.URI
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import org.json.JSONObject

internal class AiFailure(val code: String) : Exception(code)

internal data class AiConfig(
  val endpoint: String,
  val apiKey: String,
  val model: String,
  val effort: String,
) {
  fun json(): String = JSONObject()
    .put("endpoint", endpoint).put("apiKey", apiKey)
    .put("model", model).put("effort", effort).toString()
}

internal object AiPolicy {
  const val CONFIG_LIMIT = 32768
  const val TOTAL_TIMEOUT_MS = 60000L
  private val fields = setOf("endpoint", "apiKey", "model", "effort")
  private val efforts = setOf("default", "none", "minimal", "low", "medium", "high", "xhigh", "max")
  private val modelPattern = Regex("[A-Za-z0-9][A-Za-z0-9._:/-]*")

  fun requireKey(key: String) {
    if (key.length !in 8..8192 || key.any { it.code !in 33..126 }) throw AiFailure("AI_CONFIG")
  }

  fun parseConfig(json: String): AiConfig {
    if (json.toByteArray(Charsets.UTF_8).size > CONFIG_LIMIT) throw AiFailure("AI_CONFIG")
    try {
      val values = HashMap<String, String>()
      JsonReader(StringReader(json)).use { reader ->
        reader.isLenient = false
        if (reader.peek() != JsonToken.BEGIN_OBJECT) throw AiFailure("AI_CONFIG")
        reader.beginObject()
        while (reader.hasNext()) {
          val name = reader.nextName()
          if (name !in fields || values.containsKey(name) || reader.peek() != JsonToken.STRING) {
            throw AiFailure("AI_CONFIG")
          }
          values[name] = reader.nextString()
        }
        reader.endObject()
        if (reader.peek() != JsonToken.END_DOCUMENT || values.keys != fields) throw AiFailure("AI_CONFIG")
      }
      val endpoint = normalizeEndpoint(values.getValue("endpoint"))
      val key = values.getValue("apiKey")
      requireKey(key)
      val model = values.getValue("model")
      if (model.isNotEmpty() && !modelPattern.matches(model)) throw AiFailure("AI_CONFIG")
      val effort = values.getValue("effort")
      if (effort !in efforts) throw AiFailure("AI_CONFIG")
      return AiConfig(endpoint, key, model, effort)
    } catch (failure: AiFailure) {
      throw failure
    } catch (_: Throwable) {
      throw AiFailure("AI_CONFIG")
    }
  }

  private fun uri(value: String): URI {
    if (value.isEmpty() || value.length > 2048 || value.any { it.code <= 32 || it.code == 127 }) {
      throw AiFailure("AI_CONFIG")
    }
    val parsed = try { URI(value) } catch (_: Throwable) { throw AiFailure("AI_CONFIG") }
    val scheme = parsed.scheme?.lowercase() ?: throw AiFailure("AI_CONFIG")
    val host = parsed.host?.lowercase() ?: throw AiFailure("AI_CONFIG")
    if (parsed.isOpaque || parsed.rawUserInfo != null || parsed.rawQuery != null || parsed.rawFragment != null ||
      parsed.rawAuthority == null || parsed.port !in -1..65535 || parsed.port == 0 ||
      (scheme != "https" && scheme != "http") ||
      (scheme == "http" && host !in setOf("127.0.0.1", "localhost", "::1", "[::1]"))) {
      throw AiFailure("AI_CONFIG")
    }
    return parsed
  }

  fun normalizeEndpoint(value: String): String {
    val parsed = uri(value)
    if (parsed.rawPath !in setOf("", "/", "/v1", "/v1/")) throw AiFailure("AI_CONFIG")
    return URI(parsed.scheme.lowercase(), null, parsed.host.lowercase(), parsed.port, null, null, null).toASCIIString()
  }

  fun requestUri(value: String, method: String): URI {
    val parsed = uri(value)
    if ((method != "GET" || parsed.rawPath != "/v1/models") &&
      (method != "POST" || parsed.rawPath !in setOf("/v1/chat/completions", "/v1/responses"))) throw AiFailure("AI_CONFIG")
    return parsed
  }

  fun strictUtf8(bytes: ByteArray): String = Charsets.UTF_8.newDecoder()
    .onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
    .decode(ByteBuffer.wrap(bytes)).toString()

  /** Includes decoded JSON strings: escaping a key cannot place it in the body. */
  fun validateBody(body: String, key: String) {
    if (body.isEmpty() || body.contains(key)) {
      throw AiFailure("AI_CONFIG")
    }
    try {
      fun value(reader: JsonReader, depth: Int) {
        if (depth > 24) throw AiFailure("AI_CONFIG")
        when (reader.peek()) {
          JsonToken.BEGIN_OBJECT -> {
            reader.beginObject()
            val names = HashSet<String>()
            while (reader.hasNext()) {
              val name = reader.nextName()
              if (!names.add(name) || name.contains(key)) throw AiFailure("AI_CONFIG")
              value(reader, depth + 1)
            }
            reader.endObject()
          }
          JsonToken.BEGIN_ARRAY -> {
            reader.beginArray()
            while (reader.hasNext()) value(reader, depth + 1)
            reader.endArray()
          }
          JsonToken.STRING -> if (reader.nextString().contains(key)) throw AiFailure("AI_CONFIG")
          JsonToken.NUMBER -> reader.nextString()
          JsonToken.BOOLEAN -> reader.nextBoolean()
          JsonToken.NULL -> reader.nextNull()
          else -> throw AiFailure("AI_CONFIG")
        }
      }
      JsonReader(StringReader(body)).use { reader ->
        reader.isLenient = false
        if (reader.peek() != JsonToken.BEGIN_OBJECT) throw AiFailure("AI_CONFIG")
        value(reader, 0)
        if (reader.peek() != JsonToken.END_DOCUMENT) throw AiFailure("AI_CONFIG")
      }
    } catch (failure: AiFailure) {
      throw failure
    } catch (_: Throwable) {
      throw AiFailure("AI_CONFIG")
    }
  }
}
