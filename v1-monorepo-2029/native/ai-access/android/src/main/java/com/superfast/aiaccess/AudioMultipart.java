package com.superfast.aiaccess;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Streams the entire recording. No audio byte arrays cross the RN bridge. */
final class AudioMultipart {
  interface Check { void run(); }
  private final byte[] prefix;
  private final byte[] suffix;
  final String contentType;
  AudioMultipart(String boundary, String model) {
    if (!boundary.matches("[A-Za-z0-9-]+") || !model.matches("[A-Za-z0-9][A-Za-z0-9._:/-]*"))
      throw new IllegalArgumentException("CONFIG");
    contentType = "multipart/form-data; boundary=" + boundary;
    prefix = ("--" + boundary + "\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\n" + model +
      "\r\n--" + boundary + "\r\nContent-Disposition: form-data; name=\"response_format\"\r\n\r\njson" +
      "\r\n--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"speech.m4a\"\r\n" +
      "Content-Type: audio/mp4\r\n\r\n").getBytes(StandardCharsets.UTF_8);
    suffix = ("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.US_ASCII);
  }
  long length(long audioBytes) {
    if (audioBytes <= 0 || audioBytes > Long.MAX_VALUE - prefix.length - suffix.length)
      throw new IllegalArgumentException("RECORDING");
    return audioBytes + prefix.length + suffix.length;
  }
  void write(InputStream audio, OutputStream output, long expected, Check check) throws IOException {
    check.run(); output.write(prefix);
    byte[] buffer = new byte[8192];
    long count = 0;
    try {
      while (true) {
        check.run(); int read = audio.read(buffer);
        if (read == -1) break;
        if (read == 0) continue;
        if (count > expected - read) throw new IOException("RECORDING");
        output.write(buffer, 0, read); count += read;
      }
      if (count != expected) throw new IOException("RECORDING");
      check.run(); output.write(suffix); check.run();
    } finally { java.util.Arrays.fill(buffer, (byte) 0); }
  }
}
