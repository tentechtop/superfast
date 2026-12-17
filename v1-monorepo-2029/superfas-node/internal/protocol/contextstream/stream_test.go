package contextstream

import (
	"bytes"
	"context"
	"encoding/hex"
	"errors"
	"io"
	"net"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"superfast.local/node/internal/protocol/contextwire"
)

func stream(t *testing.T, conn net.Conn) *Stream {
	t.Helper()
	s, err := New(conn, 2*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Close() })
	return s
}

func literalExit() []byte {
	// Independent literal: length=219 LE, SFCPRE01/u16(1)/purpose(3),
	// 200 zero context bytes, target view=0x8877665544332211 LE.
	b, _ := hex.DecodeString("db0000005346435052453031010003" + strings.Repeat("00", 200) + "1122334455667788")
	return b
}

func TestLiteralSendAndReceive(t *testing.T) {
	value := contextwire.Exit{Version: 1, TargetView: 0x8877665544332211}
	a, b := net.Pipe()
	defer b.Close()
	s := stream(t, a)
	sent := make(chan error, 1)
	go func() { sent <- s.Write(context.Background(), value) }()
	got := make([]byte, len(literalExit()))
	_ = b.SetReadDeadline(time.Now().Add(time.Second))
	if _, err := io.ReadFull(b, got); err != nil {
		t.Fatal(err)
	}
	if err := <-sent; err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, literalExit()) {
		t.Fatal("actual sent bytes differ from independent literal")
	}
	go func() { _, err := b.Write(literalExit()); sent <- err }()
	received, err := s.Read(context.Background())
	if err != nil || !reflect.DeepEqual(received, value) {
		t.Fatalf("receive: %#v, %v", received, err)
	}
	if err := <-sent; err != nil {
		t.Fatal(err)
	}
}

type fragmentConn struct{ net.Conn }

func (c fragmentConn) Read(b []byte) (int, error) {
	if len(b) > 1 {
		b = b[:1]
	}
	return c.Conn.Read(b)
}
func (c fragmentConn) Write(b []byte) (int, error) {
	if len(b) > 3 {
		b = b[:3]
	}
	return c.Conn.Write(b)
}

