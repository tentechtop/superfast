package verify_test

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"

	pointcandidate "superfast.local/bls-point-candidate"
	"superfast.local/bls-point-candidate/verify"
)

type keyVector struct {
	ID           string `json:"id"`
	PublicKeyHex string `json:"publicKeyHex"`
	PoPHex       string `json:"popHex"`
}

type popCase struct {
	ID       string  `json:"id"`
	KeyID    string  `json:"keyId"`
	ProofHex *string `json:"proofHex"`
	Accepted bool    `json:"accepted"`
}

type aggregateCase struct {
	ID           string   `json:"id"`
	KeyIDs       []string `json:"keyIds"`
	MessageHex   string   `json:"messageHex"`
	SignatureHex string   `json:"signatureHex"`
	Accepted     bool     `json:"accepted"`
}

type corpus struct {
	Format         string          `json:"format"`
	Version        string          `json:"version"`
	Keys           []keyVector     `json:"keys"`
	PoPCases       []popCase       `json:"popCases"`
	AggregateCases []aggregateCase `json:"aggregateCases"`
}

func decodeHex(t *testing.T, value string) []byte {
	t.Helper()
	raw, err := hex.DecodeString(value)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func newVerifier(t *testing.T) *verify.Verifier {
	t.Helper()
	v, err := verify.New(verify.DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func fixturePath(name, variable string) string {
	if configured := os.Getenv(variable); configured != "" {
		return configured
	}
	return filepath.Join("..", "..", "..", "vectors", "cryptography", "bls", name)
}

func loadCorpus(t *testing.T) corpus {
	t.Helper()
	raw, err := os.ReadFile(fixturePath("verify-v0.1.json", "SUPERFAST_BLS_VERIFY_VECTORS"))
	if err != nil {
		t.Fatal(err) // Missing independent fixtures must fail, never skip.
	}
	var c corpus
	if err := json.Unmarshal(raw, &c); err != nil {
		t.Fatal(err)
	}
	if c.Format != "superfast.f2.bls-verify-vectors.v1" || c.Version != verify.Version ||
		len(c.Keys) < 2 || len(c.PoPCases) < 2 || len(c.AggregateCases) < 2 {
		t.Fatal("missing, incompatible or empty independent corpus")
	}
	return c
}

func loadKeys(t *testing.T, v *verify.Verifier, c corpus) map[string]verify.VerifiedKey {
	t.Helper()
	keys := make(map[string]verify.VerifiedKey, len(c.Keys))
	for _, row := range c.Keys {
		if row.ID == "" {
			t.Fatal("empty fixture key ID")
		}
		if _, exists := keys[row.ID]; exists {
			t.Fatal("duplicate fixture key ID")
		}
		key, err := v.VerifyPoP(decodeHex(t, row.PublicKeyHex), decodeHex(t, row.PoPHex))
		if err != nil {
			t.Fatalf("fixture key %s PoP rejected: %v", row.ID, err)
		}
		keys[row.ID] = key
	}
	return keys
}

func selectedKeys(t *testing.T, all map[string]verify.VerifiedKey, ids []string) []verify.VerifiedKey {
	t.Helper()
	keys := make([]verify.VerifiedKey, len(ids))
	for i, id := range ids {
		key, found := all[id]
		if !found {
			t.Fatalf("unknown fixture key %s", id)
		}
		keys[i] = key
	}
	return keys
}

func acceptedNonemptyCase(t *testing.T, c corpus) aggregateCase {
	t.Helper()
	for _, row := range c.AggregateCases {
		if row.Accepted && len(row.KeyIDs) > 0 && row.MessageHex != "" {
			return row
		}
	}
	t.Fatal("no valid nonempty raw-message case")
	return aggregateCase{}
}

func requireCode(t *testing.T, err error, expected string) {
	t.Helper()
	var failure *verify.Error
	if !errors.As(err, &failure) || failure.Code != expected {
		t.Fatalf("want %s, got %v", expected, err)
	}
}

func TestFixedPoPVectors(t *testing.T) {
	v := newVerifier(t)
	c := loadCorpus(t)
	rows := make(map[string]keyVector, len(c.Keys))
	for _, row := range c.Keys {
		if _, exists := rows[row.ID]; exists {
			t.Fatal("duplicate fixture key ID")
		}
		rows[row.ID] = row
	}
	positive, negative := 0, 0
	seen := make(map[string]bool)
	for _, row := range c.PoPCases {
		if row.ID == "" || seen[row.ID] {
			t.Fatal("empty or duplicate PoP case ID")
		}
		seen[row.ID] = true
		if row.Accepted {
			positive++
		} else {
			negative++
		}
		t.Run(row.ID, func(t *testing.T) {
			keyRow, found := rows[row.KeyID]
			if !found {
				t.Fatal("unknown fixture key")
			}
			proofHex := keyRow.PoPHex
			if row.ProofHex != nil {
				proofHex = *row.ProofHex
			}
			key, err := v.VerifyPoP(decodeHex(t, keyRow.PublicKeyHex), decodeHex(t, proofHex))
			if (err == nil) != row.Accepted {
				t.Fatalf("accepted=%v, got %v", row.Accepted, err)
			}
			exported, exportErr := key.Bytes()
			if row.Accepted {
				if exportErr != nil || !bytes.Equal(exported[:], decodeHex(t, keyRow.PublicKeyHex)) {
					t.Fatal("verified key differs from exact canonical input")
				}
			} else {
				requireCode(t, exportErr, "UNVERIFIED_KEY")
				if exported != [48]byte{} {
					t.Fatal("failed proof returned partial key")
				}
			}
		})
	}
	if positive == 0 || negative == 0 {
		t.Fatal("corpus must test accepted and rejected cryptographic proofs")
	}
}

func TestFixedAggregateVectors(t *testing.T) {
	v := newVerifier(t)
	c := loadCorpus(t)
	all := loadKeys(t, v, c)
	positive, negative := 0, 0
	seen := make(map[string]bool)
	for _, row := range c.AggregateCases {
		if row.ID == "" || seen[row.ID] {
			t.Fatal("empty or duplicate aggregate case ID")
		}
		seen[row.ID] = true
		if row.Accepted {
			positive++
		} else {
			negative++
		}
		t.Run(row.ID, func(t *testing.T) {
			err := v.FastAggregateVerify(selectedKeys(t, all, row.KeyIDs),
				decodeHex(t, row.MessageHex), decodeHex(t, row.SignatureHex))
			if (err == nil) != row.Accepted {
				t.Fatalf("accepted=%v, got %v", row.Accepted, err)
			}
		})
	}
	if positive == 0 || negative == 0 {
		t.Fatal("corpus must test accepted and rejected aggregate statements")
	}
}

func TestStrictPointCarriersAtCryptographicEntrypoints(t *testing.T) {
	v := newVerifier(t)
	c := loadCorpus(t)
	all := loadKeys(t, v, c)
	row := acceptedNonemptyCase(t, c)
	keys := selectedKeys(t, all, row.KeyIDs)
	var points struct {
		Format  string `json:"format"`
		Version string `json:"version"`
		Vectors []struct {
			ID       string `json:"id"`
			Group    string `json:"group"`
			Hex      string `json:"hex"`
			Expected string `json:"expected"`
		} `json:"vectors"`
	}
	raw, err := os.ReadFile(fixturePath("point-v0.1.json", "SUPERFAST_POINT_VECTORS"))
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, &points); err != nil {
		t.Fatal(err)
	}
	if points.Format != "superfast.f2.point-vectors.v1" || points.Version != "0.1.0" || len(points.Vectors) != 28 {
		t.Fatal("missing independent point corpus")
	}
	for _, point := range points.Vectors {
		if point.Expected == "accepted" {
			continue
		}
		t.Run(point.ID, func(t *testing.T) {
			input := decodeHex(t, point.Hex)
			var key verify.VerifiedKey
			var err error
			if point.Group == "G1" {
				key, err = v.VerifyPoP(input, decodeHex(t, c.Keys[0].PoPHex))
				requireCode(t, err, "PUBLIC_KEY")
			} else if point.Group == "G2" {
				key, err = v.VerifyPoP(decodeHex(t, c.Keys[0].PublicKeyHex), input)
				requireCode(t, err, "PROOF")
				sigErr := v.FastAggregateVerify(keys, decodeHex(t, row.MessageHex), input)
				requireCode(t, sigErr, "SIGNATURE")
			} else {
				t.Fatal("unknown point group")
			}
			var pointErr *pointcandidate.Error
			if !errors.As(err, &pointErr) || pointErr.Code != point.Expected {
				t.Fatalf("point rejection: want %s, got %v", point.Expected, err)
			}
			_, exportErr := key.Bytes()
			requireCode(t, exportErr, "UNVERIFIED_KEY")
		})
	}
}

func TestZeroValuesLimitsAndEarlyRejections(t *testing.T) {
	v := newVerifier(t)
	c := loadCorpus(t)
	all := loadKeys(t, v, c)
	row := acceptedNonemptyCase(t, c)
	keys := selectedKeys(t, all, row.KeyIDs)
	message, signature := decodeHex(t, row.MessageHex), decodeHex(t, row.SignatureHex)
	invalid := []verify.Limits{
		{}, {MaxSigners: 1}, {MaxMessageBytes: 1},
		{MaxSigners: verify.HardMaxSigners + 1, MaxMessageBytes: 1},
		{MaxSigners: 1, MaxMessageBytes: verify.HardMaxMessageBytes + 1},
		{MaxSigners: ^uint32(0), MaxMessageBytes: ^uint32(0)},
	}
	for _, limits := range invalid {
		bad, err := verify.New(limits)
		requireCode(t, err, "LIMITS")
		if bad != nil {
			t.Fatal("invalid limits produced verifier")
		}
	}
	for _, uninitialized := range []*verify.Verifier{nil, new(verify.Verifier)} {
		key, err := uninitialized.VerifyPoP(nil, nil)
		requireCode(t, err, "UNINITIALIZED")
		_, err = key.Bytes()
		requireCode(t, err, "UNVERIFIED_KEY")
		requireCode(t, uninitialized.FastAggregateVerify(keys, message, signature), "UNINITIALIZED")
	}
	requireCode(t, v.FastAggregateVerify(nil, message, signature), "EMPTY_SIGNERS")
	requireCode(t, v.FastAggregateVerify([]verify.VerifiedKey{{}}, message, signature), "UNVERIFIED_KEY")
	requireCode(t, v.FastAggregateVerify([]verify.VerifiedKey{keys[0], {}}, message, signature), "UNVERIFIED_KEY")
	duplicate, err := v.VerifyPoP(decodeHex(t, c.Keys[0].PublicKeyHex), decodeHex(t, c.Keys[0].PoPHex))
	if err != nil {
		t.Fatal(err)
	}
	requireCode(t, v.FastAggregateVerify([]verify.VerifiedKey{all[c.Keys[0].ID], duplicate}, message, signature), "DUPLICATE_KEY")
	requireCode(t, v.FastAggregateVerify(make([]verify.VerifiedKey, verify.HardMaxSigners+1), nil, nil), "RESOURCE")
	requireCode(t, v.FastAggregateVerify([]verify.VerifiedKey{{}}, make([]byte, verify.HardMaxMessageBytes+1), nil), "RESOURCE")
	limits := verify.Limits{MaxSigners: uint32(len(keys)), MaxMessageBytes: uint32(len(message))}
	tight, err := verify.New(limits)
	if err != nil {
		t.Fatal(err)
	}
	limits.MaxSigners = 0 // The verifier must own its limits.
	limits.MaxMessageBytes = 0
	if err := tight.FastAggregateVerify(keys, message, signature); err != nil {
		t.Fatal("exact positive limits changed after caller mutation:", err)
	}
	requireCode(t, tight.FastAggregateVerify(keys, append(bytes.Clone(message), 0), nil), "RESOURCE")
	requireCode(t, tight.FastAggregateVerify(append(append([]verify.VerifiedKey{}, keys...), keys[0]), nil, nil), "RESOURCE")
}

func TestCopiesRawMessageAndNoImplicitPrehash(t *testing.T) {
	v := newVerifier(t)
	c := loadCorpus(t)
	all := loadKeys(t, v, c)
	row := acceptedNonemptyCase(t, c)
	keys := selectedKeys(t, all, row.KeyIDs)
	message, signature := decodeHex(t, row.MessageHex), decodeHex(t, row.SignatureHex)
	messageBefore, signatureBefore := bytes.Clone(message), bytes.Clone(signature)
	if err := v.FastAggregateVerify(keys, message, signature); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(message, messageBefore) || !bytes.Equal(signature, signatureBefore) {
		t.Fatal("verification mutated caller message or signature")
	}
	prehash := sha256.Sum256(message)
	if err := v.FastAggregateVerify(keys, prehash[:], signature); err == nil {
		t.Fatal("accepted SHA256 ID in place of the exact raw message")
	}
	alteredMessage := bytes.Clone(message)
	alteredMessage[0] ^= 1
	if err := v.FastAggregateVerify(keys, alteredMessage, signature); err == nil {
		t.Fatal("accepted a changed raw message")
	}
	for _, keyRow := range c.Keys {
		pk, pop := decodeHex(t, keyRow.PublicKeyHex), decodeHex(t, keyRow.PoPHex)
		pkBefore, popBefore := bytes.Clone(pk), bytes.Clone(pop)
		key, err := v.VerifyPoP(pk, pop)
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(pk, pkBefore) || !bytes.Equal(pop, popBefore) {
			t.Fatal("proof verification mutated caller point carriers")
		}
		pk[0] ^= 1
		pop[0] ^= 1
		exported, err := key.Bytes()
		if err != nil || !bytes.Equal(exported[:], pkBefore) {
			t.Fatal("verified key retained caller-owned bytes")
		}
		exported[0] ^= 1
		again, err := key.Bytes()
		if err != nil || !bytes.Equal(again[:], pkBefore) {
			t.Fatal("exported bytes mutate verified state")
		}
		if keyRow.ID == row.KeyIDs[0] {
			copiedKeys := append([]verify.VerifiedKey{}, keys...)
			copiedKeys[0] = key
			if err := v.FastAggregateVerify(copiedKeys, message, signature); err != nil {
				t.Fatal("input/export mutation changed a verified key:", err)
			}
		}
	}
}

func TestReadOnlyConcurrentVerification(t *testing.T) {
	v := newVerifier(t)
	c := loadCorpus(t)
	all := loadKeys(t, v, c)
	row := acceptedNonemptyCase(t, c)
	keys := selectedKeys(t, all, row.KeyIDs)
	message, signature := decodeHex(t, row.MessageHex), decodeHex(t, row.SignatureHex)
	var wg sync.WaitGroup
	errorsFound := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := 0; j < 4; j++ {
				if err := v.FastAggregateVerify(keys, message, signature); err != nil {
					errorsFound <- err
					return
				}
			}
		}()
	}
	wg.Wait()
	close(errorsFound)
	for err := range errorsFound {
		t.Error(err)
	}
}
