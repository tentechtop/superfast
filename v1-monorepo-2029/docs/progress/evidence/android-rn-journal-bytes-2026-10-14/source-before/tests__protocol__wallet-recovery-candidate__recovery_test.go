package walletrecovery

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"reflect"
	"strings"
	"testing"

	"golang.org/x/text/unicode/norm"
)

type officialVector struct {
	ID         string `json:"id"`
	EntropyHex string `json:"entropyHex"`
	Mnemonic   string `json:"mnemonic"`
	SeedHex    string `json:"seedHex"`
}

type officialFile struct {
	Format             string           `json:"format"`
	Version            string           `json:"version"`
	PublicTestDataOnly bool             `json:"publicTestDataOnly"`
	SourceCommit       string           `json:"sourceCommit"`
	Passphrase         string           `json:"passphrase"`
	Vectors            []officialVector `json:"vectors"`
}

type expectedIdentity struct {
	Profile      string `json:"profile"`
	Version      uint16 `json:"version"`
	Path         string `json:"path"`
	PublicKeyHex string `json:"publicKeyHex"`
	AddressHex   string `json:"addressHex"`
}

type recoveryVector struct {
	ID                 string            `json:"id"`
	PublicTestDataOnly bool              `json:"publicTestDataOnly"`
	MnemonicHex        string            `json:"mnemonicHex"`
	PassphraseHex      string            `json:"passphraseHex"`
	Index              uint32            `json:"index"`
	MaxMnemonicBytes   int               `json:"maxMnemonicBytes"`
	MaxPassphraseBytes int               `json:"maxPassphraseBytes"`
	ExpectedCode       string            `json:"expectedCode"`
	Expected           *expectedIdentity `json:"expected"`
}

type recoveryRelation struct {
	Relation string   `json:"relation"`
	IDs      []string `json:"ids"`
}

type recoveryFile struct {
	Format             string             `json:"format"`
	Version            string             `json:"version"`
	PublicTestDataOnly bool               `json:"publicTestDataOnly"`
	WordlistSHA256     string             `json:"wordlistSha256"`
	UnicodeVersion     string             `json:"unicodeVersion"`
	OfficialAnchors    []officialVector   `json:"officialAnchors"`
	Cases              []recoveryVector   `json:"cases"`
	Relations          []recoveryRelation `json:"relations"`
}

func readJSON(t *testing.T, path string, target any) {
	t.Helper()
	input, err := os.ReadFile(path)
	if err != nil {
		t.Fatal("public fixture read failed")
	}
	if err := json.Unmarshal(input, target); err != nil {
		t.Fatal("public fixture JSON failed")
	}
}

func hexBytes(t *testing.T, value string) []byte {
	t.Helper()
	result, err := hex.DecodeString(value)
	if err != nil {
		t.Fatal("public fixture hex failed")
	}
	return result
}

func independentFacts(t *testing.T) recoveryFile {
	t.Helper()
	var facts recoveryFile
	readJSON(t, "../../vectors/wallet/wallet-recovery-v0.1.json", &facts)
	if facts.Format != "superfast.f8.wallet-recovery-vectors.v1" || facts.Version != "0.1.0" ||
		!facts.PublicTestDataOnly || len(facts.OfficialAnchors) != 24 || len(facts.Cases) == 0 ||
		facts.WordlistSHA256 != "2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda" ||
		facts.UnicodeVersion != "15.0.0" {
		t.Fatal("independent public fixture metadata failed")
	}
	return facts
}

func expectRefusal(t *testing.T, identity PublicIdentity, err error, want string) {
	t.Helper()
	var failure *Error
	if !errors.As(err, &failure) || failure.Code != want || err.Error() != "walletrecovery: "+want {
		t.Fatalf("fixed refusal mismatch, want %s", want)
	}
	if identity != (PublicIdentity{}) {
		t.Fatal("failed derivation retained a nonzero public identity")
	}
}

