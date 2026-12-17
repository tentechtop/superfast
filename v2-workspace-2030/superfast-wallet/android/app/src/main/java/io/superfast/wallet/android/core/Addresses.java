package io.superfast.wallet.android.core;

import java.io.ByteArrayOutputStream;
import java.util.Locale;

/** Bech32 encoding of the SAME 20 EVM address bytes; no key derivation or signing. */
public final class Addresses {
    private static final String HRP = "superfast";
    private static final String CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
    private static final int[] GENERATORS = {0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3};
    public final String ethereum;
    public final String cosmos;

    private Addresses(byte[] bytes) {
        if (bytes.length != 20) throw new IllegalArgumentException("账户地址必须为 20 字节");
        StringBuilder hex = new StringBuilder("0x");
        for (byte b : bytes) hex.append(String.format(Locale.ROOT, "%02x", b & 255));
        ethereum = hex.toString();
        cosmos = encode(bytes);
    }

    public static Addresses parse(String value) {
        if (value == null) throw new IllegalArgumentException("请输入公开地址");
        if (value.matches("0x[0-9a-fA-F]{40}")) {
            byte[] bytes = new byte[20];
            for (int i = 0; i < bytes.length; i++) bytes[i] = (byte) Integer.parseInt(value.substring(2 + i * 2, 4 + i * 2), 16);
            return new Addresses(bytes);
        }
        return new Addresses(decode(value));
    }

    private static byte[] expand() {
        byte[] data = new byte[HRP.length() * 2 + 1];
        for (int i = 0; i < HRP.length(); i++) {
            data[i] = (byte) (HRP.charAt(i) >>> 5);
            data[i + HRP.length() + 1] = (byte) (HRP.charAt(i) & 31);
        }
        return data;
    }

    private static int polymod(byte[] data) {
        int checksum = 1;
        for (byte b : data) {
            int top = checksum >>> 25;
            checksum = ((checksum & 0x1ffffff) << 5) ^ (b & 255);
            for (int i = 0; i < 5; i++) if (((top >>> i) & 1) != 0) checksum ^= GENERATORS[i];
        }
        return checksum;
    }

    private static byte[] concat(byte[] a, byte[] b, int zeros) {
        byte[] out = new byte[a.length + b.length + zeros];
        System.arraycopy(a, 0, out, 0, a.length);
        System.arraycopy(b, 0, out, a.length, b.length);
        return out;
    }

    private static byte[] convert(byte[] bytes, int from, int to, boolean pad) {
        int acc = 0;
        int bits = 0;
        int mask = (1 << to) - 1;
        int maxAcc = (1 << (from + to - 1)) - 1;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (byte b : bytes) {
            int value = b & 255;
            if ((value >>> from) != 0) throw new IllegalArgumentException("地址编码超出范围");
            acc = ((acc << from) | value) & maxAcc;
            bits += from;
            while (bits >= to) { bits -= to; out.write((acc >>> bits) & mask); }
        }
        if (pad && bits > 0) out.write((acc << (to - bits)) & mask);
        else if (!pad && (bits >= from || ((acc << (to - bits)) & mask) != 0)) throw new IllegalArgumentException("地址存在非法填充");
        return out.toByteArray();
    }

    private static String encode(byte[] bytes) {
        byte[] data = convert(bytes, 8, 5, true);
        int checksum = polymod(concat(expand(), data, 6)) ^ 1;
        StringBuilder result = new StringBuilder(HRP + "1");
        for (byte b : data) result.append(CHARSET.charAt(b));
        for (int i = 0; i < 6; i++) result.append(CHARSET.charAt((checksum >>> (5 * (5 - i))) & 31));
        return result.toString();
    }

    private static byte[] decode(String input) {
        if (input.length() > 90 || (!input.equals(input.toLowerCase(Locale.ROOT)) && !input.equals(input.toUpperCase(Locale.ROOT)))) {
            throw new IllegalArgumentException("Bech32 地址长度或大小写无效");
        }
        String value = input.toLowerCase(Locale.ROOT);
        if (!value.startsWith(HRP + "1")) throw new IllegalArgumentException("请输入 0x 地址或 superfast1 账户地址");
        String payload = value.substring(HRP.length() + 1);
        if (payload.length() != 38) throw new IllegalArgumentException("superfast 账户地址长度无效");
        byte[] data = new byte[payload.length()];
        for (int i = 0; i < data.length; i++) {
            int digit = CHARSET.indexOf(payload.charAt(i));
            if (digit < 0) throw new IllegalArgumentException("Bech32 地址字符无效");
            data[i] = (byte) digit;
        }
        if (polymod(concat(expand(), data, 0)) != 1) throw new IllegalArgumentException("Bech32 地址校验和不匹配");
        byte[] content = new byte[data.length - 6];
        System.arraycopy(data, 0, content, 0, content.length);
        return convert(content, 5, 8, false);
    }
}
