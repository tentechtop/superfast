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
)

// Private IO seam; production always uses the concrete fixed-path OS operations.
type faultFile interface {
	Write([]byte) (int, error)
	Sync() error
	Close() error
	Stat() (os.FileInfo, error)
}
type faultLatchIO struct {
	open    func(string) (faultFile, error)
	syncDir func(string) error
}

func checkFaultLatch(g directoryGuard) error {
	_, err := os.Lstat(filepath.Join(g.root, faultLatchName))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return errors.Join(ErrFaultLatched, err) // Every present or unreadable image refuses.
}

func saveTerminalFault(g directoryGuard, attempt record, kind faultKind, cause error, ops *faultLatchIO, observer stageObserver) error {
	latchErr := writeFaultLatch(g, attempt, kind, ops, observer)
	return errors.Join(ErrUnknown, cause, latchErr)
}

func writeFaultLatch(g directoryGuard, attempt record, kind faultKind, ops *faultLatchIO, observer stageObserver) (result error) {
	return writeFaultLatchChecked(g, attempt, kind, ops, observer, g.check)
}
func writeFaultLatchChecked(g directoryGuard, attempt record, kind faultKind, ops *faultLatchIO, observer stageObserver, validate func() error) (result error) {
	if err := validate(); err != nil {
		return errors.Join(ErrFaultSave, err)
	}
	stat := g.rootInfo.Sys().(*syscall.Stat_t)
	raw := encodeFault(faultRecord{first: g.first, attempt: attempt, rootDev: uint64(stat.Dev), rootIno: stat.Ino, kind: kind})
	if _, err := decodeFault(raw); err != nil {
		return err
	}
	open := func(p string) (faultFile, error) {
		fd, err := syscall.Open(p, syscall.O_WRONLY|syscall.O_CREAT|syscall.O_EXCL|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0600)
		if err != nil {
			return nil, err
		}
		return os.NewFile(uintptr(fd), "infra-terminal-fault-create"), nil
	}
	syncDir := syncDirectory
	if ops != nil {
		if ops.open != nil {
			open = ops.open
		}
		if ops.syncDir != nil {
			syncDir = ops.syncDir
		}
	}
	p := filepath.Join(g.root, faultLatchName)
	if err := atStage(observer, "fault_before_open"); err != nil {
		return errors.Join(ErrFaultSave, err)
	}
	if err := validate(); err != nil {
		return errors.Join(ErrFaultSave, err)
	}
	file, err := open(p)
	if err != nil {
		return errors.Join(ErrFaultSave, err)
	}
	info, statErr := file.Stat()
	stageErr := atStage(observer, "fault_opened")
	n, writeErr := file.Write(raw)
	if n != len(raw) {
		writeErr = errors.Join(writeErr, io.ErrShortWrite)
	}
	stageErr = errors.Join(stageErr, atStage(observer, "fault_written"))
	fileSyncErr := file.Sync()
	stageErr = errors.Join(stageErr, atStage(observer, "fault_file_synced"))
	dirSyncErr := syncDir(g.root)
	stageErr = errors.Join(stageErr, atStage(observer, "fault_directory_synced"))
	closeErr := file.Close()
	stageErr = errors.Join(stageErr, atStage(observer, "fault_closed"))
	guardErr := validate()
	// Read through the strict existing-file primitive. Even invalid/partial bytes
	// remain in place and will refuse startup; they never acknowledge saving.
	var verifyErr error
	f, after, readOpenErr := openReplayFile(p)
	if readOpenErr != nil {
		verifyErr = readOpenErr
	} else {
		b, readErr := io.ReadAll(io.LimitReader(f, faultLatchBytes+1))
		readCloseErr := f.Close()
		if statErr != nil || !os.SameFile(info, after) || !bytes.Equal(b, raw) || readErr != nil || readCloseErr != nil {
			verifyErr = errors.Join(ErrFaultSave, statErr, readErr, readCloseErr)
		}
	}
	err = errors.Join(statErr, stageErr, writeErr, fileSyncErr, dirSyncErr, closeErr, guardErr, verifyErr)
	if err != nil {
		return errors.Join(ErrFaultSave, err)
	}
	if err := atStage(observer, "fault_ack"); err != nil {
		return errors.Join(ErrFaultSave, err)
	}
	return nil
}