func publicView(identity PublicIdentity) expectedIdentity {
	return expectedIdentity{
		Profile: identity.Profile, Version: identity.Version, Path: identity.Path,
		PublicKeyHex: hex.EncodeToString(identity.PublicKey[:]),
		AddressHex:   hex.EncodeToString(identity.Address[:]),
	}
}

func TestFixedUnicodeAndEnglishDictionary(t *testing.T) {
	digest := sha256.Sum256([]byte(englishWordlist))
	if norm.Version != "15.0.0" || len(englishWords) != 2048 ||
		hex.EncodeToString(digest[:]) != "2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda" {
		t.Fatal("candidate Unicode version or English dictionary size differs")
	}
	for index, word := range englishWords {
		if word == "" || (index > 0 && englishWords[index-1] >= word) {
			t.Fatal("candidate English dictionary ordering differs")
		}
		for _, letter := range word {
			if letter < 'a' || letter > 'z' {
				t.Fatal("candidate English dictionary is not lowercase ASCII")
			}
		}
	}
}

func TestOfficialBIP39PublicFacts(t *testing.T) {
	var facts officialFile
	readJSON(t, "../../vectors/wallet/official-bip39-english-v0.1.json", &facts)
	if facts.Format != "superfast.f8.official-bip39-public-vectors.v1" || facts.Version != "0.1.0" ||
		!facts.PublicTestDataOnly || len(facts.Vectors) != 24 || facts.Passphrase != "TREZOR" ||
		facts.SourceCommit != "b57a5ad77a981e743f4167ab2f7927a55c1e82a8" {
		t.Fatal("official public fixture metadata failed")
	}
	for _, vector := range facts.Vectors {
		t.Run(vector.ID, func(t *testing.T) {
			mnemonic := []byte(vector.Mnemonic)
			entropy := hexBytes(t, vector.EntropyHex)
			seedExpected := hexBytes(t, vector.SeedHex)
			if len(seedExpected) != 64 || len(entropy)*3/4 != len(strings.Fields(vector.Mnemonic)) {
				t.Fatal("official public fact widths failed")
			}
			if err := validateMnemonic(mnemonic); err != nil {
				t.Fatal("official checksum fact was refused")
			}
			seed := seedFromNormalized(mnemonic, []byte(facts.Passphrase))
			defer clear(seed)
			if !bytes.Equal(seed, seedExpected) {
				t.Fatal("official PBKDF2 seed fact differs")
			}
			t.Logf("OFFICIAL_PUBLIC_FACT id=%s words=%d checksumMatch=true seedMatch=true", vector.ID, len(strings.Fields(vector.Mnemonic)))
		})
	}
}

