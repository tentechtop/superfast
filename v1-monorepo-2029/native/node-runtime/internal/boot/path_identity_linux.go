// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
//go:build linux

package boot

import (
	"crypto/rand"
	"errors"
	"io"
	"os"
	"path/filepath"
	"syscall"
)

type directoryGuard struct {
	initialization
	root, kv                               string
	rootInfo, kvInfo, intentInfo, sealInfo os.FileInfo
	lease                                  *os.File
	owned                                  bool
	completionAttempted                    bool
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

func readIdentity(path string, synchronize bool) (record, os.FileInfo, error) {
	fd, err := syscall.Open(path, syscall.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_CLOEXEC|syscall.O_NONBLOCK, 0)
	if err != nil {
		return record{}, nil, errors.Join(ErrIdentity, err)
	}
	f := os.NewFile(uintptr(fd), "infra-identity")
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return record{}, nil, errors.Join(ErrIdentity, err)
	}
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok || !info.Mode().IsRegular() || info.Mode().Perm() != 0600 || info.Mode()&(os.ModeSetuid|os.ModeSetgid|os.ModeSticky) != 0 || stat.Uid != uint32(os.Geteuid()) || stat.Nlink != 1 || info.Size() != recordSize {
		return record{}, nil, ErrIdentity
	}
	raw, err := io.ReadAll(io.LimitReader(f, recordSize+1))
	if err != nil {
		return record{}, nil, errors.Join(ErrIdentity, err)
	}
	r, err := decodeIdentity(raw)
	if err != nil {
		return record{}, nil, err
	}
	after, err := os.Lstat(path)
	if err != nil || !os.SameFile(info, after) {
		return record{}, nil, ErrIdentity
	}
	if synchronize {
		if err := errors.Join(f.Sync(), syncDirectory(filepath.Dir(path))); err != nil {
			return r, info, errors.Join(ErrUnknown, err)
		}
	}
	if err := f.Close(); err != nil {
		return r, info, errors.Join(ErrUnknown, err)
	}
	return r, info, nil
}

