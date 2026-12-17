package com.superfast.aiaccess;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;

/** Complete strict UTF-8 reception in chunks, with no configured byte/character cap. */
final class ChunkedUtf8Reader {
  interface Check { void run(); }
  private ChunkedUtf8Reader() { }
  static String read(InputStream input, Check check) throws IOException {
    Reader reader = new InputStreamReader(input, StandardCharsets.UTF_8.newDecoder()
        .onMalformedInput(CodingErrorAction.REPORT)
        .onUnmappableCharacter(CodingErrorAction.REPORT));
    char[] chunk = new char[8192];
    StringBuilder result = new StringBuilder();
    while (true) {
      check.run();
      int count = reader.read(chunk);
      check.run();
      if (count < 0) break;
      result.append(chunk, 0, count);
    }
    check.run();
    return result.toString();
  }
}
