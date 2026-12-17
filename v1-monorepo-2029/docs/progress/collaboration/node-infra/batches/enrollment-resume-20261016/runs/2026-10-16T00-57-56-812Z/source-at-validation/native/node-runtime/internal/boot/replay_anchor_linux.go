// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
//go:build linux

package boot

import (
	"bytes"
	"errors"
	"io"
	"os"
	"path/filepath"
	"syscall"

	storage "superfast.local/node-storage"
	"superfast.local/node/internal/protocol/durablelog"
)

type boundReplayAnchor struct {
	value replayAnchor
	info  os.FileInfo
	guard directoryGuard
}

// Open an existing private regular file without following links or blocking on a FIFO.
func openReplayFile(path string) (*os.File, os.FileInfo, error) {
	fd, err := syscall.Open(path, syscall.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_CLOEXEC|syscall.O_NONBLOCK, 0)
	if err != nil {
		return nil, nil, errors.Join(ErrReplayAnchor, err)
	}
	f := os.NewFile(uintptr(fd), "infra-replay-binding")
	info, err := f.Stat()
	if err != nil {
		f.Close()
		return nil, nil, errors.Join(ErrReplayAnchor, err)
	}
	s, ok := info.Sys().(*syscall.Stat_t)
	if !ok || !info.Mode().IsRegular() || info.Mode().Perm() != 0600 || info.Mode()&(os.ModeSetuid|os.ModeSetgid|os.ModeSticky) != 0 || s.Uid != uint32(os.Geteuid()) || s.Nlink != 1 {
		f.Close()
		return nil, nil, ErrReplayAnchor
	}
	after, err := os.Lstat(path)
	if err != nil || !os.SameFile(info, after) {
		f.Close()
		return nil, nil, ErrReplayAnchor
	}
	return f, info, nil
}

func readReplayAnchor(g directoryGuard, synchronize bool) (*boundReplayAnchor, error) {
	return readReplayAnchorTracked(g, synchronize, nil)
}
func readReplayAnchorTracked(g directoryGuard, synchronize bool, work *replayWork) (*boundReplayAnchor, error) {
	f, info, err := openReplayFile(filepath.Join(g.root, replayAnchorName))
	if err != nil {
		return nil, err
	}
	defer f.Close()
	if info.Size() != replayAnchorBytes {
		return nil, ErrReplayAnchor
	}
	b, err := io.ReadAll(io.LimitReader(f, replayAnchorBytes+1))
	if err != nil {
		return nil, errors.Join(ErrReplayAnchor, err)
	}
	a, err := decodeReplayAnchor(b)
	if err != nil || a.first != g.first {
		return nil, errors.Join(ErrReplayAnchor, err)
	}
	bound := &boundReplayAnchor{value: a, info: info, guard: g}
	if err := bound.check(); err != nil {
		return nil, err
	}
	if synchronize {
		if err := errors.Join(f.Sync(), syncDirectory(g.root)); err != nil {
			if work != nil {
				work.started = true
			}
			return nil, errors.Join(ErrUnknown, err)
		}
	}
	if err := f.Close(); err != nil {
		if synchronize && work != nil {
			work.started = true
		}
		return nil, errors.Join(ErrUnknown, err)
	}
	return bound, nil
}

func (b *boundReplayAnchor) check() error {
	if b == nil {
		return ErrReplayAnchor
	}
	g, a := b.guard, b.value
	if err := g.check(); err != nil {
		return errors.Join(ErrReplayAnchor, err)
	}
	r := g.rootInfo.Sys().(*syscall.Stat_t)
	if uint64(r.Dev) != a.rootDev || r.Ino != a.rootIno {
		return ErrReplayAnchor
	}
	f, info, err := openReplayFile(filepath.Join(g.root, replayAnchorName))
	if err != nil {
		return err
	}
	raw, readErr := io.ReadAll(io.LimitReader(f, replayAnchorBytes+1))
	closeErr := f.Close()
	if readErr != nil || closeErr != nil || info.Size() != replayAnchorBytes || !os.SameFile(info, b.info) || !bytes.Equal(raw, encodeReplayAnchor(a)) {
		return errors.Join(ErrReplayAnchor, readErr, closeErr)
	}
	l, li, err := openReplayFile(filepath.Join(g.root, replayWritesName))
	if err != nil {
		return err
	}
	header := make([]byte, 138)
	_, readErr = io.ReadFull(l, header)
	closeErr = l.Close()
	s := li.Sys().(*syscall.Stat_t)
	if readErr != nil || closeErr != nil || uint64(s.Dev) != a.logDev || s.Ino != a.logIno || !bytes.Equal(header, replayHeader(g.first)) {
		return errors.Join(ErrReplayAnchor, readErr, closeErr)
	}
	return nil
}

func actualReplayPoint(db storeIO) (ReplayPoint, bool, error) {
	b, err := db.Get([]byte(replayKey))
	if errors.Is(err, storage.ErrNotFound) {
		return ReplayPoint{}, false, nil
	}
	if err != nil {
		return ReplayPoint{}, false, err
	}
	p, err := decodeReplay(b)
	return p, true, err
}

