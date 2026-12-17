// Package walletrecovery implements an isolated public-fact recovery candidate.
// It has no random generation, signing, persistence, network or secret-output API.
// Do not use this test module as a device secret host or load real wallet secrets.
package walletrecovery

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/sha512"
	_ "embed"
	"encoding/binary"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/decred/dcrd/dcrec/secp256k1/v4"
	"golang.org/x/crypto/pbkdf2"
	"golang.org/x/crypto/sha3"
	"golang.org/x/text/unicode/norm"
)

const (
	Profile                   = "superfast.bip39-bip32-evm-address.candidate"
	ProfileVersion     uint16 = 1
	MaxMnemonicBytes          = 1024
	MaxPassphraseBytes        = 1024
	hardened           uint32 = 1 << 31
)

// Limits are local input and normalization budgets. Zero values are invalid;
// callers may tighten the hard caps, never enlarge them.
type Limits struct {
	MaxMnemonicBytes   int
	MaxPassphraseBytes int
}

func DefaultLimits() Limits {
	return Limits{MaxMnemonicBytes: MaxMnemonicBytes, MaxPassphraseBytes: MaxPassphraseBytes}
}

// PublicIdentity is a complete value copy. It contains no seed, scalar, entropy,
// chain code, extended private key, chain state or permission to sign.
type PublicIdentity struct {
	Profile   string
	Version   uint16
	Path      string
	PublicKey [65]byte
	Address   [20]byte
}

// Error contains only a fixed refusal code, never inputs or provider exceptions.
type Error struct{ Code string }