func TestIndependentRecoveryPublicFacts(t *testing.T) {
	facts := independentFacts(t)
	seen := make(map[string]bool)
	counts := make(map[int]bool)
	identities := make(map[string]PublicIdentity)
	for _, vector := range facts.Cases {
		if vector.ID == "" || seen[vector.ID] || !vector.PublicTestDataOnly {
			t.Fatal("independent public case identity failed")
		}
		seen[vector.ID] = true
		t.Run(vector.ID, func(t *testing.T) {
			mnemonic := hexBytes(t, vector.MnemonicHex)
			passphrase := hexBytes(t, vector.PassphraseHex)
			originalMnemonic := bytes.Clone(mnemonic)
			originalPassphrase := bytes.Clone(passphrase)
			identity, err := DerivePublic(mnemonic, passphrase, vector.Index, Limits{
				MaxMnemonicBytes: vector.MaxMnemonicBytes, MaxPassphraseBytes: vector.MaxPassphraseBytes,
			})
			if !bytes.Equal(mnemonic, originalMnemonic) || !bytes.Equal(passphrase, originalPassphrase) {
				t.Fatal("derivation changed caller input")
			}
			if vector.ExpectedCode != "OK" {
				if vector.Expected != nil {
					t.Fatal("refusal fact retained expected identity")
				}
				expectRefusal(t, identity, err, vector.ExpectedCode)
				t.Logf("RECOVERY_PUBLIC_FACT id=%s code=%s wholeZero=true", vector.ID, vector.ExpectedCode)
				return
			}
			if err != nil || vector.Expected == nil || publicView(identity) != *vector.Expected {
				t.Fatal("independent public identity fact differs")
			}
			counts[len(strings.Fields(string(mnemonic)))] = true
			identities[vector.ID] = identity
			output, err := json.Marshal(struct {
				ID string `json:"id"`
				expectedIdentity
			}{ID: vector.ID, expectedIdentity: publicView(identity)})
			if err != nil {
				t.Fatal("public result serialization failed")
			}
			t.Logf("RECOVERY_PUBLIC_FACT %s", output)
		})
	}
	for _, count := range []int{12, 15, 18, 21, 24} {
		if !counts[count] {
			t.Fatalf("missing independently expected %d-word identity", count)
		}
	}
	if len(facts.Relations) < 6 {
		t.Fatal("independent public relation count differs")
	}
	for index, relation := range facts.Relations {
		t.Run(fmt.Sprintf("relation-%d-%s", index, relation.Relation), func(t *testing.T) {
			if len(relation.IDs) < 2 || (relation.Relation != "equalIdentity" && relation.Relation != "differentAddress") {
				t.Fatal("independent public relation metadata failed")
			}
			for left := 0; left < len(relation.IDs); left++ {
				leftIdentity, ok := identities[relation.IDs[left]]
				if !ok {
					t.Fatal("relation references a missing successful identity")
				}
				for right := left + 1; right < len(relation.IDs); right++ {
					rightIdentity, ok := identities[relation.IDs[right]]
					if !ok {
						t.Fatal("relation references a missing successful identity")
					}
					if relation.Relation == "equalIdentity" && leftIdentity != rightIdentity {
						t.Fatal("canonical-equivalent recovery inputs produced different public identities")
					}
					if relation.Relation == "differentAddress" && leftIdentity.Address == rightIdentity.Address {
						t.Fatal("distinct recovery facts did not retain distinct addresses")
					}
				}
			}
		})
	}
}

func TestOfficialAnchorsAgree(t *testing.T) {
	facts := independentFacts(t)
	var official officialFile
	readJSON(t, "../../vectors/wallet/official-bip39-english-v0.1.json", &official)
	if !reflect.DeepEqual(facts.OfficialAnchors, official.Vectors) {
		t.Fatal("independent generation did not preserve all 24 official public anchors")
	}
}

func TestPublicValueAndInputIsolation(t *testing.T) {
	facts := independentFacts(t)
	for _, vector := range facts.Cases {
		if vector.ExpectedCode != "OK" {
			continue
		}
		mnemonic := hexBytes(t, vector.MnemonicHex)
		passphrase := hexBytes(t, vector.PassphraseHex)
		first, err := DerivePublic(mnemonic, passphrase, vector.Index, DefaultLimits())
		if err != nil {
			t.Fatal("copy boundary public fixture refused")
		}
		saved := first
		first.PublicKey[0] ^= 0xff
		first.Address[0] ^= 0xff
		first.Path = "changed"
		second, err := DerivePublic(mnemonic, passphrase, vector.Index, DefaultLimits())
		if err != nil || second != saved || first == saved {
			t.Fatal("public result mutation affected another value or derivation")
		}
		clear(mnemonic)
		clear(passphrase)
		if publicView(saved) != *vector.Expected || publicView(second) != *vector.Expected {
			t.Fatal("caller mutation affected public identity")
		}
		shape := reflect.TypeOf(saved)
		if shape.NumField() != 5 || shape.Field(3).Type != reflect.TypeOf([65]byte{}) ||
			shape.Field(4).Type != reflect.TypeOf([20]byte{}) {
			t.Fatal("public identity is not the five-field value contract")
		}
		return
	}
	t.Fatal("copy boundary requires an independent positive fact")
}

func TestNegativeLocalBudgets(t *testing.T) {
	for _, limits := range []Limits{{-1, 1024}, {1024, -1}} {
		identity, err := DerivePublic([]byte{0xff}, []byte{0}, hardened, limits)
		expectRefusal(t, identity, err, "LIMIT_CONFIG")
	}
}

