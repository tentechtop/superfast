// Package certwire implements the draft QC1/QC2/TC byte layout only. Every
// decoded object is unverified: a bitmap is not an authenticated stake set,
// a 96-byte carrier is not a valid BLS point/signature, and a QC2 is not finality.
// This package does not connect to a node listener, accept votes, or commit state.
package certwire

import (
	"encoding/binary"
	"fmt"

	"superfast.local/node/internal/protocol/contextid"
	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/quorumbitmap"
)

const Version = "0.1.0"
const FormatVersion uint16 = 1
const SuiteTag uint16 = 1
const (
	QC1Kind        uint8 = 1
	QC2Kind        uint8 = 2
	TCKind         uint8 = 3
	HeaderBytes          = 13
	SignatureBytes       = 96
	// These are component resource caps, not a validator-count protocol limit.
	HardMaxBitmapWireBytes  uint32 = 16388
	HardMaxCertificateBytes uint32 = 33528 // 760 + 2*16384.
)
const magic = "SFCCER01"

// Limits can only tighten the component caps. Bitmap wire includes its u32
// length prefix. A budget too small for the full supplied snapshot is rejected;
// the set and quorum denominator are never shortened to fit a budget.
type Limits struct {
	MaxCertificateBytes uint32
	MaxBitmapWireBytes  uint32
}

func DefaultLimits() Limits {
	return Limits{HardMaxCertificateBytes, HardMaxBitmapWireBytes}
}

// BitmapWire is exactly the canonical Borsh bytes field (u32LE B + B bytes).
// Signature contents are opaque here, including all-zero or invalid points.
// Such carriers must not be passed to a vote/finality path as verified proofs.
type UnverifiedQC1 struct {
	Prepare            contextwire.Prepare
	BitmapWire         []byte
	AggregateSignature [SignatureBytes]byte
}

type UnverifiedQC2 struct {
	Commit             contextwire.Commit
	BitmapWire         []byte
	AggregateSignature [SignatureBytes]byte
	QC1                UnverifiedQC1
}

type UnverifiedTC struct {
	Exit               contextwire.Exit
	BitmapWire         []byte
	AggregateSignature [SignatureBytes]byte
}

type Error struct{ Code string }

