// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package boot

import "superfast.local/node/internal/protocol/durablelog"

type replayIntentLog interface {
	Append([]byte) (durablelog.Receipt, error)
	Records() ([]durablelog.Record, error)
	Close() error
}

// All hooks are private. Public Open always uses concrete OS/engine operations.
type runtimeHooks struct {
	anchorIO *faultLatchIO
	intent   func(replayIntentLog) replayIntentLog
}
type replayWork struct {
	started  bool
	closeErr error
	hooks    runtimeHooks
}
