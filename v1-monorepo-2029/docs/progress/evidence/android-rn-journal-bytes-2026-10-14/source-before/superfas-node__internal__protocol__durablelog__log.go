// Package durablelog is a bounded Linux append-only storage candidate. Its
// receipts confirm this instance's synchronous file operation, not consensus,
// signing eligibility, trusted history, or resistance to complete rollback.
package durablelog

import (
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"os"
	"sync"
)

const (
	HeaderSize     = 138
	RecordOverhead = 90
	FormatVersion  = uint16(1)
	maxPayload     = uint32(65536)
	maxRecords     = uint64(65536)
	maxLogBytes    = uint64(64 * 1024 * 1024)
)

var (
	headerMagic       = [8]byte{'S', 'F', 'D', 'L', 'O', 'G', '0', '1'}
	recordMagic       = [8]byte{'S', 'F', 'D', 'R', 'E', 'C', '0', '1'}
	ErrUnsupported    = errors.New("durablelog: unsupported platform")
	ErrLimits         = errors.New("durablelog: resource limit")
	ErrPath           = errors.New("durablelog: unsafe path or file")
	ErrLocked         = errors.New("durablelog: file already locked")
	ErrHeader         = errors.New("durablelog: invalid or mismatched header")
	ErrCorrupt        = errors.New("durablelog: corrupt or incomplete record")
	ErrIO             = errors.New("durablelog: file operation failed")
	ErrClosed         = errors.New("durablelog: closed")
	ErrPoisoned       = errors.New("durablelog: prior file operation failed")
	ErrInvalidReceipt = errors.New("durablelog: invalid receipt")
)

// Header is an expected, caller-supplied domain. All arrays are opaque bytes;
// this package cannot authenticate their origin or the journal's signing key.
// ChainIDLE is the complete 256-bit little-endian chain identifier.
type Header struct {
	NetworkID   [32]byte
	ChainIDLE   [32]byte
	GenesisHash [32]byte
	JournalID   [32]byte
}

// Limits are local memory/disk budgets, not protocol validator-count limits.
// Every field must be positive and may only tighten DefaultLimits.
type Limits struct {
	MaxPayloadBytes uint32
	MaxRecords      uint64
	MaxLogBytes     uint64
}

func DefaultLimits() Limits {
	return Limits{maxPayload, maxRecords, maxLogBytes}
}

func (l Limits) validate() error {
	if l.MaxPayloadBytes == 0 || l.MaxPayloadBytes > maxPayload ||
		l.MaxRecords == 0 || l.MaxRecords > maxRecords ||
		l.MaxLogBytes < HeaderSize || l.MaxLogBytes > maxLogBytes {
		return ErrLimits
	}
	return nil
}

// Record is a replayed or appended opaque record. It is not an Append receipt
// or an authenticated recovery/safety state. Accessors copy all mutable bytes.
type Record struct {
	sequence uint64
	digest   [32]byte
	payload  []byte
}

func (r Record) Sequence() uint64 { return r.sequence }
func (r Record) Digest() [32]byte { return r.digest }
func (r Record) Payload() []byte  { return append([]byte(nil), r.payload...) }

// Receipt cannot be manufactured by filling exported fields. Only a successful
// Append creates one, after every byte and File.Sync have completed. A receipt
// retains copied data even after Close, but grants no permission to sign.
type Receipt struct{ record *Record }

func (r Receipt) Sequence() (uint64, error) {
	if r.record == nil {
		return 0, ErrInvalidReceipt
	}
	return r.record.sequence, nil
}
func (r Receipt) Digest() ([32]byte, error) {
	if r.record == nil {
		return [32]byte{}, ErrInvalidReceipt
	}
	return r.record.digest, nil
}
func (r Receipt) Payload() ([]byte, error) {
	if r.record == nil {
		return nil, ErrInvalidReceipt
	}
	return r.record.Payload(), nil
}

// fileOps is deliberately private. Production Open always obtains a real,
// exclusively locked Linux file; same-package tests may inject I/O failures.
type fileOps interface {
	ReadAt([]byte, int64) (int, error)
	WriteAt([]byte, int64) (int, error)
	Stat() (os.FileInfo, error)
	Sync() error
	Close() error
}

// Log serializes Append, Records and Close. The caller must keep the private
// directory trusted and unchanged for the entire lifetime; flock fences only
// the opened inode, not clones, other files, devices, keys, or hostile writers.
// Handle copies share the same private state and cannot create a second mutex
// or reset this instance's closed/poisoned state.
type Log struct {
	*logState
}

type logState struct {
	mu       sync.Mutex
	file     fileOps
	guard    func() error
	cleanup  func() error
	limits   Limits
	records  []Record
	bytes    uint64
	head     [32]byte
	closed   bool
	poisoned bool
}

// Open uses an existing private directory and a single safe filename. It never
// creates the directory, repairs a file, truncates a tail or changes permissions.
// A created header is file-synced and directory-synced before Open returns.
func Open(directory, name string, expected Header, limits Limits) (*Log, error) {
	return openWithPlatform(directory, name, expected, limits, openPlatform)
}