func (e *Error) Error() string { return "certwire: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

type shape struct{ bitmap, qc1, qc2, tc int }

func checkLimits(l Limits) error {
	if l.MaxCertificateBytes == 0 || l.MaxCertificateBytes > HardMaxCertificateBytes ||
		l.MaxBitmapWireBytes < 5 || l.MaxBitmapWireBytes > HardMaxBitmapWireBytes {
		return reject("BUDGET")
	}
	return nil
}

// No member count is taken from a certificate. The complete supplied Snapshot
// alone determines B. Its source, keys, weights and digest remain unauthenticated.
func sizes(s *quorumbitmap.Snapshot, expected contextwire.Context, l Limits) (shape, error) {
	if err := checkLimits(l); err != nil {
		return shape{}, err
	}
	empty, err := quorumbitmap.EncodeSelection(s, expected, nil, l.MaxBitmapWireBytes)
	if err != nil {
		return shape{}, fmt.Errorf("certwire snapshot: %w", err)
	}
	b := len(empty) - 4
	return shape{len(empty), 364 + b, 760 + 2*b, 332 + b}, nil
}

func checkBitmap(s *quorumbitmap.Snapshot, expected contextwire.Context, wire []byte, sh shape, l Limits) error {
	if len(wire) != sh.bitmap {
		return reject("BITMAP_SIZE")
	}
	// Tally enforces the full count, exact Borsh prefix and zero padding. Its
	// weight result is deliberately discarded: syntax is not QC acceptance.
	if _, err := quorumbitmap.Tally(s, expected, wire, l.MaxBitmapWireBytes); err != nil {
		return fmt.Errorf("certwire bitmap: %w", err)
	}
	return nil
}

func sizeLimit(size int, l Limits) error {
	if uint64(size) > uint64(l.MaxCertificateBytes) {
		return reject("LIMIT")
	}
	return nil
}

func makeHeader(kind uint8, size int) []byte {
	b := make([]byte, HeaderBytes, size)
	copy(b[:8], magic)
	binary.LittleEndian.PutUint16(b[8:10], FormatVersion)
	b[10] = kind
	binary.LittleEndian.PutUint16(b[11:13], SuiteTag)
	return b
}

func header(wire []byte, kind uint8, size int, l Limits) error {
	if err := checkLimits(l); err != nil {
		return err
	}
	if err := sizeLimit(len(wire), l); err != nil {
		return err
	}
	if len(wire) < HeaderBytes {
		return reject("TRUNCATED")
	}
	if string(wire[:8]) != magic {
		return reject("DOMAIN")
	}
	if binary.LittleEndian.Uint16(wire[8:10]) != FormatVersion {
		return reject("VERSION")
	}
	if wire[10] != kind {
		return reject("KIND")
	}
	if binary.LittleEndian.Uint16(wire[11:13]) != SuiteTag {
		return reject("SUITE")
	}
	if len(wire) < size {
		return reject("TRUNCATED")
	}
	if len(wire) > size {
		return reject("TRAILING")
	}
	return nil
}

// EncodeQC1 copies all bytes into a new output. It validates structure only.
func EncodeQC1(q UnverifiedQC1, s *quorumbitmap.Snapshot, expected contextwire.Context, l Limits) ([]byte, error) {
	sh, err := sizes(s, expected, l)
	if err != nil {
		return nil, err
	}
	if err := sizeLimit(sh.qc1, l); err != nil {
		return nil, err
	}
	if q.Prepare.Context != expected {
		return nil, reject("CONTEXT")
	}
	p, err := contextwire.EncodePrepare(q.Prepare)
	if err != nil {
		return nil, err
	}
	if err := checkBitmap(s, expected, q.BitmapWire, sh, l); err != nil {
		return nil, err
	}
	out := makeHeader(QC1Kind, sh.qc1)
	out = append(out, p...)
	out = append(out, q.BitmapWire...)
	return append(out, q.AggregateSignature[:]...), nil
}

func EncodeQC2(q UnverifiedQC2, s *quorumbitmap.Snapshot, expected contextwire.Context, l Limits) ([]byte, error) {
	sh, err := sizes(s, expected, l)
	if err != nil {
		return nil, err
	}
	if err := sizeLimit(sh.qc2, l); err != nil {
		return nil, err
	}
	if q.Commit.Context != expected {
		return nil, reject("CONTEXT")
	}
	if err := contextid.MatchCommit(q.Commit, q.QC1.Prepare); err != nil {
		return nil, err
	}
	c, err := contextwire.EncodeCommit(q.Commit)
	if err != nil {
		return nil, err
	}
	if err := checkBitmap(s, expected, q.BitmapWire, sh, l); err != nil {
		return nil, err
	}
	qc1, err := EncodeQC1(q.QC1, s, expected, l)
	if err != nil {
		return nil, err
	}
	out := makeHeader(QC2Kind, sh.qc2)
	out = append(out, c...)
	out = append(out, q.BitmapWire...)
	out = append(out, q.AggregateSignature[:]...)
	return append(out, qc1...), nil
}

func EncodeTC(q UnverifiedTC, s *quorumbitmap.Snapshot, expected contextwire.Context, l Limits) ([]byte, error) {
	sh, err := sizes(s, expected, l)
	if err != nil {
		return nil, err
	}
	if err := sizeLimit(sh.tc, l); err != nil {
		return nil, err
	}
	if q.Exit.Context != expected {
		return nil, reject("CONTEXT")
	}
	p, err := contextwire.EncodeExit(q.Exit)
	if err != nil {
		return nil, err
	}
	if err := checkBitmap(s, expected, q.BitmapWire, sh, l); err != nil {
		return nil, err
	}
	out := makeHeader(TCKind, sh.tc)
	out = append(out, p...)
	out = append(out, q.BitmapWire...)
	return append(out, q.AggregateSignature[:]...), nil
}

// DecodeQC1 returns a copied, explicitly unverified object. No partial value is
// returned on error. The caller must not mutate the input concurrently with it.
func DecodeQC1(wire []byte, s *quorumbitmap.Snapshot, expected contextwire.Context, l Limits) (UnverifiedQC1, error) {
	if err := checkLimits(l); err != nil {
		return UnverifiedQC1{}, err
	}
	if err := sizeLimit(len(wire), l); err != nil {
		return UnverifiedQC1{}, err
	}
	sh, err := sizes(s, expected, l)
	if err != nil {
		return UnverifiedQC1{}, err
	}
	if err := header(wire, QC1Kind, sh.qc1, l); err != nil {
		return UnverifiedQC1{}, err
	}
	p, err := contextwire.DecodePrepare(wire[HeaderBytes : HeaderBytes+contextwire.PrepareBytes])
	if err != nil {
		return UnverifiedQC1{}, err
	}
	if p.Context != expected {
		return UnverifiedQC1{}, reject("CONTEXT")
	}
	start := HeaderBytes + contextwire.PrepareBytes
	bitmap := wire[start : start+sh.bitmap]
	if err := checkBitmap(s, expected, bitmap, sh, l); err != nil {
		return UnverifiedQC1{}, err
	}
	q := UnverifiedQC1{Prepare: p, BitmapWire: append([]byte(nil), bitmap...)}
	copy(q.AggregateSignature[:], wire[start+sh.bitmap:])
	return q, nil
}

func DecodeQC2(wire []byte, s *quorumbitmap.Snapshot, expected contextwire.Context, l Limits) (UnverifiedQC2, error) {
	if err := checkLimits(l); err != nil {
		return UnverifiedQC2{}, err
	}
	if err := sizeLimit(len(wire), l); err != nil {
		return UnverifiedQC2{}, err
	}
	sh, err := sizes(s, expected, l)
	if err != nil {
		return UnverifiedQC2{}, err
	}
	if err := header(wire, QC2Kind, sh.qc2, l); err != nil {
		return UnverifiedQC2{}, err
	}
	c, err := contextwire.DecodeCommit(wire[HeaderBytes : HeaderBytes+contextwire.CommitBytes])
	if err != nil {
		return UnverifiedQC2{}, err
	}
	if c.Context != expected {
		return UnverifiedQC2{}, reject("CONTEXT")
	}
	start := HeaderBytes + contextwire.CommitBytes
	bitmap := wire[start : start+sh.bitmap]
	if err := checkBitmap(s, expected, bitmap, sh, l); err != nil {
		return UnverifiedQC2{}, err
	}
	inlineStart := start + sh.bitmap + SignatureBytes
	// Exactly one fixed inline QC1 is allowed. No dynamic bytes envelope,
	// references, recursive QC2, or caller-controlled nesting is interpreted.
	qc1, err := DecodeQC1(wire[inlineStart:], s, expected, l)
	if err != nil {
		return UnverifiedQC2{}, fmt.Errorf("certwire inline QC1: %w", err)
	}
	if err := contextid.MatchCommit(c, qc1.Prepare); err != nil {
		return UnverifiedQC2{}, err
	}
	q := UnverifiedQC2{Commit: c, BitmapWire: append([]byte(nil), bitmap...), QC1: qc1}
	copy(q.AggregateSignature[:], wire[start+sh.bitmap:inlineStart])
	return q, nil
}

func DecodeTC(wire []byte, s *quorumbitmap.Snapshot, expected contextwire.Context, l Limits) (UnverifiedTC, error) {
	if err := checkLimits(l); err != nil {
		return UnverifiedTC{}, err
	}
	if err := sizeLimit(len(wire), l); err != nil {
		return UnverifiedTC{}, err
	}
	sh, err := sizes(s, expected, l)
	if err != nil {
		return UnverifiedTC{}, err
	}
	if err := header(wire, TCKind, sh.tc, l); err != nil {
		return UnverifiedTC{}, err
	}
	p, err := contextwire.DecodeExit(wire[HeaderBytes : HeaderBytes+contextwire.ExitBytes])
	if err != nil {
		return UnverifiedTC{}, err
	}
	if p.Context != expected {
		return UnverifiedTC{}, reject("CONTEXT")
	}
	start := HeaderBytes + contextwire.ExitBytes
	bitmap := wire[start : start+sh.bitmap]
	if err := checkBitmap(s, expected, bitmap, sh, l); err != nil {
		return UnverifiedTC{}, err
	}
	q := UnverifiedTC{Exit: p, BitmapWire: append([]byte(nil), bitmap...)}
	copy(q.AggregateSignature[:], wire[start+sh.bitmap:])
	return q, nil
}
