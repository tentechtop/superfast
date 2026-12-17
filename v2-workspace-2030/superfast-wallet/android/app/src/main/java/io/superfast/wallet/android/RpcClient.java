package io.superfast.wallet.android;

import io.superfast.wallet.android.core.NetworkConfig;
import io.superfast.wallet.android.core.Observer;
import io.superfast.wallet.android.core.Addresses;
import io.superfast.wallet.android.core.Amounts;
import io.superfast.wallet.android.core.WalletEngine;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.math.BigInteger;
import org.json.JSONArray;
import org.json.JSONObject;

/** Fixed native-wallet RPC operations. Never receives secrets and never asks a node to sign. */
public final class RpcClient implements Observer.Reader {
    private static final int MAX_RESPONSE = 1024 * 1024;
    private final NetworkConfig config;

    public RpcClient(NetworkConfig config) { this.config = config; }

    @Override public String evmChainId() throws Exception { return rpc("eth_chainId", new JSONArray()); }
    @Override public String blockNumber() throws Exception { return rpc("eth_blockNumber", new JSONArray()); }
    @Override public String balance(String address, String block) throws Exception {
        return rpc("eth_getBalance", new JSONArray().put(address).put(block));
    }
    @Override public String cosmosChainId() throws Exception {
        return request(config.rest + "/cosmos/base/tendermint/v1beta1/node_info", null).getJSONObject("default_node_info").getString("network");
    }
    @Override public String cometChainId() throws Exception {
        return request(config.cometRpc + "/status", null).getJSONObject("result").getJSONObject("node_info").getString("network");
    }

    public static final class TransferQuote {
        public final BigInteger nonce, gasPrice, gasLimit, balance;
        TransferQuote(BigInteger nonce, BigInteger gasPrice, BigInteger gasLimit, BigInteger balance) {
            this.nonce = nonce; this.gasPrice = gasPrice; this.gasLimit = gasLimit; this.balance = balance;
        }
    }

    public TransferQuote prepareNative(String from, String to, String amount) throws Exception {
        Addresses sender = Addresses.parse(from);
        Addresses recipient = Addresses.parse(to);
        BigInteger value = Amounts.parseSfast(amount);
        Observer.verify(config, this);
        requirePlainAccount(recipient.ethereum);
        BigInteger nonce = Amounts.quantity(rpc("eth_getTransactionCount", new JSONArray().put(sender.ethereum).put("pending")));
        BigInteger gasPrice = Amounts.quantity(rpc("eth_gasPrice", new JSONArray()));
        BigInteger gasLimit = estimate(sender.ethereum, recipient.ethereum, value);
        BigInteger balance = Amounts.quantity(balance(sender.ethereum, "pending"));
        if (balance.compareTo(value.add(gasPrice.multiply(gasLimit))) < 0) throw new IOException("余额不足以支付转账金额与最高手续费");
        Observer.verify(config, this);
        return new TransferQuote(nonce, gasPrice, gasLimit, balance);
    }

    public void recheckNative(WalletEngine.Approval approval) throws Exception {
        Observer.verify(config, this);
        requirePlainAccount(approval.to);
        BigInteger nonce = Amounts.quantity(rpc("eth_getTransactionCount", new JSONArray().put(approval.from).put("pending")));
        if (!nonce.equals(approval.nonce)) throw new IOException("账户 nonce 已变化，请重新预览确认");
        BigInteger currentGas = Amounts.quantity(rpc("eth_gasPrice", new JSONArray()));
        if (currentGas.compareTo(approval.gasPrice) > 0) throw new IOException("网络手续费已上升，请重新预览确认");
        if (estimate(approval.from, approval.to, approval.value).compareTo(approval.gasLimit) > 0) throw new IOException("Gas 估算已变化，请重新预览确认");
        BigInteger available = Amounts.quantity(balance(approval.from, "pending"));
        if (available.compareTo(approval.value.add(approval.maxFee)) < 0) throw new IOException("余额已经变化，请重新预览确认");
        Observer.verify(config, this);
    }

    public String broadcastNative(String rawTransaction) throws Exception {
        if (rawTransaction == null || !rawTransaction.matches("0x[0-9a-fA-F]{2,2048}")) throw new IOException("已签名交易格式无效");
        String expectedHash = WalletEngine.transactionHash(rawTransaction);
        String hash = rpc("eth_sendRawTransaction", new JSONArray().put(rawTransaction));
        if (!expectedHash.equalsIgnoreCase(hash)) throw new IOException("节点返回的交易哈希不匹配，请用本地哈希查询状态");
        return expectedHash;
    }

