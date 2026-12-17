// Package contextstream carries the three draft contextwire objects over a
// bounded stream. It has no peer authentication, encryption or consensus
// authority and is not connected to the node's runtime or P2P listener.
package contextstream

import (
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"sync"
	"time"

	"superfast.local/node/internal/protocol/contextwire"
)

const Version = "0.1.0"
const MaxOperationTime = 5 * time.Second

var (
	ErrConfig = errors.New("contextstream: invalid connection or operation timeout")
	ErrType   = errors.New("contextstream: unsupported object type")
	ErrLength = errors.New("contextstream: invalid frame length")
	ErrClosed = errors.New("contextstream: closed")
)

// Stream owns conn. Each operation is bounded, including time spent waiting
// behind another operation. Read and Write can run concurrently. Callers must
// not read, write or change deadlines on the owned connection themselves.
type Stream struct {
	conn                net.Conn
	timeout             time.Duration
	readGate, writeGate chan struct{}
	done                chan struct{}
	once                sync.Once
	closeErr            error
}

func New(conn net.Conn, timeout time.Duration) (*Stream, error) {
	if conn == nil || timeout <= 0 || timeout > MaxOperationTime {
		return nil, ErrConfig
	}
	s := &Stream{conn: conn, timeout: timeout, readGate: make(chan struct{}, 1), writeGate: make(chan struct{}, 1), done: make(chan struct{})}
	s.readGate <- struct{}{}
	s.writeGate <- struct{}{}
	return s, nil
}

func (s *Stream) Close() error {
	s.once.Do(func() { close(s.done); s.closeErr = s.conn.Close() })
	return s.closeErr
}

func (s *Stream) acquire(ctx context.Context, gate chan struct{}) error {
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-s.done:
		return ErrClosed
	case <-gate:
	}
	// A cancelled context or closed stream can race with a ready gate.
	if err := ctx.Err(); err != nil {
		gate <- struct{}{}
		return err
	}
	select {
	case <-s.done:
		gate <- struct{}{}
		return ErrClosed
	default:
	}
	return nil
}

// arm joins a running cancellation callback before clearing the deadline, so
// an earlier operation cannot install a late deadline on its successor.
func arm(ctx context.Context, set func(time.Time) error) (func(), error) {
	deadline, _ := ctx.Deadline()
	if err := set(deadline); err != nil {
		return nil, err
	}
	done := make(chan struct{})
	stop := context.AfterFunc(ctx, func() { defer close(done); _ = set(time.Now()) })
	return func() {
		if !stop() {
			<-done
		}
		_ = set(time.Time{})
	}, nil
}

func (s *Stream) terminal(ctx context.Context, err error) error {
	_ = s.Close()
	if cause := ctx.Err(); cause != nil {
		return cause
	}
	return fmt.Errorf("contextstream: %w", err)
}

func encode(value any) ([]byte, error) {
	switch v := value.(type) {
	case contextwire.Prepare:
		return contextwire.EncodePrepare(v)
	case contextwire.Commit:
		return contextwire.EncodeCommit(v)
	case contextwire.Exit:
		return contextwire.EncodeExit(v)
	default:
		return nil, ErrType
	}
}

func decode(payload []byte) (any, error) {
	// Lengths are checked before allocation; these schemas are fixed-size.
	switch payload[10] {
	case contextwire.PreparePurpose:
		return contextwire.DecodePrepare(payload)
	case contextwire.CommitPurpose:
		return contextwire.DecodeCommit(payload)
	case contextwire.ExitPurpose:
		return contextwire.DecodeExit(payload)
	default:
		return nil, ErrType
	}
}

// Write emits a u32 little-endian payload length followed by the unchanged
// canonical Borsh contextwire bytes. Local validation errors emit no bytes.
// Any failure after I/O begins closes the stream; a partial frame is never
// retried on the same connection. There is no JSON fallback.
func (s *Stream) Write(ctx context.Context, value any) error {
	if ctx == nil {
		return ErrConfig
	}
	ctx, cancel := context.WithTimeout(ctx, s.timeout)
	defer cancel()
	payload, err := encode(value)
	if err != nil {
		return err
	}
	if err := s.acquire(ctx, s.writeGate); err != nil {
		return err
	}
	defer func() { s.writeGate <- struct{}{} }()
	disarm, err := arm(ctx, s.conn.SetWriteDeadline)
	if err != nil {
		return s.terminal(ctx, err)
	}
	defer disarm()
	frame := make([]byte, 4+len(payload))
	binary.LittleEndian.PutUint32(frame[:4], uint32(len(payload)))
	copy(frame[4:], payload)
	for len(frame) > 0 {
		n, err := s.conn.Write(frame)
		if err != nil {
			return s.terminal(ctx, err)
		}
		if n <= 0 || n > len(frame) {
			return s.terminal(ctx, io.ErrNoProgress)
		}
		frame = frame[n:]
	}
	return nil
}

// Read consumes exactly one frame. Only the three known fixed lengths are
// admitted, before payload allocation. Malformed/partial frames close the
// stream and return nil, so their suffix cannot become a subsequent frame.
func (s *Stream) Read(ctx context.Context) (any, error) {
	if ctx == nil {
		return nil, ErrConfig
	}
	ctx, cancel := context.WithTimeout(ctx, s.timeout)
	defer cancel()
	if err := s.acquire(ctx, s.readGate); err != nil {
		return nil, err
	}
	defer func() { s.readGate <- struct{}{} }()
	disarm, err := arm(ctx, s.conn.SetReadDeadline)
	if err != nil {
		return nil, s.terminal(ctx, err)
	}
	defer disarm()
	var header [4]byte
	if _, err := io.ReadFull(s.conn, header[:]); err != nil {
		return nil, s.terminal(ctx, err)
	}
	n := binary.LittleEndian.Uint32(header[:])
	if n != contextwire.PrepareBytes && n != contextwire.CommitBytes && n != contextwire.ExitBytes {
		return nil, s.terminal(ctx, ErrLength)
	}
	payload := make([]byte, int(n))
	if _, err := io.ReadFull(s.conn, payload); err != nil {
		return nil, s.terminal(ctx, err)
	}
	value, err := decode(payload)
	if err != nil {
		return nil, s.terminal(ctx, err)
	}
	return value, nil
}