func (e *Error) Error() string { return "walletrecovery: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

//go:embed english.txt
var englishWordlist string

// The embedded, source-bound public wordlist is not a caller-provided dictionary.
var englishWords = strings.Fields(englishWordlist)

// DerivePublic accepts only the exact candidate path m/44'/60'/0'/0/index.
// The caller must not mutate inputs concurrently. Neither input is modified.
// All failures return the whole zero PublicIdentity and a fixed error.
func DerivePublic(mnemonic, passphrase []byte, index uint32, limits Limits) (PublicIdentity, error) {
	if limits.MaxMnemonicBytes < 1 || limits.MaxMnemonicBytes > MaxMnemonicBytes ||
		limits.MaxPassphraseBytes < 1 || limits.MaxPassphraseBytes > MaxPassphraseBytes {
		return PublicIdentity{}, reject("LIMIT_CONFIG")
	}
	if len(mnemonic) > limits.MaxMnemonicBytes || len(passphrase) > limits.MaxPassphraseBytes {
		return PublicIdentity{}, reject("LIMIT_INPUT")
	}
	if !utf8.Valid(mnemonic) || !utf8.Valid(passphrase) ||
		bytes.IndexByte(mnemonic, 0) >= 0 || bytes.IndexByte(passphrase, 0) >= 0 {
		return PublicIdentity{}, reject("TEXT_ENCODING")
	}

	// Normalization operates on owned copies. Whole-input norm.Bytes would inject
	// stream-safe CGJ after 30 non-starters, changing a valid BIP39 passphrase.
	mnemonicCopy := append([]byte(nil), mnemonic...)
	passphraseCopy := append([]byte(nil), passphrase...)
	defer clear(mnemonicCopy)
	defer clear(passphraseCopy)
	normalMnemonic, fits := pureNFKD(mnemonicCopy, limits.MaxMnemonicBytes)
	defer clear(normalMnemonic)
	if !fits {
		return PublicIdentity{}, reject("LIMIT_NORMALIZED")
	}
	normalPassphrase, fits := pureNFKD(passphraseCopy, limits.MaxPassphraseBytes)
	defer clear(normalPassphrase)
	if !fits {
		return PublicIdentity{}, reject("LIMIT_NORMALIZED")
	}
	if err := validateMnemonic(normalMnemonic); err != nil {
		return PublicIdentity{}, err
	}
	if index >= hardened {
		return PublicIdentity{}, reject("INDEX")
	}
	seed := seedFromNormalized(normalMnemonic, normalPassphrase)
	defer clear(seed)
	return deriveFromSeed(seed, index, hmacSHA512)
}

type canonicalRune struct {
	value rune
	ccc   uint8
}

// Unicode 15's per-rune decomposition cannot reach the library's 30-non-starter
// stream-safe threshold. Canonical ordering across runes is then performed here,
// without inserting or deleting CGJ. Equal CCC remains in the original order.
// Raw input has already passed UTF-8 and 1024-byte checks. The counting pass
// checks the exact normalized byte budget before allocating the rune/output work.
func pureNFKD(input []byte, maximum int) ([]byte, bool) {
	runeCount, byteCount := 0, 0
	visitDecompositions(input, func(part []byte) {
		runeCount += utf8.RuneCount(part)
		byteCount += len(part)
	})
	if byteCount > maximum {
		return nil, false
	}
	runes := make([]canonicalRune, runeCount)
	defer clear(runes)
	position, segmentStart := 0, 0
	visitDecompositions(input, func(part []byte) {
		for len(part) > 0 {
			value, size := utf8.DecodeRune(part)
			ccc := norm.NFKD.Properties(part[:size]).CCC()
			current := canonicalRune{value: value, ccc: ccc}
			insert := position
			for ccc != 0 && insert > segmentStart && runes[insert-1].ccc > ccc {
				runes[insert] = runes[insert-1]
				insert--
			}
			runes[insert] = current
			position++
			if ccc == 0 {
				segmentStart = position
			}
			part = part[size:]
		}
	})
	output := make([]byte, 0, byteCount)
	for _, entry := range runes {
		output = utf8.AppendRune(output, entry.value)
	}
	return output, true
}

func visitDecompositions(input []byte, visit func([]byte)) {
	for offset := 0; offset < len(input); {
		_, size := utf8.DecodeRune(input[offset:])
		func() {
			var encoded [utf8.UTFMax]byte
			defer clear(encoded[:])
			copy(encoded[:], input[offset:offset+size])
			part := norm.NFKD.Bytes(encoded[:size])
			defer clear(part)
			visit(part)
		}()
		offset += size
	}
}

func validateMnemonic(mnemonic []byte) error {
	if len(mnemonic) == 0 || mnemonic[0] == ' ' || mnemonic[len(mnemonic)-1] == ' ' {
		return reject("MNEMONIC_FORMAT")
	}
	for i, value := range mnemonic {
		if value == ' ' {
			if i > 0 && mnemonic[i-1] == ' ' {
				return reject("MNEMONIC_FORMAT")
			}
		} else if value < 'a' || value > 'z' {
			return reject("MNEMONIC_FORMAT")
		}
	}
	words := bytes.Split(mnemonic, []byte{' '})
	if len(words) < 12 || len(words) > 24 || len(words)%3 != 0 {
		return reject("MNEMONIC_COUNT")
	}
	if len(englishWords) != 2048 {
		return reject("DERIVATION_INVALID")
	}
	var packed [33]byte
	defer clear(packed[:])
	bit := 0
	for _, word := range words {
		position, found := wordIndex(word)
		if !found {
			return reject("MNEMONIC_WORD")
		}
		for shift := 10; shift >= 0; shift-- {
			packed[bit/8] |= byte((position>>shift)&1) << (7 - bit%8)
			bit++
		}
	}
	entropyBytes := len(words) * 4 / 3
	checksumBits := entropyBytes / 4
	checksum := sha256.Sum256(packed[:entropyBytes])
	defer clear(checksum[:])
	mask := byte(0xff << (8 - checksumBits))
	if packed[entropyBytes]&mask != checksum[0]&mask {
		return reject("MNEMONIC_CHECKSUM")
	}
	return nil
}

func wordIndex(word []byte) (int, bool) {
	lower, upper := 0, len(englishWords)
	for lower < upper {
		middle := lower + (upper-lower)/2
		if bytes.Compare([]byte(englishWords[middle]), word) < 0 {
			lower = middle + 1
		} else {
			upper = middle
		}
	}
	return lower, lower < len(englishWords) && bytes.Equal([]byte(englishWords[lower]), word)
}

// Kept private: tests consume official public seed facts without exposing a
// secret-returning recovery API to package callers.
func seedFromNormalized(mnemonic, passphrase []byte) []byte {
	salt := make([]byte, len("mnemonic")+len(passphrase))
	copy(salt, "mnemonic")
	copy(salt[len("mnemonic"):], passphrase)
	defer clear(salt)
	return pbkdf2.Key(mnemonic, salt, 2048, 64, sha512.New)
}

type derivationHMAC func(key, message []byte) [64]byte

func hmacSHA512(key, message []byte) [64]byte {
	mac := hmac.New(sha512.New, key)
	_, _ = mac.Write(message)
	var output [64]byte
	mac.Sum(output[:0])
	return output
}

// The provider seam is private and per-call, never a mutable global or exported
// replacement. It permits exact invalid-main/child tests with public data only.
func deriveFromSeed(seed []byte, index uint32, mac derivationHMAC) (PublicIdentity, error) {
	if len(seed) != 64 || index >= hardened || mac == nil {
		return PublicIdentity{}, reject("DERIVATION_INVALID")
	}
	master := mac([]byte("Bitcoin seed"), seed)
	defer clear(master[:])
	var keyBytes, chain [32]byte
	defer clear(keyBytes[:])
	defer clear(chain[:])
	copy(keyBytes[:], master[:32])
	var parent secp256k1.ModNScalar
	defer parent.Zero()
	if parent.SetBytes(&keyBytes) != 0 || parent.IsZero() {
		return PublicIdentity{}, reject("DERIVATION_INVALID")
	}
	copy(chain[:], master[32:])
	for _, child := range [...]uint32{44 | hardened, 60 | hardened, hardened, 0, index} {
		if err := deriveChild(&parent, &chain, child, mac); err != nil {
			return PublicIdentity{}, err
		}
	}
	private := secp256k1.NewPrivateKey(&parent)
	defer private.Zero()
	publicBytes := private.PubKey().SerializeUncompressed()
	identity := PublicIdentity{
		Profile: Profile,
		Version: ProfileVersion,
		Path:    "m/44'/60'/0'/0/" + strconv.FormatUint(uint64(index), 10),
	}
	copy(identity.PublicKey[:], publicBytes)
	hash := sha3.NewLegacyKeccak256()
	_, _ = hash.Write(identity.PublicKey[1:])
	var digest [32]byte
	hash.Sum(digest[:0])
	copy(identity.Address[:], digest[12:])
	return identity, nil
}

func deriveChild(parent *secp256k1.ModNScalar, chain *[32]byte, index uint32, mac derivationHMAC) error {
	var message [37]byte
	var keyBytes, tweakBytes [32]byte
	defer clear(message[:])
	defer clear(keyBytes[:])
	defer clear(tweakBytes[:])
	if index >= hardened {
		parent.PutBytes(&keyBytes)
		copy(message[1:33], keyBytes[:])
	} else {
		private := secp256k1.NewPrivateKey(parent)
		defer private.Zero()
		copy(message[:33], private.PubKey().SerializeCompressed())
	}
	binary.BigEndian.PutUint32(message[33:], index)
	output := mac(chain[:], message[:])
	defer clear(output[:])
	copy(tweakBytes[:], output[:32])
	var tweak secp256k1.ModNScalar
	defer tweak.Zero()
	// IL=0 is a valid child tweak. IL>=N is rejected before modular addition.
	if tweak.SetBytes(&tweakBytes) != 0 {
		return reject("DERIVATION_INVALID")
	}
	parent.Add(&tweak)
	if parent.IsZero() {
		return reject("DERIVATION_INVALID")
	}
	copy(chain[:], output[32:])
	return nil
}
