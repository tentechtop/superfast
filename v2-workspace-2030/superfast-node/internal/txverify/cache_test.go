package txverify

import (
	"crypto/sha256"
	"superfast-node/structure"
	"sync"
	"testing"
)

func signedFixture(t testing.TB, n byte) (structure.Transaction, structure.SuperfastKeyPair) {
	t.Helper()
	seed := sha256.Sum256([]byte("synthetic-signature-cache-only"))
	key, err := structure.KeyPairFromSeed(seed[:])
	if err != nil {
		t.Fatal(err)
	}
	instruction, err := structure.NewTransferInstruction(structure.TransferParams{Lamports: uint64(n) + 1})
	if err != nil {
		t.Fatal(err)
	}
	data, err := instruction.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	tx := structure.Transaction{RecentBlockhash: structure.Hash{1}, Accounts: []structure.AccountMeta{{PublicKey: key.PublicKey, IsSigner: true, IsWritable: true}, {PublicKey: structure.PublicKey{2}, IsWritable: true}, {PublicKey: structure.DefaultBuiltinProgramIDs.System}}, Instructions: []structure.CompiledInstruction{{ProgramIDIndex: 2, AccountIndexes: []uint8{0, 1}, Data: data}}}
	tx, err = tx.Sign(map[structure.PublicKey][]byte{key.PublicKey: key.PrivateKey})
	if err != nil {
		t.Fatal(err)
	}
	return tx, key
}

func TestCacheBindsSignedMessageAllSignaturesAndOwnsNoInput(t *testing.T) {
	cache := New(2)
	tx, _ := signedFixture(t, 1)
	if valid, err := cache.VerifySignatures(tx); err != nil || !valid {
		t.Fatal(err)
	}
	metadata := tx.Clone()
	metadata.Fee = 99999
	metadata.SubmitTime = 12
	if valid, err := cache.VerifySignatures(metadata); err != nil || !valid {
		t.Fatal(err)
	}
	hits, misses := cache.SignatureVerificationStats()
	if hits != 1 || misses != 1 {
		t.Fatal("expected exact-wire reuse")
	}
	forged := tx.Clone()
	forged.Instructions[0].Data[4] ^= 1
	originalID, _ := tx.TxIDString()
	forgedID, _ := forged.TxIDString()
	if originalID != forgedID {
		t.Fatal("fixture did not reuse signature ID")
	}
	for i := 0; i < 2; i++ {
		if valid, _ := cache.VerifySignatures(forged); valid {
			t.Fatal("changed message inherited known signature validity")
		}
	}
	_, misses = cache.SignatureVerificationStats()
	if misses != 3 {
		t.Fatal("negative verification was cached")
	}
	badSignature := tx.Clone()
	badSignature.Signatures[0][0] ^= 1
	if valid, _ := cache.VerifySignatures(badSignature); valid {
		t.Fatal("changed signature hit cache")
	}
	for n := byte(2); n < 5; n++ {
		other, _ := signedFixture(t, n)
		if valid, err := cache.VerifySignatures(other); err != nil || !valid {
			t.Fatal(err)
		}
	}
	if len(cache.valid) > 2 || len(cache.order) > 2 {
		t.Fatal("unbounded signature cache")
	}
}

func TestCacheConcurrentReuseAndLaterSourceMutation(t *testing.T) {
	cache := New(16)
	tx, _ := signedFixture(t, 7)
	if valid, err := cache.VerifySignatures(tx); err != nil || !valid {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for i := 0; i < 32; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if valid, err := cache.VerifySignatures(tx); err != nil || !valid {
				t.Errorf("concurrent verification %v", err)
			}
		}()
	}
	wg.Wait()
	if hits, _ := cache.SignatureVerificationStats(); hits != 32 {
		t.Fatal("concurrent successful cache miss")
	}
	tx.Instructions[0].Data[4] ^= 1
	if valid, _ := cache.VerifySignatures(tx); valid {
		t.Fatal("caller mutation changed cached proof")
	}
}

func TestCacheBindsEveryCosignature(t *testing.T) {
	tx, first := signedFixture(t, 10)
	seed := sha256.Sum256([]byte("synthetic-second-signer"))
	second, err := structure.KeyPairFromSeed(seed[:])
	if err != nil {
		t.Fatal(err)
	}
	tx.Accounts[1].PublicKey = second.PublicKey
	tx.Accounts[1].IsSigner = true
	tx, err = tx.Sign(map[structure.PublicKey][]byte{first.PublicKey: first.PrivateKey, second.PublicKey: second.PrivateKey})
	if err != nil {
		t.Fatal(err)
	}
	cache := New(4)
	if valid, err := cache.VerifySignatures(tx); err != nil || !valid {
		t.Fatal(err)
	}
	forged := tx.Clone()
	forged.Signatures[1][0] ^= 1
	firstID, _ := tx.TxIDString()
	secondID, _ := forged.TxIDString()
	if firstID != secondID {
		t.Fatal("fixture did not retain first signature ID")
	}
	if valid, _ := cache.VerifySignatures(forged); valid {
		t.Fatal("changed second signature reused first signature proof")
	}
}
