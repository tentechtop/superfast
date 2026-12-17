package runtime_test

import (
	"superfast-node/internal/txverify"
	"superfast-node/structure"
	"testing"
)

func TestSignatureCacheDoesNotCacheReplayBlockhashOrAccountAuthority(t *testing.T) {
	source, secret := newSimulationSigner(t)
	destination := newTestPublicKey(222)
	hash := newTestHash(223)
	instruction, err := NewTransferInstruction(TransferParams{Lamports: 1000})
	data := mustSystemInstructionBytes(t, instruction, err)
	tx := signedSimulationTransaction(t, []AccountMeta{{PublicKey: source, IsSigner: true, IsWritable: true}, {PublicKey: destination, IsWritable: true}, {PublicKey: DefaultBuiltinProgramIDs.System}}, []PublicKey{source, destination}, data, hash, map[PublicKey][]byte{source: secret})
	cache := txverify.New(16)
	input := TransactionSimulationInput{Transaction: tx, Accounts: simulationAccounts(t, source, 100_000_000, destination, mustMinimumBalance(t, 0)), BlockhashQueue: newSimulationBlockhashQueue(t, hash, 1), CurrentSlot: 1, SignatureVerifier: cache}
	good, err := simulateWithDefaultPrograms(t, input)
	if err != nil || good.Status != structure.TransactionStatusConfirmed {
		t.Fatal("initial signed transfer failed", err, good.Error)
	}
	for _, mode := range []string{"replay", "old hash", "foreign fee payer"} {
		t.Run(mode, func(t *testing.T) {
			rejected := input
			switch mode {
			case "replay":
				id, _ := tx.TxIDString()
				rejected.ProcessedTxIDs = map[string]struct{}{id: {}}
			case "old hash":
				rejected.CurrentSlot = 1000
			case "foreign fee payer":
				rejected.Accounts = append([]AddressedAccount(nil), input.Accounts...)
				rejected.Accounts[0].Account.Owner = DefaultBuiltinProgramIDs.Token
			}
			result, e := simulateWithDefaultPrograms(t, rejected)
			if e != nil {
				t.Fatal(e)
			}
			if result.Status != structure.TransactionStatusFailed || result.Error == nil {
				t.Fatal("cached signature bypassed contextual check", mode)
			}
		})
	}
	hits, _ := cache.SignatureVerificationStats()
	if hits < 3 {
		t.Fatal("context failures did not exercise successful signature reuse")
	}
}
