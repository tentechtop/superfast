package p2p

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"testing"
	"time"

	"superfast-node/utils"
)

func TestRequestCancellationIsNotLoggedAsTimeout(t *testing.T) {
	for _, canceled := range []bool{true, false} {
		var output bytes.Buffer
		host, err := NewHost(HostConfig{PeerID: testPeerID(71), AllowInsecure: true, RequestTimeout: 30 * time.Millisecond, Logger: slog.New(slog.NewJSONHandler(&output, &slog.HandlerOptions{Level: slog.LevelDebug}))})
		if err != nil {
			t.Fatal(err)
		}
		connection := newScriptedConnection(utils.ProtocolTCP, testPeerID(72), nil)
		request, err := NewRequestMessage(host.peerID, ProtocolPingV1, nil)
		if err != nil {
			t.Fatal(err)
		}
		ctx, cancel := context.WithCancel(context.Background())
		result := make(chan error, 1)
		go func() { _, err := host.requestOnConnection(ctx, connection, testPeerID(72), request); result <- err }()
		_ = connection.waitWrite(t)
		if canceled {
			cancel()
		}
		err = <-result
		cancel()
		if canceled {
			if !errors.Is(err, context.Canceled) || IsTimeoutError(err) {
				t.Fatal("cancel became timeout", err)
			}
			if !strings.Contains(output.String(), `"msg":"p2p request canceled"`) || strings.Contains(output.String(), `"level":"WARN"`) {
				t.Fatal("normal cancel generated timeout warning", output.String())
			}
		} else {
			if !errors.Is(err, context.DeadlineExceeded) || !IsTimeoutError(err) {
				t.Fatal("actual timeout classification lost", err)
			}
			if !strings.Contains(output.String(), `"msg":"p2p request timed out"`) || !strings.Contains(output.String(), `"level":"WARN"`) {
				t.Fatal("actual timeout warning suppressed", output.String())
			}
		}
		_ = host.Close()
	}
}
