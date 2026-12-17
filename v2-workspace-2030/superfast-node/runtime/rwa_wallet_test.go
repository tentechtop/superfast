package runtime_test

import (
	"crypto/sha256"
	"encoding/hex"
	"superfast-node/blockchain"
	vmprogram "superfast-node/programs/vm"
	"superfast-node/structure"
	"testing"
)

func TestRWALegacyWalletDeploymentRejected(t *testing.T) {
	assertLegacyWalletFixtureDeploymentRejected(t, "rwa-wallet.json", "issuer", "holder", "outsider")
}
func TestRWALegacyBootstrapRejectedAtomically(t *testing.T) {
	payerKey, payerPrivateKey := newSimulationSigner(t)
	programKey, _ := newSimulationSigner(t)
	blockhash := newTestHash(231)
	programData, err := vmprogram.RWAProgramData()
	if err != nil {
		t.Fatal(err)
	}
	legacy := newSimulationAccount(t, programKey, mustMinimumBalance(t, len(programData)), DefaultBuiltinProgramIDs.BPFLoader, true)
	legacy.Account.Data = programData
	accounts := []AddressedAccount{newSimulationAccount(t, payerKey, 100_000_000_000, DefaultBuiltinProgramIDs.System, false), legacy}
	hash := func(value string) string { sum := sha256.Sum256([]byte(value)); return hex.EncodeToString(sum[:]) }
	transaction, err := blockchain.NewBootstrapRWAAssetTransaction(blockchain.RWABootstrapParams{
		Payer:   structure.SuperfastKeyPair{PublicKey: payerKey, PrivateKey: payerPrivateKey},
		Program: programKey, AssetType: vmprogram.RWAAssetShare, Name: "Runtime Equity", Symbol: "RTEQ",
		MaxSupply: 1000, InitialSupply: 250, DocumentHash: hash("runtime-rwa-documents"),
		IdentityHash: hash("runtime-rwa-issuer-identity"), RecentBlockhash: blockhash,
	})
	if err != nil {
		t.Fatal(err)
	}
	assertLegacyWalletTransactionRejected(t, transaction, accounts, 231)
}
