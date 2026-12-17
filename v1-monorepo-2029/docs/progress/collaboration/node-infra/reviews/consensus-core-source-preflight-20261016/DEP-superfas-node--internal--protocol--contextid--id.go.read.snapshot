// Package contextid computes offline draft proposition IDs. An ID or a matching
// COMMIT link is not a signature, quorum proof, valid vote, or final decision.
package contextid

import (
	"crypto/sha256"

	"superfast.local/node/internal/protocol/contextwire"
)

const Version = "0.1.0"

// ID is the opaque, unmodified 32-byte SHA256 output, not a little-endian integer.
type ID [sha256.Size]byte

type Error struct{ Code string }

func (e *Error) Error() string { return "contextid link: " + e.Code }

// PrepareID hashes the entire canonical PREPARE preimage, including its domain,
// version, purpose and context. It never includes signer or proof bytes.
func PrepareID(p contextwire.Prepare) (ID, error) {
	b, err := contextwire.EncodePrepare(p)
	if err != nil {
		return ID{}, err
	}
	return ID(sha256.Sum256(b)), nil
}

func CommitID(p contextwire.Commit) (ID, error) {
	b, err := contextwire.EncodeCommit(p)
	if err != nil {
		return ID{}, err
	}
	return ID(sha256.Sum256(b)), nil
}

func ExitID(p contextwire.Exit) (ID, error) {
	b, err := contextwire.EncodeExit(p)
	if err != nil {
		return ID{}, err
	}
	return ID(sha256.Sum256(b)), nil
}

// LinkedCommit constructs a COMMIT with the same context/view/block as p and
// its canonical PrepareID. It does not verify p or authorize signing a COMMIT.
func LinkedCommit(p contextwire.Prepare) (contextwire.Commit, error) {
	id, err := PrepareID(p)
	if err != nil {
		return contextwire.Commit{}, err
	}
	return contextwire.Commit{
		Version: p.Version, Context: p.Context, View: p.View,
		BlockHash: p.BlockHash, PrepareID: [32]byte(id),
	}, nil
}

// MatchCommit checks syntax and exact proposition linkage only. In particular,
// nil does not prove that anyone signed either proposition or that a QC exists.
// Order: prepare version, commit version, context, view, block, prepare ID.
func MatchCommit(c contextwire.Commit, p contextwire.Prepare) error {
	id, err := PrepareID(p)
	if err != nil {
		return err
	}
	if _, err := contextwire.EncodeCommit(c); err != nil {
		return err
	}
	if c.Context != p.Context {
		return &Error{Code: "CONTEXT"}
	}
	if c.View != p.View {
		return &Error{Code: "VIEW"}
	}
	if c.BlockHash != p.BlockHash {
		return &Error{Code: "BLOCK"}
	}
	if c.PrepareID != [32]byte(id) {
		return &Error{Code: "PREPARE_ID"}
	}
	return nil
}
