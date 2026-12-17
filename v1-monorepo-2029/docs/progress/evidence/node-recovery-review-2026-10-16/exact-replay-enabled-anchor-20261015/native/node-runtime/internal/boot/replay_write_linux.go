// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
//go:build linux

package boot

import (
	"bytes"
	"errors"

	storage "superfast.local/node-storage"
	"superfast.local/node/internal/protocol/durablelog"
)

type replayIntentLog interface {
	Append([]byte) (durablelog.Receipt, error)
	Records() ([]durablelog.Record, error)
	Close() error
}

type replayWrites struct {
	log    replayIntentLog
	anchor *boundReplayAnchor
	last   replayWrite
	count  uint64
}

func loadReplayWrites(g directoryGuard, db storeIO, current record, pending, create bool, observer stageObserver) (out *replayWrites, result error) {
	n := g.first.Network
	l, anchor, err := openReplayIntent(g, db, pending, create, observer)
	if err != nil {
		return nil, err
	}
	if l == nil {
		return nil, nil
	}
	defer func() {
		if out == nil {
			result = errors.Join(result, l.Close())
		}
	}()
	rows, err := l.Records()
	if err != nil {
		return nil, errors.Join(ErrReplayPending, err)
	}
	w := &replayWrites{log: l, anchor: anchor}
	for _, row := range rows {
		op, err := decodeReplayWrite(row.Payload())
		if err != nil || row.Sequence() != w.count+1 || op.run.Network != n || op.run.StorageID != g.first.StorageID || op.run.Boot > current.Boot {
			return nil, ErrReplayPending
		}
		if w.count == 0 {
			if op.exists != anchor.value.exists || op.before != anchor.value.baseline {
				return nil, ErrReplayAnchor
			}
		} else {
			if !op.exists || op.before != w.last.after || op.run.Boot < w.last.run.Boot || op.run.Boot == w.last.run.Boot && op.run.RunID != w.last.run.RunID {
				return nil, ErrReplayPending
			}
		}
		w.last, w.count = op, row.Sequence()
	}
	if err := w.verifyPoint(db); err != nil {
		return nil, err
	}
	if w.count != 0 && w.last.run.Boot == current.Boot && (!current.Clean || current.RunID != w.last.run.RunID) {
		return nil, ErrReplayPending
	}
	return w, nil
}

func (w *replayWrites) verifyPoint(db storeIO) error {
	if err := w.checkAnchor(); err != nil {
		return err
	}
	if w.count == 0 {
		point, exists, err := actualReplayPoint(db)
		if err != nil || exists != w.anchor.value.exists || point != w.anchor.value.baseline {
			return errors.Join(ErrReplayAnchor, err)
		}
		return nil
	}
	b, err := db.Get([]byte(replayKey))
	if err != nil || !bytes.Equal(b, encodeReplay(w.last.after)) {
		return errors.Join(ErrReplayPending, err)
	}
	return nil
}

func (w *replayWrites) checkAnchor() error { return w.anchor.check() }

func (w *replayWrites) Close() error { return w.log.Close() }

func (c *core) persistReplay(before ReplayPoint, exists bool, next ReplayPoint) error {
	fail := func(err error) error { c.unknown = true; return errors.Join(ErrUnknown, err) }
	if err := atStage(c.replayObserver, "replay_before_intent"); err != nil {
		return fail(err)
	}
	if c.writes == nil {
		w, err := loadReplayWrites(c.guard, c.db, c.current, false, true, c.replayObserver)
		if err != nil {
			return fail(err)
		}
		c.writes = w
	}
	w := c.writes
	if err := w.verifyPoint(c.db); err != nil {
		return fail(err)
	}
	if w.count != 0 && (!exists || before != w.last.after) {
		return fail(ErrReplayPending)
	}
	op := replayWrite{run: c.current, exists: exists, before: before, after: next}
	raw := encodeReplayWrite(op)
	receipt, err := w.log.Append(raw)
	if err != nil {
		return fail(err)
	}
	sequence, seqErr := receipt.Sequence()
	payload, payloadErr := receipt.Payload()
	if seqErr != nil || payloadErr != nil || sequence != w.count+1 || !bytes.Equal(payload, raw) {
		return fail(ErrReplayPending)
	}
	w.last, w.count = op, sequence
	if err := atStage(c.replayObserver, "replay_intent_ack"); err != nil {
		return fail(err)
	}
	if err := c.guard.check(); err != nil {
		return fail(err)
	}
	if err := w.checkAnchor(); err != nil {
		return fail(err)
	}
	if err := c.db.Apply([]storage.Mutation{{Key: []byte(replayKey), Value: encodeReplay(next)}}); err != nil {
		return fail(err)
	}
	if err := atStage(c.replayObserver, "replay_db_ack"); err != nil {
		return fail(err)
	}
	if err := c.guard.check(); err != nil {
		return fail(err)
	}
	if err := w.checkAnchor(); err != nil {
		return fail(err)
	}
	if err := atStage(c.replayObserver, "replay_checked"); err != nil {
		return fail(err)
	}
	return nil
}
