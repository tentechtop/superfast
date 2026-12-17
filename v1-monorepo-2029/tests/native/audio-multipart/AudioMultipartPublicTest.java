package com.superfast.aiaccess;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.zip.CRC32;

public final class AudioMultipartPublicTest {
  private static int checks;
  private static void require(boolean value) { checks++; if (!value) throw new AssertionError("check " + checks); }
  private static void fails(Runnable run) { boolean refused = false; try { run.run(); } catch (Exception e) { refused = true; } require(refused); }
  public static void main(String[] args) throws Exception {
    AudioMultipart p = new AudioMultipart("public-boundary", "gpt-4o-mini-transcribe");
    byte[] audio = new byte[4900024];
    for (int i = 0; i < audio.length; i++) audio[i] = (byte)(i * 17 + 11);
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    p.write(new ByteArrayInputStream(audio), out, audio.length, () -> {});
    byte[] full = out.toByteArray();
    require(full.length == p.length(audio.length));
    String head = new String(full, 0, full.length - audio.length - 23, StandardCharsets.UTF_8);
    require(head.contains("name=\"model\"\r\n\r\ngpt-4o-mini-transcribe\r\n"));
    require(head.contains("name=\"response_format\"\r\n\r\njson\r\n"));
    byte[] marker = "Content-Type: audio/mp4\r\n\r\n".getBytes(StandardCharsets.UTF_8);
    int start = -1;
    outer: for (int i = 0; i <= full.length - marker.length; i++) {
      for (int j = 0; j < marker.length; j++) if (full[i+j] != marker[j]) continue outer;
      start = i + marker.length; break;
    }
    require(start > 0);
    require(Arrays.equals(audio, Arrays.copyOfRange(full, start, start + audio.length)));
    require(new String(full, start + audio.length, full.length - start - audio.length, StandardCharsets.US_ASCII).equals("\r\n--public-boundary--\r\n"));
    require(p.contentType.equals("multipart/form-data; boundary=public-boundary"));
    fails(() -> new AudioMultipart("bad\r\nInjected", "valid"));
    fails(() -> new AudioMultipart("valid", "bad\r\nInjected"));
    fails(() -> p.length(0));
    fails(() -> p.length(Long.MAX_VALUE));
    for (long declared : new long[]{audio.length - 1, audio.length + 1}) {
      boolean refused = false;
      try { p.write(new ByteArrayInputStream(audio), new ByteArrayOutputStream(), declared, () -> {}); } catch (IOException e) { refused = true; }
      require(refused);
    }
    int[] calls = {0};
    boolean cancelled = false;
    ByteArrayOutputStream partial = new ByteArrayOutputStream();
    try { p.write(new ByteArrayInputStream(audio), partial, audio.length, () -> { if (++calls[0] == 4) throw new IllegalStateException("CANCELLED"); }); }
    catch (IllegalStateException e) { cancelled = true; }
    require(cancelled && partial.size() < full.length);
    CRC32 crc = new CRC32(); crc.update(audio);
    System.out.println("PASS audio multipart checks=" + checks + " publicAudioBytes=" + audio.length + " crc32=" + Long.toHexString(crc.getValue()));
  }
}
