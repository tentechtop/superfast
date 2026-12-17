package io.superfast.wallet.android.core;

import java.math.BigInteger;
import java.util.Locale;

public final class CoreTests {
    private static int assertions;
    private static final String ETH = "0x1111111111111111111111111111111111111111";
    private static final String BECH = "superfast1zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg32wq024";
    private interface Checked { void run() throws Exception; }
    private static void eq(Object expected, Object actual) {
        assertions++;
        if (!expected.equals(actual)) throw new AssertionError("Expected " + expected + ", actual " + actual);
    }
    private static void rejects(Checked action) throws Exception {
        assertions++;
        try { action.run(); } catch (IllegalArgumentException expected) { return; }
        throw new AssertionError("Invalid input was accepted");
    }
    private static NetworkConfig network() { return new NetworkConfig("superfast-local-12345", "http://127.0.0.1:8545", "http://127.0.0.1:1317", "http://127.0.0.1:26657"); }

    public static void main(String[] args) throws Exception {
        eq("0.0", Amounts.formatSfast(BigInteger.ZERO));
        eq("0.000000000000000001", Amounts.formatSfast(BigInteger.ONE));
        eq("1.0", Amounts.formatSfast(Amounts.SCALE));
        eq("1.000000000000000001", Amounts.formatSfast(Amounts.SCALE.add(BigInteger.ONE)));
        eq("10000000000.000000000000000001", Amounts.formatSfast(new BigInteger("10000000000000000000000000001")));
        eq("115792089237316195423570985008687907853269984665640564039457.584007913129639935", Amounts.formatSfast(BigInteger.ONE.shiftLeft(256).subtract(BigInteger.ONE)));
        eq(BigInteger.valueOf(12345), Amounts.quantity("0x3039"));
        for (String bad : new String[]{"0x", "0X1", "0x00", "0x01", "-1", "1", "0xg", "0x1 "}) rejects(() -> Amounts.quantity(bad));
        rejects(() -> Amounts.quantity("0x1" + "0".repeat(64)));
        rejects(() -> Amounts.formatSfast(BigInteger.valueOf(-1)));

        // Golden address vectors independently produced by the Cosmos adapter's @cosmjs/encoding.
        eq(BECH, Addresses.parse(ETH).cosmos);
        eq(ETH, Addresses.parse(BECH).ethereum);
        eq(ETH, Addresses.parse(BECH.toUpperCase(Locale.ROOT)).ethereum);
        eq("superfast1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqcshjl8", Addresses.parse("0x0000000000000000000000000000000000000000").cosmos);
        eq("superfast1qqqsyqcyq5rqwzqfpg9scrgwpugpzysng9xhfr", Addresses.parse("0x000102030405060708090a0b0c0d0e0f10111213").cosmos);
        for (String bad : new String[]{"", "0x11", "0x" + "g".repeat(40), BECH.substring(0, BECH.length() - 1) + "q", "Superfast" + BECH.substring(9), BECH.replace("superfast", "cosmos"), BECH + "q"}) rejects(() -> Addresses.parse(bad));

        NetworkConfig config = network();
        eq(BigInteger.valueOf(12345), config.evmChainId);
        eq("0x3039", config.evmChainIdHex());
        config.verifyIdentity("0x3039", "superfast-local-12345", "superfast-local-12345");
        rejects(() -> config.verifyIdentity("0x303a", config.cosmosChainId, config.cosmosChainId));
        rejects(() -> config.verifyIdentity("0x3039", "superfast-12345", config.cosmosChainId));
        rejects(() -> config.verifyIdentity("0x3039", config.cosmosChainId, "superfast-local-1"));
        for (String id : new String[]{"superfast-0", "superfast-01", "superfast-dev-1", "superfast-local-1234567890123456", "ethereum-1", "superfast--1"}) rejects(() -> new NetworkConfig(id, config.evmRpc, config.rest, config.cometRpc));
        for (String endpoint : new String[]{"https://rpc.example.test", "https://rpc.example.test/subpath", "http://localhost:8545", "http://127.1.2.3:8545", "http://[::1]:8545", "http://10.0.2.2:8545", "http://192.168.1.2:8545", "http://172.16.0.1:8545", "http://172.31.255.254:8545"}) eq(endpoint, NetworkConfig.endpoint(endpoint + "/"));
        for (String endpoint : new String[]{"http://8.8.8.8", "http://rpc.example.test", "http://172.32.0.1", "http://169.254.169.254", "http://192.168.1.256", "http://127.0.0.01", "https://user:secret@rpc.test", "https://rpc.test?a=1", "https://rpc.test#hash", "file:///etc/test", "https://rpc.test:0", "https://rpc.test:65536", "https://rpc.test:-1", "https://"}) rejects(() -> NetworkConfig.endpoint(endpoint));

        FakeReader valid = new FakeReader();
        Observer.Snapshot snapshot = Observer.read(config, Addresses.parse(ETH), valid);
        eq(new BigInteger("1000000000000000001"), snapshot.balance);
        eq(BigInteger.valueOf(42), snapshot.height);
        eq(1, valid.balanceCalls);
        eq("0x2a", valid.queriedBlock);
        eq(2, valid.identityReads);

        FakeReader wrongChain = new FakeReader(); wrongChain.evm = "0x1";
        rejects(() -> Observer.read(config, Addresses.parse(ETH), wrongChain));
        eq(0, wrongChain.balanceCalls);
        FakeReader wrongRest = new FakeReader(); wrongRest.rest = "superfast-12345";
        rejects(() -> Observer.read(config, Addresses.parse(ETH), wrongRest));
        eq(0, wrongRest.balanceCalls);
        FakeReader wrongComet = new FakeReader(); wrongComet.comet = "superfast-local-22222";
        rejects(() -> Observer.read(config, Addresses.parse(ETH), wrongComet));
        eq(0, wrongComet.balanceCalls);
        FakeReader switched = new FakeReader(); switched.switchAfterBalance = true;
        rejects(() -> Observer.read(config, Addresses.parse(ETH), switched));
        eq(1, switched.balanceCalls);
        FakeReader invalidBalance = new FakeReader(); invalidBalance.amount = "0x00";
        rejects(() -> Observer.read(config, Addresses.parse(ETH), invalidBalance));
        FakeReader invalidHeight = new FakeReader(); invalidHeight.height = "latest";
        rejects(() -> Observer.read(config, Addresses.parse(ETH), invalidHeight));
        eq(0, invalidHeight.balanceCalls);
        System.out.println("PASS: " + assertions + " assertions (precision, addresses, endpoints, identity and query ordering)");
    }

    private static final class FakeReader implements Observer.Reader {
        String evm = "0x3039", rest = "superfast-local-12345", comet = "superfast-local-12345";
        String amount = "0xde0b6b3a7640001", height = "0x2a", queriedBlock;
        int balanceCalls, identityReads;
        boolean switchAfterBalance;
        public String evmChainId() { identityReads++; return switchAfterBalance && balanceCalls > 0 ? "0x2" : evm; }
        public String cosmosChainId() { return rest; }
        public String cometChainId() { return comet; }
        public String blockNumber() { return height; }
        public String balance(String address, String block) { balanceCalls++; queriedBlock = block; eq(ETH, address); return amount; }
    }
}