func TestPrivateInvalidMasterSeam(t *testing.T) {
	for _, scalarHex := range []string{
		strings.Repeat("00", 32),
		"fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141",
		strings.Repeat("ff", 32),
	} {
		t.Run(scalarHex[:8], func(t *testing.T) {
			calls := 0
			mac := func(key, message []byte) [64]byte {
				calls++
				var output [64]byte
				copy(output[:32], hexBytes(t, scalarHex))
				return output
			}
			identity, err := deriveFromSeed(make([]byte, 64), 0, mac)
			expectRefusal(t, identity, err, "DERIVATION_INVALID")
			if calls != 1 {
				t.Fatal("invalid master key was silently retried")
			}
		})
	}
}

func TestPrivateInvalidChildSeam(t *testing.T) {
	for _, kind := range []string{"overflow", "zero-result"} {
		for stage := 1; stage <= 5; stage++ {
			t.Run(fmt.Sprintf("%s-step-%d", kind, stage), func(t *testing.T) {
				calls := 0
				mac := func(key, message []byte) [64]byte {
					calls++
					var output [64]byte
					if calls == 1 {
						output[31] = 1
					} else if calls == stage+1 {
						scalar := "fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141"
						if kind == "zero-result" {
							scalar = "fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364140"
						}
						copy(output[:32], hexBytes(t, scalar))
					}
					return output
				}
				identity, err := deriveFromSeed(make([]byte, 64), 17, mac)
				expectRefusal(t, identity, err, "DERIVATION_INVALID")
				if calls != stage+1 {
					t.Fatal("invalid child key was silently skipped or retried")
				}
			})
		}
	}
}

func TestPrivateZeroTweakLeadingZerosAndExactPath(t *testing.T) {
	seed := bytes.Repeat([]byte{0x31}, 64)
	seedBefore := bytes.Clone(seed)
	indices := [...]uint32{44 | hardened, 60 | hardened, hardened, 0, hardened - 1}
	compressed := hexBytes(t, "0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798")
	var retainedBuffers [][]byte
	calls := 0
	mac := func(key, message []byte) [64]byte {
		calls++
		var output [64]byte
		if calls == 1 {
			if string(key) != "Bitcoin seed" || !bytes.Equal(message, seed) {
				t.Fatal("master HMAC input differs")
			}
			output[31] = 1
		} else {
			stage := calls - 2
			if stage >= len(indices) || len(key) != 32 || len(message) != 37 ||
				binary.BigEndian.Uint32(message[33:]) != indices[stage] {
				t.Fatal("exact child HMAC index or layout differs")
			}
			if stage < 3 {
				if !bytes.Equal(message[:32], make([]byte, 32)) || message[32] != 1 {
					t.Fatal("leading-zero hardened key did not retain its full 32-byte width")
				}
			} else if !bytes.Equal(message[:33], compressed) {
				t.Fatal("non-hardened child did not use the compressed public key")
			}
			retainedBuffers = append(retainedBuffers, key, message)
			// IL stays zero: valid BIP32 tweak, not an invalid child or retry.
		}
		for i := 32; i < 64; i++ {
			output[i] = byte(calls)
		}
		return output
	}
	identity, err := deriveFromSeed(seed, hardened-1, mac)
	if err != nil || calls != 6 || identity.Path != "m/44'/60'/0'/0/2147483647" ||
		identity.Profile != Profile || identity.Version != 1 ||
		hex.EncodeToString(identity.PublicKey[:]) != "0479be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8" ||
		hex.EncodeToString(identity.Address[:]) != "7e5f4552091a69125d5dfcb7b8c2659029395bdf" {
		t.Fatal("zero-tweak public generator/address anchor or exact path differs")
	}
	if !bytes.Equal(seed, seedBefore) {
		t.Fatal("private seam modified its caller-owned public seed")
	}
	for _, buffer := range retainedBuffers {
		if !bytes.Equal(buffer, make([]byte, len(buffer))) {
			t.Fatal("controlled child chain or HMAC message was not cleared on return")
		}
	}
}
