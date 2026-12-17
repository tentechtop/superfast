package rpc

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"sync/atomic"
)

type requestIDKey struct{}

var fallbackRequestID atomic.Uint64

// RequestID is server generated, independent of the untrusted JSON-RPC id and
// HTTP headers. One HTTP batch shares a trace; each method has its own log.
func RequestID(ctx context.Context) string {
	id, _ := ctx.Value(requestIDKey{}).(string)
	return id
}
func withRequestID(ctx context.Context) context.Context {
	var id [16]byte
	if _, err := rand.Read(id[:]); err == nil {
		return context.WithValue(ctx, requestIDKey{}, hex.EncodeToString(id[:]))
	}
	return context.WithValue(ctx, requestIDKey{}, fmt.Sprintf("local-%d", fallbackRequestID.Add(1)))
}
