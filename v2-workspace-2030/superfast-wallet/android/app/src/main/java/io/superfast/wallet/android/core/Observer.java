package io.superfast.wallet.android.core;

import java.math.BigInteger;

/** Shared query orchestration, independently tested without Android or real accounts. */
public final class Observer {
    public interface Reader {
        String evmChainId() throws Exception;
        String cosmosChainId() throws Exception;
        String cometChainId() throws Exception;
        String blockNumber() throws Exception;
        String balance(String address, String block) throws Exception;
    }

    public static final class Snapshot {
        public final BigInteger balance;
        public final BigInteger height;
        Snapshot(BigInteger balance, BigInteger height) { this.balance = balance; this.height = height; }
    }

    private Observer() {}

    public static void verify(NetworkConfig config, Reader reader) throws Exception {
        config.verifyIdentity(reader.evmChainId(), reader.cosmosChainId(), reader.cometChainId());
    }

    public static Snapshot read(NetworkConfig config, Addresses address, Reader reader) throws Exception {
        verify(config, reader);
        String block = reader.blockNumber();
        BigInteger height = Amounts.quantity(block);
        BigInteger balance = Amounts.quantity(reader.balance(address.ethereum, block));
        // Do not publish a result after a detectable endpoint chain switch.
        verify(config, reader);
        return new Snapshot(balance, height);
    }
}

