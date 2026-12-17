package blockchain

import "superfast-node/database"

// Startup repair and derived-index migration are explicit write capabilities;
// read-only helpers below them receive only Getter or PrefixReader. Neither
// capability can close, reinitialize, migrate or compact the underlying engine.
type snapshotWriter interface {
	database.Snapshotter
	database.AtomicWriter
}

type stateRecoveryStore interface {
	snapshotWriter
	database.PrefixReader
}

type transactionIndexStore interface {
	snapshotWriter
	database.Getter
	database.Putter
}

type addressHistoryIndexStore interface {
	snapshotWriter
	IsEmpty(database.Table) (bool, error)
}
