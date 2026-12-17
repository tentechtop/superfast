package io.superfast.wallet.android.core;

import java.math.BigInteger;

/** All amounts stay integers; no floating point round trip is permitted. */
public final class Amounts {
    public static final int DECIMALS = 18;
    public static final BigInteger SCALE = BigInteger.TEN.pow(DECIMALS);
    private Amounts() {}

    public static BigInteger parseSfast(String value) {
        if (value == null || value.length() > 100 || !value.matches("(?:0|[1-9][0-9]*)(?:\\.[0-9]{1,18})?")) {
            throw new IllegalArgumentException("金额须为普通十进制正数，最多 18 位小数");
        }
        String[] parts = value.split("\\.", -1);
        String fraction = parts.length == 2 ? parts[1] : "";
        StringBuilder padded = new StringBuilder(fraction);
        while (padded.length() < DECIMALS) padded.append('0');
        BigInteger result = new BigInteger(parts[0]).multiply(SCALE).add(new BigInteger(padded.toString()));
        if (result.signum() <= 0 || result.bitLength() > 256) throw new IllegalArgumentException("金额必须大于零且不超过 uint256");
        return result;
    }

    public static BigInteger quantity(String value) {
        if (value == null || !value.matches("0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)") || value.length() > 66) {
            throw new IllegalArgumentException("节点返回的十六进制数量无效或超过 256 位");
        }
        return new BigInteger(value.substring(2), 16);
    }

    public static String formatSfast(BigInteger value) {
        if (value == null || value.signum() < 0) throw new IllegalArgumentException("余额必须是非负整数");
        BigInteger[] parts = value.divideAndRemainder(SCALE);
        String fraction = parts[1].toString();
        StringBuilder padded = new StringBuilder();
        for (int i = fraction.length(); i < DECIMALS; i++) padded.append('0');
        padded.append(fraction);
        int end = padded.length();
        while (end > 1 && padded.charAt(end - 1) == '0') end--;
        return parts[0] + "." + padded.substring(0, end);
    }
}