    public JSONObject transactionReceipt(String hash) throws Exception {
        if (hash == null || !hash.matches("0x[0-9a-fA-F]{64}")) throw new IOException("交易哈希无效");
        Observer.verify(config, this);
        Object value = rpcValue("eth_getTransactionReceipt", new JSONArray().put(hash));
        if (value == JSONObject.NULL || value == null) return null;
        if (!(value instanceof JSONObject)) throw new IOException("交易回执格式无效");
        JSONObject receipt = (JSONObject) value;
        if (!hash.equalsIgnoreCase(receipt.getString("transactionHash"))) throw new IOException("交易回执哈希不匹配");
        BigInteger status = Amounts.quantity(receipt.getString("status"));
        if (!status.equals(BigInteger.ZERO) && !status.equals(BigInteger.ONE)) throw new IOException("交易回执状态无效");
        Amounts.quantity(receipt.getString("blockNumber"));
        Amounts.quantity(receipt.getString("gasUsed"));
        Observer.verify(config, this);
        return receipt;
    }

    private void requirePlainAccount(String address) throws Exception {
        // eth_getCode is empty for precompiles too. Keep the low system-address range
        // outside this deliberately narrow, plain-account transfer entry point.
        if (new BigInteger(address.substring(2), 16).compareTo(BigInteger.valueOf(0xffff)) <= 0) {
            throw new IOException("不能向零地址或低位系统保留地址转账");
        }
        if (!"0x".equals(rpc("eth_getCode", new JSONArray().put(address).put("latest")))) {
            throw new IOException("本版本只支持普通账户原生转账，不能向合约账户发送");
        }
    }

    private BigInteger estimate(String from, String to, BigInteger value) throws Exception {
        JSONObject transaction = new JSONObject().put("from", from).put("to", to).put("value", "0x" + value.toString(16));
        BigInteger limit = Amounts.quantity(rpc("eth_estimateGas", new JSONArray().put(transaction)));
        if (limit.compareTo(BigInteger.valueOf(21000)) < 0 || limit.compareTo(BigInteger.valueOf(100000)) > 0) throw new IOException("原生转账 Gas 估算超出允许范围");
        return limit;
    }

    private String rpc(String method, JSONArray params) throws Exception {
        Object value = rpcValue(method, params);
        if (!(value instanceof String)) throw new IOException("RPC 缺少有效的查询结果");
        return (String) value;
    }

    private Object rpcValue(String method, JSONArray params) throws Exception {
        JSONObject payload = new JSONObject().put("jsonrpc", "2.0").put("id", 1).put("method", method).put("params", params);
        JSONObject result = request(config.evmRpc, payload);
        if (!"2.0".equals(result.optString("jsonrpc")) || !Integer.valueOf(1).equals(result.opt("id"))) throw new IOException("RPC 响应标识不匹配");
        if (result.has("error")) throw new IOException("节点返回 RPC 错误，余额尚未读取");
        if (!result.has("result")) throw new IOException("RPC 缺少有效的查询结果");
        return result.opt("result");
    }

    private JSONObject request(String url, JSONObject payload) throws Exception {
        if (Thread.currentThread().isInterrupted()) throw new IOException("查询已取消");
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(8000);
        connection.setReadTimeout(8000);
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setRequestProperty("Accept", "application/json");
        connection.setRequestProperty("Cache-Control", "no-store");
        try {
            if (payload != null) {
                byte[] bytes = payload.toString().getBytes(StandardCharsets.UTF_8);
                connection.setRequestMethod("POST");
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream output = connection.getOutputStream()) { output.write(bytes); }
            }
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw new IOException("节点 HTTP 状态 " + status + "；拒绝重定向或错误响应");
            long contentLength = connection.getContentLengthLong();
            if (contentLength > MAX_RESPONSE) throw new IOException("节点响应过大");
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    if (Thread.currentThread().isInterrupted()) throw new IOException("查询已取消");
                    if (output.size() + count > MAX_RESPONSE) throw new IOException("节点响应过大");
                    output.write(buffer, 0, count);
                }
                return new JSONObject(new String(output.toByteArray(), StandardCharsets.UTF_8));
            }
        } finally { connection.disconnect(); }
    }
}