type platformOpener func(string, string) (fileOps, bool, func() error, func() error, func() error, error)

// Explicit private injection keeps fault tests off the public/production API.
func openWithPlatform(directory, name string, expected Header, limits Limits, opener platformOpener) (*Log, error) {
	if err := limits.validate(); err != nil {
		return nil, err
	}
	f, created, guard, cleanup, dirSync, err := opener(directory, name)
	if err != nil {
		return nil, err
	}
	l := &Log{logState: &logState{file: f, guard: guard, cleanup: cleanup, limits: limits}}
	ok := false
	defer func() {
		if !ok {
			_ = f.Close()
			_ = cleanup()
		}
	}()
	header := encodeHeader(expected)
	if created {
		if err = writeFullAt(f, header[:], 0); err != nil {
			return nil, err
		}
	}
	if err = guard(); err != nil {
		return nil, err
	}
	if err = l.replay(header); err != nil {
		return nil, err
	}
	// Every Open establishes its own file and directory sync boundary. An
	// existing complete header/tail may come from an unacknowledged earlier
	// creation/write; it cannot be exempted from directory durability.
	if err = f.Sync(); err != nil {
		return nil, ioError("open sync", err)
	}
	if err = dirSync(); err != nil {
		return nil, ioError("open directory sync", err)
	}
	if err = guard(); err != nil {
		return nil, err
	}
	ok = true
	return l, nil
}

func encodeHeader(h Header) [HeaderSize]byte {
	var out [HeaderSize]byte
	copy(out[:8], headerMagic[:])
	binary.LittleEndian.PutUint16(out[8:10], FormatVersion)
	copy(out[10:42], h.NetworkID[:])
	copy(out[42:74], h.ChainIDLE[:])
	copy(out[74:106], h.GenesisHash[:])
	copy(out[106:138], h.JournalID[:])
	return out
}

func (l *Log) replay(expected [HeaderSize]byte) error {
	info, err := l.file.Stat()
	if err != nil {
		return ioError("stat", err)
	}
	if info.Size() < HeaderSize {
		return ErrHeader
	}
	size := uint64(info.Size())
	if size > l.limits.MaxLogBytes {
		return ErrLimits
	}
	var actual [HeaderSize]byte
	if err := readFullAt(l.file, actual[:], 0); err != nil {
		return err
	}
	if actual != expected {
		return ErrHeader
	}
	l.head = sha256.Sum256(actual[:])
	l.bytes = HeaderSize
	for l.bytes < size {
		if uint64(len(l.records)) >= l.limits.MaxRecords {
			return ErrLimits
		}
		if size-l.bytes < 4 {
			return ErrCorrupt
		}
		var prefix [4]byte
		if err := readFullAt(l.file, prefix[:], int64(l.bytes)); err != nil {
			return err
		}
		bodyLen := uint64(binary.LittleEndian.Uint32(prefix[:]))
		if bodyLen < RecordOverhead-4 {
			return ErrCorrupt
		}
		if bodyLen > uint64(l.limits.MaxPayloadBytes)+RecordOverhead-4 {
			return ErrLimits
		}
		wireLen := bodyLen + 4 // bounded before allocation and never wraps
		if wireLen > size-l.bytes {
			return ErrCorrupt
		}
		body := make([]byte, int(bodyLen))
		if err := readFullAt(l.file, body, int64(l.bytes+4)); err != nil {
			return err
		}
		if string(body[:8]) != string(recordMagic[:]) ||
			binary.LittleEndian.Uint16(body[8:10]) != FormatVersion ||
			binary.LittleEndian.Uint64(body[10:18]) != uint64(len(l.records))+1 {
			return ErrCorrupt
		}
		var previous [32]byte
		copy(previous[:], body[18:50])
		if previous != l.head {
			return ErrCorrupt
		}
		payloadLen := uint64(binary.LittleEndian.Uint32(body[50:54]))
		if payloadLen > uint64(l.limits.MaxPayloadBytes) {
			return ErrLimits
		}
		if payloadLen+RecordOverhead-4 != bodyLen {
			return ErrCorrupt
		}
		digest := sha256.Sum256(body[:len(body)-32])
		var actualDigest [32]byte
		copy(actualDigest[:], body[len(body)-32:])
		if digest != actualDigest {
			return ErrCorrupt
		}
		r := Record{uint64(len(l.records)) + 1, digest, append([]byte(nil), body[54:len(body)-32]...)}
		l.records = append(l.records, r)
		l.head = digest
		l.bytes += wireLen
	}
	// No bytes beyond the preflight size may silently escape validation.
	info, err = l.file.Stat()
	if err != nil {
		return ioError("final stat", err)
	}
	if info.Size() != int64(size) {
		return ErrCorrupt
	}
	return nil
}

