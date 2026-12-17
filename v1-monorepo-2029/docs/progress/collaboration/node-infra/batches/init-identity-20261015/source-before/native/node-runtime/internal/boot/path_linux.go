// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
//go:build linux

package boot

import (
	"errors"
	"os"
	"path/filepath"
	"syscall"
)

type directoryGuard struct {
	root, kv         string
	rootInfo, kvInfo os.FileInfo
}

func privateDirectory(path string) (os.FileInfo, error) {
	info, err := os.Lstat(path)
	if err != nil {
		return nil, errors.Join(ErrPath, err)
	}
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 || info.Mode().Perm() != 0700 ||
		info.Mode()&(os.ModeSetuid|os.ModeSetgid|os.ModeSticky) != 0 || stat.Uid != uint32(os.Geteuid()) {
		return nil, ErrPath
	}
	return info, nil
}

func syncDirectory(path string) error {
	d, err := os.Open(path)
	if err != nil {
		return err
	}
	return errors.Join(d.Sync(), d.Close())
}

func prepareDirectories(root string) (directoryGuard, bool, error) {
	if !filepath.IsAbs(root) || filepath.Clean(root) != root || root == "/" {
		return directoryGuard{}, false, ErrPath
	}
	if err := os.Mkdir(root, 0700); err != nil && !errors.Is(err, os.ErrExist) {
		return directoryGuard{}, false, errors.Join(ErrPath, err)
	}
	rootInfo, err := privateDirectory(root)
	if err != nil {
		return directoryGuard{}, false, err
	}
	// Repeat even for an existing directory after a prior interrupted creation.
	if err := syncDirectory(filepath.Dir(root)); err != nil {
		return directoryGuard{}, false, err
	}
	kv := filepath.Join(root, "infra-kv-v1")
	fresh := true
	if err := os.Mkdir(kv, 0700); err != nil {
		if !errors.Is(err, os.ErrExist) {
			return directoryGuard{}, false, errors.Join(ErrPath, err)
		}
		fresh = false
	}
	kvInfo, err := privateDirectory(kv)
	if err != nil {
		return directoryGuard{}, false, err
	}
	if err := syncDirectory(root); err != nil {
		return directoryGuard{}, false, err
	}
	return directoryGuard{root, kv, rootInfo, kvInfo}, fresh, nil
}

func (g directoryGuard) check() error {
	r, err := privateDirectory(g.root)
	if err != nil || !os.SameFile(r, g.rootInfo) {
		return ErrPath
	}
	k, err := privateDirectory(g.kv)
	if err != nil || !os.SameFile(k, g.kvInfo) {
		return ErrPath
	}
	return nil
}