func openReplayIntent(g directoryGuard, db storeIO, pending, create bool, observer stageObserver, work *replayWork) (log replayIntentLog, bound *boundReplayAnchor, result error) {
	_, ae := os.Lstat(filepath.Join(g.root, replayAnchorName))
	_, le := os.Lstat(filepath.Join(g.root, replayWritesName))
	absentA, absentL := errors.Is(ae, os.ErrNotExist), errors.Is(le, os.ErrNotExist)
	if (ae != nil && !absentA) || (le != nil && !absentL) {
		return nil, nil, errors.Join(ErrReplayAnchor, ae, le)
	}
	if absentA && absentL && !create {
		return nil, nil, nil
	}
	if pending {
		return nil, nil, ErrReplayPending
	}
	if absentA && !absentL || !absentA && absentL {
		return nil, nil, ErrReplayAnchor
	}
	var err error
	if !absentA {
		bound, err = readReplayAnchorTracked(g, true, work)
		if err != nil {
			return nil, nil, err
		}
	}
	var baseline ReplayPoint
	var exists bool
	if absentA {
		baseline, exists, err = actualReplayPoint(db)
		if err != nil {
			return nil, nil, errors.Join(ErrReplayAnchor, err)
		}
		if err := atStage(observer, "replay_before_enable"); err != nil {
			return nil, nil, err
		}
		if err := g.check(); err != nil {
			return nil, nil, err
		}
	}
	n := g.first.Network
	raw := replayHeader(g.first)
	var jid [32]byte
	copy(jid[:], raw[106:])
	if absentA {
		work.started = true
	}
	concrete, err := durablelog.Open(g.root, replayWritesName, durablelog.Header{NetworkID: n.NetworkID, ChainIDLE: n.ChainIDLE, GenesisHash: n.GenesisHash, JournalID: jid}, durablelog.DefaultLimits())
	if err != nil {
		return nil, nil, errors.Join(ErrReplayPending, err)
	}
	l := replayIntentLog(concrete)
	if work.hooks.intent != nil {
		l = work.hooks.intent(l)
	}
	defer func() {
		if log == nil {
			err := l.Close()
			work.closeErr = errors.Join(work.closeErr, err)
			result = errors.Join(result, err)
		}
	}()
	if absentA {
		f, li, err := openReplayFile(filepath.Join(g.root, replayWritesName))
		if err != nil {
			return nil, nil, err
		}
		header := make([]byte, 139)
		count, re := f.Read(header)
		ce := f.Close()
		rows, rowsErr := l.Records()
		if re != nil || ce != nil || li.Size() != 138 || count != 138 || !bytes.Equal(header[:count], raw) || rowsErr != nil || len(rows) != 0 {
			return nil, nil, errors.Join(ErrReplayAnchor, re, ce, rowsErr)
		}
		if err := atStage(observer, "replay_log_header"); err != nil {
			return nil, nil, err
		}
		r, ls := g.rootInfo.Sys().(*syscall.Stat_t), li.Sys().(*syscall.Stat_t)
		a := replayAnchor{first: g.first, rootDev: uint64(r.Dev), rootIno: r.Ino, logDev: uint64(ls.Dev), logIno: ls.Ino, exists: exists, baseline: baseline}
		openAnchor := func(p string) (faultFile, error) {
			fd, err := syscall.Open(p, syscall.O_WRONLY|syscall.O_CREAT|syscall.O_EXCL|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0600)
			if err != nil {
				return nil, err
			}
			return os.NewFile(uintptr(fd), "infra-replay-enable-create"), nil
		}
		syncDir := syncDirectory
		if ops := work.hooks.anchorIO; ops != nil {
			if ops.open != nil {
				openAnchor = ops.open
			}
			if ops.syncDir != nil {
				syncDir = ops.syncDir
			}
		}
		af, err := openAnchor(filepath.Join(g.root, replayAnchorName))
		if err != nil {
			return nil, nil, errors.Join(ErrUnknown, err)
		}
		closed := false
		defer func() {
			if !closed {
				result = errors.Join(result, af.Close())
			}
		}()
		if err := atStage(observer, "replay_anchor_opened"); err != nil {
			return nil, nil, err
		}
		payload := encodeReplayAnchor(a)
		written, err := af.Write(payload)
		if err != nil || written != len(payload) {
			return nil, nil, errors.Join(ErrUnknown, err, io.ErrShortWrite)
		}
		if err := atStage(observer, "replay_anchor_written"); err != nil {
			return nil, nil, err
		}
		if err := errors.Join(af.Sync(), syncDir(g.root)); err != nil {
			return nil, nil, errors.Join(ErrUnknown, err)
		}
		closeErr := af.Close()
		closed = true
		if err := closeErr; err != nil {
			return nil, nil, errors.Join(ErrUnknown, err)
		}
		bound, err = readReplayAnchor(g, false)
		if err != nil {
			return nil, nil, err
		}
		if err := atStage(observer, "replay_anchor_synced"); err != nil {
			return nil, nil, err
		}
	}
	if err := bound.check(); err != nil {
		return nil, nil, err
	}
	return l, bound, nil
}
