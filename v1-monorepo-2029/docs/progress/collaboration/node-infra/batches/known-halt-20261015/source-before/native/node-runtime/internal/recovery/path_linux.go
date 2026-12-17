// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
//go:build linux

package recovery

import (
	"crypto/sha256"
	"errors"
	"io"
	"os"
	"path/filepath"
	"syscall"

	"superfast.local/node/infra-runtime/internal/boot"
)

func prepareJournalDirectory(root string, create bool) (string, error) {
	dir := filepath.Join(root, JournalDirectory)
	if create {
		if err := os.Mkdir(dir, 0700); err != nil && !errors.Is(err, os.ErrExist) {
			return "", ErrHistory
		}
	}
	info, err := os.Lstat(dir)
	if err != nil {
		return "", ErrHistory
	}
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok || !info.IsDir() || info.Mode().Perm() != 0700 || info.Mode()&(os.ModeSymlink|os.ModeSetgid|os.ModeSetuid|os.ModeSticky) != 0 || stat.Uid != uint32(os.Geteuid()) {
		return "", ErrHistory
	}
	f, err := os.Open(root)
	if err != nil {
		return "", ErrHistory
	}
	err = errors.Join(f.Sync(), f.Close())
	if err != nil {
		return "", err
	}
	return dir, nil
}
func requireJournal(p string) error {
	info, err := os.Lstat(p)
	if err != nil || !info.Mode().IsRegular() || info.Mode().Perm() != 0600 {
		return ErrHistory
	}
	return nil
}

func journalIdentity(p string, before boot.ReplayPoint, exists bool) (uint64, [32]byte, error) {
	fd, err := syscall.Open(p, syscall.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_CLOEXEC|syscall.O_NONBLOCK, 0)
	if err != nil {
		return 0, [32]byte{}, ErrHistory
	}
	f := os.NewFile(uintptr(fd), "recovery-journal")
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return 0, [32]byte{}, ErrHistory
	}
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok || !info.Mode().IsRegular() || info.Mode().Perm() != 0600 || stat.Uid != uint32(os.Geteuid()) || stat.Nlink != 1 || info.Size() < 138 || info.Size() > 64<<20 {
		return 0, [32]byte{}, ErrHistory
	}
	h := sha256.New()
	if exists {
		if uint64(info.Size()) < before.FileBytes {
			return 0, [32]byte{}, ErrHistory
		}
		prefix := sha256.New()
		if _, err := io.CopyN(io.MultiWriter(h, prefix), f, int64(before.FileBytes)); err != nil {
			return 0, [32]byte{}, ErrHistory
		}
		var sum [32]byte
		copy(sum[:], prefix.Sum(nil))
		if sum != before.FileHash {
			return 0, [32]byte{}, ErrHistory
		}
	}
	if _, err := io.Copy(h, io.LimitReader(f, info.Size()+1)); err != nil {
		return 0, [32]byte{}, ErrHistory
	}
	position, err := f.Seek(0, io.SeekCurrent)
	if err != nil || position != info.Size() {
		return 0, [32]byte{}, ErrHistory
	}
	after, err := f.Stat()
	if err != nil || after.Size() != info.Size() || after.ModTime() != info.ModTime() {
		return 0, [32]byte{}, ErrHistory
	}
	var sum [32]byte
	copy(sum[:], h.Sum(nil))
	return uint64(info.Size()), sum, nil
}
