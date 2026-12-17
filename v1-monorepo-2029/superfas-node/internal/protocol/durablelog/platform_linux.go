//go:build linux && !android

package durablelog

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"syscall"
)

// The private directory is caller-owned and must not be renamed, replaced or
// modified by other same-UID actors. Descriptor-relative traversal removes
// symlink traversal and keeps all file operations on the pinned directory.
func openPlatform(directory, name string) (fileOps, bool, func() error, func() error, func() error, error) {
	if !filepath.IsAbs(directory) || filepath.Clean(directory) != directory ||
		name == "" || name == "." || name == ".." ||
		strings.ContainsAny(name, "/\\\x00") {
		return nil, false, nil, nil, nil, ErrPath
	}
	dirFD, err := syscall.Open("/", syscall.O_RDONLY|syscall.O_DIRECTORY|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0)
	if err != nil {
		return nil, false, nil, nil, nil, ioError("root directory open", err)
	}
	for _, part := range strings.Split(strings.TrimPrefix(directory, "/"), "/") {
		if part == "" {
			continue
		}
		next, openErr := syscall.Openat(dirFD, part, syscall.O_RDONLY|syscall.O_DIRECTORY|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0)
		closeErr := syscall.Close(dirFD)
		if openErr != nil {
			return nil, false, nil, nil, nil, errors.Join(ErrPath, openErr, closeErr)
		}
		if closeErr != nil {
			_ = syscall.Close(next)
			return nil, false, nil, nil, nil, ioError("directory walk close", closeErr)
		}
		dirFD = next
	}
	dir := os.NewFile(uintptr(dirFD), "durablelog-directory")
	closeDir := func() error { return dir.Close() }
	if err := checkDirectory(dirFD); err != nil {
		_ = closeDir()
		return nil, false, nil, nil, nil, err
	}
	flags := syscall.O_RDWR | syscall.O_NOFOLLOW | syscall.O_CLOEXEC | syscall.O_NONBLOCK
	fd, err := syscall.Openat(dirFD, name, flags|syscall.O_CREAT|syscall.O_EXCL, 0600)
	created := err == nil
	if errors.Is(err, syscall.EEXIST) {
		fd, err = syscall.Openat(dirFD, name, flags, 0)
	}
	if err != nil {
		_ = closeDir()
		return nil, false, nil, nil, nil, errors.Join(ErrPath, err)
	}
	f := os.NewFile(uintptr(fd), "durablelog-file")
	fail := func(err error) (fileOps, bool, func() error, func() error, func() error, error) {
		_ = f.Close()
		_ = closeDir()
		return nil, false, nil, nil, nil, err
	}
	if err := checkFile(fd); err != nil {
		return fail(err)
	}
	if err := syscall.Flock(fd, syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		if errors.Is(err, syscall.EWOULDBLOCK) || errors.Is(err, syscall.EAGAIN) {
			return fail(ErrLocked)
		}
		return fail(ioError("file lock", err))
	}
	guard := func() error {
		if err := checkDirectory(dirFD); err != nil {
			return err
		}
		if err := checkFile(fd); err != nil {
			return err
		}
		probeFD, err := syscall.Openat(dirFD, name, syscall.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_CLOEXEC|syscall.O_NONBLOCK, 0)
		if err != nil {
			return errors.Join(ErrPath, err)
		}
		var opened, named syscall.Stat_t
		statErr := syscall.Fstat(fd, &opened)
		if statErr == nil {
			statErr = syscall.Fstat(probeFD, &named)
		}
		closeErr := syscall.Close(probeFD)
		if statErr != nil || closeErr != nil {
			return ioError("inode check", errors.Join(statErr, closeErr))
		}
		if opened.Dev != named.Dev || opened.Ino != named.Ino {
			return ErrPath
		}
		return nil
	}
	if err := guard(); err != nil {
		return fail(err)
	}
	// No explicit LOCK_UN: closing this descriptor releases its flock only at
	// actual close, avoiding an unlocked-yet-live file window.
	return f, created, guard, closeDir, dir.Sync, nil
}

func checkDirectory(fd int) error {
	var stat syscall.Stat_t
	if err := syscall.Fstat(fd, &stat); err != nil {
		return ioError("directory stat", err)
	}
	if stat.Mode&syscall.S_IFMT != syscall.S_IFDIR || stat.Mode&07777 != 0700 || stat.Uid != uint32(os.Geteuid()) {
		return ErrPath
	}
	return nil
}

func checkFile(fd int) error {
	var stat syscall.Stat_t
	if err := syscall.Fstat(fd, &stat); err != nil {
		return ioError("file stat", err)
	}
	if stat.Mode&syscall.S_IFMT != syscall.S_IFREG || stat.Mode&07777 != 0600 ||
		stat.Uid != uint32(os.Geteuid()) || stat.Nlink != 1 {
		return ErrPath
	}
	return nil
}
