// Package contextbinding links isolated candidate preimages to a full given
// context. Equality and proposition IDs never authenticate that context or
// grant signatures, membership, quorum, vote, finality or funds permission.
package contextbinding

import (
	"errors"

	"superfast.local/node/internal/protocol/contextid"
	"superfast.local/node/internal/protocol/contextwire"
)

const Version = "0.1.0"
const givenTrust = "unverified_given_context"

type Error struct{ Code string }

func (e *Error) Error() string { return "contextbinding: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

type PrepareProjection struct {
	ValueBytes    []byte
	Value         contextwire.Prepare
	PropositionID contextid.ID
	Meaning       string
	Trust         string
}
type CommitProjection struct {
	ValueBytes           []byte
	PrepareBytes         []byte
	Value                contextwire.Commit
	Prepare              contextwire.Prepare
	PropositionID        contextid.ID
	PreparePropositionID contextid.ID
	Meaning              string
	Trust                string
}
type ExitProjection struct {
	ValueBytes    []byte
	Value         contextwire.Exit
	PropositionID contextid.ID
	Meaning       string
	Trust         string
}

type prepareData struct {
	bytes [contextwire.PrepareBytes]byte
	value contextwire.Prepare
	id    contextid.ID
}
type commitData struct {
	bytes        [contextwire.CommitBytes]byte
	prepareBytes [contextwire.PrepareBytes]byte
	value        contextwire.Commit
	prepare      contextwire.Prepare
	id           contextid.ID
	prepareID    contextid.ID
}
type exitData struct {
	bytes [contextwire.ExitBytes]byte
	value contextwire.Exit
	id    contextid.ID
}

type BoundPrepare struct{ data *prepareData }
type BoundCommit struct{ data *commitData }
type BoundExit struct{ data *exitData }

func (b BoundPrepare) Snapshot() (PrepareProjection, bool) {
	if b.data == nil {
		return PrepareProjection{}, false
	}
	d := b.data
	return PrepareProjection{ValueBytes: append([]byte(nil), d.bytes[:]...), Value: d.value, PropositionID: d.id,
		Meaning: "unverified_prepare_context_binding", Trust: givenTrust}, true
}
func (b BoundCommit) Snapshot() (CommitProjection, bool) {
	if b.data == nil {
		return CommitProjection{}, false
	}
	d := b.data
	return CommitProjection{ValueBytes: append([]byte(nil), d.bytes[:]...), PrepareBytes: append([]byte(nil), d.prepareBytes[:]...),
		Value: d.value, Prepare: d.prepare, PropositionID: d.id, PreparePropositionID: d.prepareID,
		Meaning: "unverified_commit_context_binding", Trust: givenTrust}, true
}
func (b BoundExit) Snapshot() (ExitProjection, bool) {
	if b.data == nil {
		return ExitProjection{}, false
	}
	d := b.data
	return ExitProjection{ValueBytes: append([]byte(nil), d.bytes[:]...), Value: d.value, PropositionID: d.id,
		Meaning: "unverified_exit_context_binding", Trust: givenTrust}, true
}

func decodeError(prefix string, err error) error {
	var typed *contextwire.Error
	if errors.As(err, &typed) && typed != nil {
		return reject(prefix + typed.Code)
	}
	return reject("DECODE_INTERNAL")
}
func linkError(err error) error {
	var typed *contextid.Error
	if errors.As(err, &typed) && typed != nil {
		switch typed.Code {
		case "CONTEXT", "VIEW", "BLOCK", "PREPARE_ID":
			return reject("LINK_" + typed.Code)
		}
	}
	return reject("LINK_INTERNAL")
}

func decodePrepare(input []byte) (contextwire.Prepare, []byte, error) {
	if len(input) > contextwire.MaxBytes {
		_, err := contextwire.DecodePrepare(input)
		return contextwire.Prepare{}, nil, decodeError("PREPARE_", err)
	}
	owned := append([]byte(nil), input...)
	value, err := contextwire.DecodePrepare(owned)
	if err != nil {
		return contextwire.Prepare{}, nil, decodeError("PREPARE_", err)
	}
	return value, owned, nil
}
func decodeCommit(input []byte) (contextwire.Commit, []byte, error) {
	if len(input) > contextwire.MaxBytes {
		_, err := contextwire.DecodeCommit(input)
		return contextwire.Commit{}, nil, decodeError("COMMIT_", err)
	}
	owned := append([]byte(nil), input...)
	value, err := contextwire.DecodeCommit(owned)
	if err != nil {
		return contextwire.Commit{}, nil, decodeError("COMMIT_", err)
	}
	return value, owned, nil
}
func decodeExit(input []byte) (contextwire.Exit, []byte, error) {
	if len(input) > contextwire.MaxBytes {
		_, err := contextwire.DecodeExit(input)
		return contextwire.Exit{}, nil, decodeError("EXIT_", err)
	}
	owned := append([]byte(nil), input...)
	value, err := contextwire.DecodeExit(owned)
	if err != nil {
		return contextwire.Exit{}, nil, decodeError("EXIT_", err)
	}
	return value, owned, nil
}

func BindPrepare(expected contextwire.Context, valueBytes []byte) (BoundPrepare, error) {
	value, owned, err := decodePrepare(valueBytes)
	if err != nil {
		return BoundPrepare{}, err
	}
	if value.Context != expected {
		return BoundPrepare{}, reject("EXPECTED_CONTEXT")
	}
	id, err := contextid.PrepareID(value)
	if err != nil {
		return BoundPrepare{}, reject("ID_INTERNAL")
	}
	data := &prepareData{value: value, id: id}
	copy(data.bytes[:], owned)
	return BoundPrepare{data: data}, nil
}

func BindCommit(expected contextwire.Context, commitBytes, prepareBytes []byte) (BoundCommit, error) {
	value, owned, err := decodeCommit(commitBytes)
	if err != nil {
		return BoundCommit{}, err
	}
	prepare, ownedPrepare, err := decodePrepare(prepareBytes)
	if err != nil {
		return BoundCommit{}, err
	}
	if value.Context != expected || prepare.Context != expected {
		return BoundCommit{}, reject("EXPECTED_CONTEXT")
	}
	if err := contextid.MatchCommit(value, prepare); err != nil {
		return BoundCommit{}, linkError(err)
	}
	id, err := contextid.CommitID(value)
	if err != nil {
		return BoundCommit{}, reject("ID_INTERNAL")
	}
	prepareID, err := contextid.PrepareID(prepare)
	if err != nil {
		return BoundCommit{}, reject("ID_INTERNAL")
	}
	data := &commitData{value: value, prepare: prepare, id: id, prepareID: prepareID}
	copy(data.bytes[:], owned)
	copy(data.prepareBytes[:], ownedPrepare)
	return BoundCommit{data: data}, nil
}

func BindExit(expected contextwire.Context, valueBytes []byte) (BoundExit, error) {
	value, owned, err := decodeExit(valueBytes)
	if err != nil {
		return BoundExit{}, err
	}
	if value.Context != expected {
		return BoundExit{}, reject("EXPECTED_CONTEXT")
	}
	id, err := contextid.ExitID(value)
	if err != nil {
		return BoundExit{}, reject("ID_INTERNAL")
	}
	data := &exitData{value: value, id: id}
	copy(data.bytes[:], owned)
	return BoundExit{data: data}, nil
}