func writeIdentity(root, name, stage string, r record, observer stageObserver) (os.FileInfo, error) {
	return writeIdentityObserved(root, name, stage, r, observer, nil)
}
func writeIdentityObserved(root, name, stage string, r record, observer stageObserver, ops *faultLatchIO) (info os.FileInfo, result error) {
	p := filepath.Join(root, name)
	open := func(p string) (faultFile, error) {
		fd, err := syscall.Open(p, syscall.O_WRONLY|syscall.O_CREAT|syscall.O_EXCL|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0600)
		if err != nil {
			return nil, err
		}
		return os.NewFile(uintptr(fd), "infra-identity-create"), nil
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
	f, err := open(p)
	if err != nil {
		return nil, errors.Join(ErrUnknown, err)
	}
	closed := false
	defer func() {
		if !closed {
			result = errors.Join(result, f.Close())
		}
	}()
	info, err = f.Stat()
	if err != nil {
		return nil, errors.Join(ErrUnknown, err)
	}
	if err := atStage(observer, stage+"_opened"); err != nil {
		return info, err
	}
	raw := encode(r)
	n, err := f.Write(raw)
	if err != nil || n != len(raw) {
		return info, errors.Join(ErrUnknown, err, io.ErrShortWrite)
	}
	if err := atStage(observer, stage+"_written"); err != nil {
		return info, err
	}
	if err := errors.Join(f.Sync(), syncDir(root)); err != nil {
		return info, errors.Join(ErrUnknown, err)
	}
	closeErr := f.Close()
	closed = true
	if err := closeErr; err != nil {
		return info, errors.Join(ErrUnknown, err)
	}
	if err := atStage(observer, stage+"_synced"); err != nil {
		return info, err
	}
	got, after, err := readIdentity(p, false)
	if err != nil || got != r || !os.SameFile(info, after) {
		return info, errors.Join(ErrUnknown, ErrIdentity, err)
	}
	return info, nil
}

func prepareDirectories(root string, network Network, observer stageObserver) (g directoryGuard, pending bool, result error) {
	return prepareDirectoriesObserved(root, network, observer, nil)
}
func prepareDirectoriesObserved(root string, network Network, observer stageObserver, hooks *initializationHooks) (g directoryGuard, pending bool, result error) {
	if !filepath.IsAbs(root) || filepath.Clean(root) != root || root == "/" {
		return g, false, ErrPath
	}
	created := true
	if err := initializationMkdir(hooks, "root", root, 0700); err != nil {
		if !errors.Is(err, os.ErrExist) {
			return g, false, errors.Join(ErrPath, err)
		}
		created = false
	}
	g.root, g.kv = root, filepath.Join(root, "infra-kv-v1")
	var err error
	g.rootInfo, err = privateDirectory(root)
	if err != nil {
		return g, false, err
	}
	fd, err := syscall.Open(root, syscall.O_RDONLY|syscall.O_DIRECTORY|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0)
	if err != nil {
		return g, false, errors.Join(ErrPath, err)
	}
	g.lease = os.NewFile(uintptr(fd), "infra-root-lease")
	observed := false
	defer func() {
		if result != nil {
			if observed && g.owned && g.first.Network == network {
				var ops *faultLatchIO
				var faultObserver stageObserver
				if hooks != nil {
					ops = hooks.faultIO
					faultObserver = hooks.faultObserver
				}
				result = saveInitializationFault(g, g.first, result, ops, faultObserver)
			}
			result = errors.Join(result, g.release())
		}
	}()
	if err := syscall.Flock(fd, syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		return g, false, errors.Join(ErrLocked, err)
	}
	g.owned = true
	if info, err := g.lease.Stat(); err != nil || !os.SameFile(info, g.rootInfo) {
		return g, false, ErrPath
	}
	if err := initializationSync(hooks, "root_parent", filepath.Dir(root)); err != nil {
		return g, false, err
	}
	if created {
		if err := atStage(observer, "root_created"); err != nil {
			return g, false, err
		}
		entries, readErr := os.ReadDir(root)
		if readErr != nil || len(entries) != 0 {
			return g, false, ErrIdentity
		}
		g.first = record{Network: network, Boot: 1}
		if _, err := rand.Read(g.first.StorageID[:]); err != nil {
			return g, false, err
		}
		if _, err := rand.Read(g.first.RunID[:]); err != nil {
			return g, false, err
		}
		if _, err := decodeIdentity(encode(g.first)); err != nil {
			return g, false, err
		}
		var ops *faultLatchIO
		if hooks != nil {
			ops = hooks.identity
		}
		g.intentInfo, err = writeIdentityObserved(root, identityName, "intent", g.first, observer, ops)
	} else {
		g.resumed = true
		g.first, g.intentInfo, err = readIdentity(filepath.Join(root, identityName), true)
	}
	if err != nil {
		observed = errors.Is(err, ErrUnknown)
		return g, false, err
	}
	if g.first.Network != network {
		return g, false, ErrNetwork
	}
	g.pending = true
	seal := filepath.Join(root, completionName)
	if _, err := os.Lstat(seal); err == nil {
		var completed record
		completed, g.sealInfo, err = readIdentity(seal, true)
		if err != nil || completed != g.first {
			observed = errors.Is(err, ErrUnknown)
			return g, false, errors.Join(ErrIdentity, err)
		}
		g.pending = false
	} else if !errors.Is(err, os.ErrNotExist) {
		return g, false, errors.Join(ErrIdentity, err)
	}
	if _, err := os.Lstat(g.kv); errors.Is(err, os.ErrNotExist) {
		if !g.pending {
			return g, false, ErrIdentity
		}
		if err := checkFaultLatch(g); err != nil {
			return g, false, err
		}
		if err := initializationMkdir(hooks, "kv", g.kv, 0700); err != nil {
			observed = true
			return g, false, errors.Join(ErrPath, err)
		}
	} else if err != nil {
		return g, false, errors.Join(ErrPath, err)
	}
	g.kvInfo, err = privateDirectory(g.kv)
	if err != nil {
		return g, false, err
	}
	if err := initializationSync(hooks, "kv_parent", root); err != nil {
		observed = true
		return g, false, err
	}
	entries, err := os.ReadDir(g.kv)
	if err != nil {
		return g, false, err
	}
	g.emptyKV = len(entries) == 0
	if !g.pending && g.emptyKV {
		return g, false, ErrIdentity
	}
	if err := atStage(observer, "kv_created"); err != nil {
		observed = true
		return g, false, err
	}
	if err := g.check(); err != nil {
		return g, false, err
	}
	return g, g.pending, nil
}

func (g *directoryGuard) complete(observer stageObserver) error {
	return g.completeObserved(observer, nil)
}
func (g *directoryGuard) completeObserved(observer stageObserver, hooks *initializationHooks) error {
	if g.pending {
		g.completionAttempted = true
		var ops *faultLatchIO
		if hooks != nil {
			ops = hooks.completion
		}
		info, err := writeIdentityObserved(g.root, completionName, "completion", g.first, observer, ops)
		g.sealInfo = info
		if err != nil {
			return err
		}
		g.sealInfo, g.pending = info, false
	}
	return g.check()
}

func (g directoryGuard) check() error {
	if err := g.checkRoot(); err != nil {
		return err
	}
	k, err := privateDirectory(g.kv)
	if err != nil || !os.SameFile(k, g.kvInfo) {
		return ErrPath
	}
	intent, info, err := readIdentity(filepath.Join(g.root, identityName), false)
	if err != nil || intent != g.first || !os.SameFile(info, g.intentInfo) {
		return ErrIdentity
	}
	if g.pending {
		if _, err := os.Lstat(filepath.Join(g.root, completionName)); !errors.Is(err, os.ErrNotExist) {
			return ErrIdentity
		}
	} else {
		seal, info, err := readIdentity(filepath.Join(g.root, completionName), false)
		if err != nil || seal != g.first || !os.SameFile(info, g.sealInfo) {
			return ErrIdentity
		}
	}
	return nil
}
func (g directoryGuard) checkRoot() error {
	r, err := privateDirectory(g.root)
	if err != nil || !os.SameFile(r, g.rootInfo) {
		return ErrPath
	}
	if g.lease == nil || !g.owned {
		return ErrPath
	}
	if info, err := g.lease.Stat(); err != nil || !os.SameFile(info, r) {
		return ErrPath
	}
	return nil
}

func (g directoryGuard) release() error {
	if g.lease == nil {
		return nil
	}
	return g.lease.Close()
}
