package com.superfast.walletcustody;

import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** Package-private controlled native-view buffer. Never a model/RN/string API. */
final class SecretBuffer {
  private final char[] value = new char[1024];
  private int length;
  interface Chars { void use(char[] chars, int length); }
  synchronized void draw(Chars consumer) { consumer.use(value, length); }
  synchronized boolean append(int codePoint) {
    if (!Character.isValidCodePoint(codePoint) || codePoint >= 0xd800 && codePoint <= 0xdfff) return false;
    int n = Character.charCount(codePoint);
    if (length + n > value.length) return false;
    length += Character.toChars(codePoint, value, length); return true;
  }
  synchronized void backspace() {
    if (length == 0) return;
    value[--length] = 0;
    if (length > 0 && Character.isHighSurrogate(value[length - 1])) value[--length] = 0;
  }
  synchronized void clear() { Arrays.fill(value, '\0'); length = 0; }
  synchronized byte[] utf8() throws CharacterCodingException {
    ByteBuffer bytes = StandardCharsets.UTF_8.newEncoder().onMalformedInput(CodingErrorAction.REPORT)
        .onUnmappableCharacter(CodingErrorAction.REPORT).encode(CharBuffer.wrap(value, 0, length));
    try {
      if (bytes.remaining() > 1024) throw new CharacterCodingException();
      byte[] owned = new byte[bytes.remaining()]; bytes.get(owned); return owned;
    } finally { if (bytes.hasArray()) Arrays.fill(bytes.array(), (byte) 0); }
  }
  synchronized void replaceUtf8(byte[] bytes) throws CharacterCodingException {
    clear();
    CharBuffer decoded = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
        .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes));
    try {
      if (decoded.remaining() > value.length) throw new CharacterCodingException();
      length = decoded.remaining(); decoded.get(value, 0, length);
    } finally { if (decoded.hasArray()) Arrays.fill(decoded.array(), '\0'); }
  }
  synchronized long unsignedNumber(int radix, long maximum) {
    if (length == 0) return -1;
    long number = 0;
    for (int i = 0; i < length; ++i) {
      int digit = Character.digit(value[i], radix);
      if (digit < 0 || number > (maximum - digit) / radix) return -1;
      number = number * radix + digit;
    }
    return number <= maximum ? number : -1;
  }
}