func (l *Log) stateError() error {
	if l.closed || l.file == nil {
		return ErrClosed
	}
	if l.poisoned {
		return ErrPoisoned
	}
	return nil
}

// Append accepts even an empty opaque payload. Validation failures before I/O
// leave the instance usable. Any guard, write, stat or sync failure poisons it:
// no successful receipt is returned, even if a whole new frame later reopens.
func (l *Log) Append(payload []byte) (Receipt, error) {
	if l == nil || l.logState == nil {
		return Receipt{}, ErrClosed
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	if err := l.stateError(); err != nil {
		return Receipt{}, err
	}
	if uint64(len(payload)) > uint64(l.limits.MaxPayloadBytes) ||
		uint64(len(l.records)) >= l.limits.MaxRecords {
		return Receipt{}, ErrLimits
	}
	wireLen := uint64(len(payload)) + RecordOverhead
	if l.bytes > l.limits.MaxLogBytes || wireLen > l.limits.MaxLogBytes-l.bytes {
		return Receipt{}, ErrLimits
	}
	if err := l.guard(); err != nil {
		l.poisoned = true
		return Receipt{}, err
	}
	info, err := l.file.Stat()
	if err != nil {
		l.poisoned = true
		return Receipt{}, ioError("append stat", err)
	}
	if info.Size() != int64(l.bytes) {
		l.poisoned = true
		return Receipt{}, ErrCorrupt
	}
	wire := make([]byte, int(wireLen))
	body := wire[4:]
	binary.LittleEndian.PutUint32(wire[:4], uint32(len(body)))
	copy(body[:8], recordMagic[:])
	binary.LittleEndian.PutUint16(body[8:10], FormatVersion)
	sequence := uint64(len(l.records)) + 1
	binary.LittleEndian.PutUint64(body[10:18], sequence)
	copy(body[18:50], l.head[:])
	binary.LittleEndian.PutUint32(body[50:54], uint32(len(payload)))
	copy(body[54:], payload)
	digest := sha256.Sum256(body[:len(body)-32])
	copy(body[len(body)-32:], digest[:])
	if err := writeFullAt(l.file, wire, int64(l.bytes)); err != nil {
		l.poisoned = true
		return Receipt{}, err
	}
	if err := l.file.Sync(); err != nil {
		l.poisoned = true
		return Receipt{}, ioError("append sync", err)
	}
	// Recheck the pathname/inode before issuing the receipt. A trusted owner
	// replacing the directory/file violates the trust premise regardless.
	if err := l.guard(); err != nil {
		l.poisoned = true
		return Receipt{}, err
	}
	r := Record{sequence, digest, append([]byte(nil), body[54:len(body)-32]...)}
	l.records = append(l.records, r)
	l.bytes += wireLen
	l.head = digest
	return Receipt{record: &r}, nil
}

// Records returns a copied replay view and never creates Append receipts.
// Unknown completion after I/O failure is not exposed as a successful view.
func (l *Log) Records() ([]Record, error) {
	if l == nil || l.logState == nil {
		return nil, ErrClosed
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	if err := l.stateError(); err != nil {
		return nil, err
	}
	out := make([]Record, len(l.records))
	for i, r := range l.records {
		out[i] = Record{r.sequence, r.digest, r.Payload()}
	}
	return out, nil
}

// Close closes the locked descriptor and directory even after poisoning. It
// never flushes pending operations into a receipt; subsequent use is closed.
func (l *Log) Close() error {
	if l == nil || l.logState == nil {
		return ErrClosed
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.closed {
		return ErrClosed
	}
	l.closed = true
	if l.file == nil {
		return ErrClosed
	}
	err := l.file.Close()
	cleanupErr := l.cleanup()
	if err != nil || cleanupErr != nil {
		l.poisoned = true
		return ioError("close", errors.Join(err, cleanupErr))
	}
	return nil
}

func ioError(operation string, err error) error {
	// Paths, payloads and expected domains are never included in errors.
	return fmt.Errorf("%w: %s: %w", ErrIO, operation, err)
}

func writeFullAt(f fileOps, data []byte, offset int64) error {
	for len(data) > 0 {
		n, err := f.WriteAt(data, offset)
		if n < 0 || n > len(data) {
			return ioError("write count", io.ErrShortWrite)
		}
		if err != nil {
			return ioError("write", err)
		}
		if n == 0 {
			return ioError("write progress", io.ErrShortWrite)
		}
		offset += int64(n)
		data = data[n:]
	}
	return nil
}

func readFullAt(f fileOps, data []byte, offset int64) error {
	for len(data) > 0 {
		n, err := f.ReadAt(data, offset)
		if n < 0 || n > len(data) {
			return ioError("read count", io.ErrUnexpectedEOF)
		}
		if err != nil {
			return ioError("read", err)
		}
		if n == 0 {
			return ioError("read progress", io.ErrUnexpectedEOF)
		}
		offset += int64(n)
		data = data[n:]
	}
	return nil
}
