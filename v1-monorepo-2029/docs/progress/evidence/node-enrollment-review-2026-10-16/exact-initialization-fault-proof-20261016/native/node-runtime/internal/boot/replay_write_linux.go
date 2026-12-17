// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
//go:build linux

package boot

import (
	"bytes"
	"errors"

	storage "superfast.local/node-storage"
)

type replayWrites struct {
	log    replayIntentLog
	anchor *boundReplayAnchor
	last   replayWrite
	count  uint64
}

func loadReplayWrites(g directoryGuard, db storeIO, current record, pending, create bool, observer stageObserver) (out *replayWrites, result error) {
	return loadReplayWritesTracked(g, db, current, pending, create, observer, &replayWork{})
}
func loadReplayWritesTracked(g directoryGuard, db storeIO, current record, pending, create bool, observer stageObserver, work *replayWork) (out *replayWrites, result error) {
	n := g.first.Network
	l, anchor, err := openReplayIntent(g, db, pending, create, observer, work)
	if err != nil {
		return nil, err
	}
	if l == nil {
		return nil, nil
	}
	defer func() {
		if out == nil {
			err := l.Close()
			work.closeErr = errors.Join(work.closeErr, err)
			result = errors.Join(result, err)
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
	work := &replayWork{hooks: c.hooks}
	kind := faultEnable
	fail := func(err error) error {
		c.unknown = true
		if work.started {
			return c.stopPersistence(kind, c.current, err)
		}
		if work.closeErr != nil {
			return c.stopPersistence(faultIntentClose, c.current, err)
		}
		return errors.Join(ErrUnknown, err)
	}
	if err := atStage(c.replayObserver, "replay_before_intent"); err != nil {
		return fail(err)
	}
	if c.writes == nil {
		w, err := loadReplayWritesTracked(c.guard, c.db, c.current, false, true, c.replayObserver, work)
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
	work.started = true
	kind = faultIntent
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