func TestFragmentedAndConsecutiveObjects(t *testing.T) {
	a, b := net.Pipe()
	s, peer := stream(t, fragmentConn{a}), stream(t, fragmentConn{b})
	objects := []any{contextwire.Prepare{Version: 1, View: 19}, contextwire.Commit{Version: 1, View: 20}, contextwire.Exit{Version: 1, TargetView: 21}}
	done := make(chan error, 1)
	go func() {
		for _, v := range objects {
			if err := s.Write(context.Background(), v); err != nil {
				done <- err
				return
			}
		}
		done <- nil
	}()
	for _, expected := range objects {
		got, err := peer.Read(context.Background())
		if err != nil || !reflect.DeepEqual(got, expected) {
			t.Fatalf("fragmented: %#v %v", got, err)
		}
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
}

func TestConcurrentWritesStayWhole(t *testing.T) {
	a, b := net.Pipe()
	s, peer := stream(t, a), stream(t, b)
	const count = 24
	done := make(chan error, count)
	for i := 0; i < count; i++ {
		go func(view uint64) {
			done <- s.Write(context.Background(), contextwire.Exit{Version: 1, TargetView: view})
		}(uint64(i))
	}
	seen := make(map[uint64]bool)
	for i := 0; i < count; i++ {
		value, err := peer.Read(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		v := value.(contextwire.Exit).TargetView
		if seen[v] || v >= count {
			t.Fatal("interleaved or duplicated frame")
		}
		seen[v] = true
	}
	for i := 0; i < count; i++ {
		if err := <-done; err != nil {
			t.Fatal(err)
		}
	}
}

func TestBadLengthClosesBeforeBody(t *testing.T) {
	for _, raw := range [][]byte{{0, 0, 0, 0}, {255, 255, 255, 255}, {218, 0, 0, 0}, {0, 0, 0, 219}} {
		t.Run(hex.EncodeToString(raw), func(t *testing.T) {
			a, b := net.Pipe()
			defer b.Close()
			s := stream(t, a)
			done := make(chan error, 1)
			go func() { _, err := b.Write(raw); done <- err }()
			v, err := s.Read(context.Background())
			if v != nil || !errors.Is(err, ErrLength) {
				t.Fatalf("length: %#v %v", v, err)
			}
			if err := <-done; err != nil {
				t.Fatal(err)
			}
			if _, err := s.Read(context.Background()); !errors.Is(err, ErrClosed) {
				t.Fatal("malformed stream reused")
			}
		})
	}
}

func TestMalformedPayloadIsTerminal(t *testing.T) {
	for _, offset := range []int{4, 12, 14} { // domain, version, purpose
		t.Run(string(rune('A'+offset)), func(t *testing.T) {
			a, b := net.Pipe()
			defer b.Close()
			s := stream(t, a)
			raw := literalExit()
			raw[offset] ^= 0x80
			go func() { _, _ = b.Write(raw) }()
			v, err := s.Read(context.Background())
			if v != nil || err == nil {
				t.Fatal("invalid payload accepted")
			}
			if err := s.Write(context.Background(), contextwire.Exit{Version: 1}); !errors.Is(err, ErrClosed) {
				t.Fatal("malformed stream reused")
			}
		})
	}
}

func TestPartialFrameCancellationCloses(t *testing.T) {
	a, b := net.Pipe()
	defer b.Close()
	s := stream(t, a)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan error, 1)
	go func() {
		v, err := s.Read(ctx)
		if v != nil {
			done <- errors.New("partial value")
			return
		}
		done <- err
	}()
	if _, err := b.Write(literalExit()[:6]); err != nil {
		t.Fatal(err)
	}
	cancel()
	if err := <-done; !errors.Is(err, context.Canceled) {
		t.Fatalf("cancel: %v", err)
	}
	if _, err := s.Read(context.Background()); !errors.Is(err, ErrClosed) {
		t.Fatal("partial stream reused")
	}
}

func TestTimeoutAndTruncationAreTerminal(t *testing.T) {
	for _, partial := range []int{0, 2, 4, 80} {
		t.Run(string(rune('A'+partial)), func(t *testing.T) {
			a, b := net.Pipe()
			s, err := New(a, 40*time.Millisecond)
			if err != nil {
				t.Fatal(err)
			}
			defer s.Close()
			if partial > 0 {
				go func() { _, _ = b.Write(literalExit()[:partial]); _ = b.Close() }()
			} else {
				defer b.Close()
			}
			v, err := s.Read(context.Background())
			if v != nil || err == nil {
				t.Fatal("timeout/truncation accepted")
			}
			if _, err = s.Read(context.Background()); !errors.Is(err, ErrClosed) {
				t.Fatal("failed stream reused")
			}
		})
	}
}

func TestCancelledQueuedOperationLeavesStreamUsable(t *testing.T) {
	a, b := net.Pipe()
	defer b.Close()
	s := stream(t, a)
	// Hold the operation gate without touching I/O, representing a preceding
	// operation. The cancelled follower must not close that owner's stream.
	<-s.readGate
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := s.Read(ctx); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
	s.readGate <- struct{}{}
	go func() { _, _ = b.Write(literalExit()) }()
	if _, err := s.Read(context.Background()); err != nil {
		t.Fatal("queued cancellation closed stream", err)
	}
}

func TestLocalValidationAndConfiguration(t *testing.T) {
	if _, err := New(nil, time.Second); !errors.Is(err, ErrConfig) {
		t.Fatal(err)
	}
	a, b := net.Pipe()
	defer b.Close()
	s := stream(t, a)
	for _, timeout := range []time.Duration{0, -1, MaxOperationTime + 1} {
		if _, err := New(a, timeout); !errors.Is(err, ErrConfig) {
			t.Fatal(err)
		}
	}
	for _, value := range []any{"{}", []byte("{}"), contextwire.Exit{Version: 2}, (*contextwire.Exit)(nil)} {
		if err := s.Write(context.Background(), value); err == nil {
			t.Fatal("local invalid type/version accepted")
		}
	}
	if _, err := s.Read(nil); !errors.Is(err, ErrConfig) {
		t.Fatal(err)
	}
	go func() { _, _ = b.Write(literalExit()) }()
	if _, err := s.Read(context.Background()); err != nil {
		t.Fatal("local validation emitted bytes or closed stream", err)
	}
}

type zeroWriteConn struct{ net.Conn }

func (c zeroWriteConn) Write([]byte) (int, error) { return 0, nil }

func TestZeroProgressAndConcurrentClose(t *testing.T) {
	a, b := net.Pipe()
	defer b.Close()
	s := stream(t, zeroWriteConn{a})
	if err := s.Write(context.Background(), contextwire.Exit{Version: 1}); !errors.Is(err, io.ErrNoProgress) {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for range 8 {
		wg.Add(1)
		go func() { defer wg.Done(); _ = s.Close() }()
	}
	wg.Wait()
	if _, err := s.Read(context.Background()); !errors.Is(err, ErrClosed) {
		t.Fatal(err)
	}
}
