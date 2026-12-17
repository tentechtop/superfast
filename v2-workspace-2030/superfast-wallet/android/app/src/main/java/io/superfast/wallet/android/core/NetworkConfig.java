package io.superfast.wallet.android.core;

import java.math.BigInteger;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;

/** The chain suffix is the EVM chain ID used by the sibling Cosmos project. */
public final class NetworkConfig {
    public final String cosmosChainId;
    public final BigInteger evmChainId;
    public final String evmRpc;
    public final String rest;
    public final String cometRpc;

    public NetworkConfig(String cosmosChainId, String evmRpc, String rest, String cometRpc) {
        if (cosmosChainId == null || !cosmosChainId.matches("superfast-(?:(?:local|testnet)-)?[1-9][0-9]{0,14}")) {
            throw new IllegalArgumentException("链 ID 应为 superfast-数字、superfast-local-数字或 superfast-testnet-数字");
        }
        this.cosmosChainId = cosmosChainId;
        this.evmChainId = new BigInteger(cosmosChainId.substring(cosmosChainId.lastIndexOf('-') + 1));
        this.evmRpc = endpoint(evmRpc);
        this.rest = endpoint(rest);
        this.cometRpc = endpoint(cometRpc);
    }

    public String evmChainIdHex() { return "0x" + evmChainId.toString(16); }

    public static String endpoint(String input) {
        try {
            if (input == null || input.length() > 2048) throw new IllegalArgumentException("接口地址过长或为空");
            URI uri = new URI(input);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (host == null || host.isEmpty() || uri.getRawUserInfo() != null || uri.getRawQuery() != null || uri.getRawFragment() != null
                || uri.getPort() == 0 || uri.getPort() > 65535 || !("https".equals(scheme) || "http".equals(scheme))) {
                throw new IllegalArgumentException("接口必须是无用户名、密码、查询参数的 HTTP(S) 地址");
            }
            if ("http".equals(scheme) && !isLocalLiteral(host)) {
                throw new IllegalArgumentException("公网接口必须使用 HTTPS；HTTP 仅限回环或私有 IPv4 地址");
            }
            String result = uri.toASCIIString();
            while (result.endsWith("/")) result = result.substring(0, result.length() - 1);
            return result;
        } catch (URISyntaxException ex) {
            throw new IllegalArgumentException("接口地址格式无效", ex);
        }
    }

    private static boolean isLocalLiteral(String host) {
        String lower = host.toLowerCase(Locale.ROOT);
        if (lower.equals("localhost") || lower.equals("[::1]") || lower.equals("::1")) return true;
        String[] parts = lower.split("\\.", -1);
        if (parts.length != 4) return false;
        int[] octets = new int[4];
        for (int i = 0; i < parts.length; i++) {
            if (!parts[i].matches("0|[1-9][0-9]{0,2}")) return false;
            octets[i] = Integer.parseInt(parts[i]);
            if (octets[i] > 255) return false;
        }
        return octets[0] == 127 || octets[0] == 10 || (octets[0] == 192 && octets[1] == 168)
            || (octets[0] == 172 && octets[1] >= 16 && octets[1] <= 31);
    }

    public void verifyIdentity(String evmId, String cosmosId, String cometId) {
        if (!evmChainId.equals(Amounts.quantity(evmId)) || !cosmosChainId.equals(cosmosId) || !cosmosChainId.equals(cometId)) {
            throw new IllegalArgumentException("链身份不一致：EVM、Cosmos REST、CometBFT 必须都匹配配置；已停止查询");
        }
    }
}

