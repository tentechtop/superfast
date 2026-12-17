package utils

import (
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const archiveTimeFormat = "20060102T150405.000000000Z"

// RotatingWriter owns one active file. Archives are bounded by both count and
// age; unrelated files in the directory are never considered for removal.
type RotatingWriter struct {
	mu          sync.Mutex
	path        string
	maxBytes    int64
	backups     int
	retention   time.Duration
	file        *os.File
	size        int64
	opened      time.Time
	nextCleanup time.Time
	sequence    uint64
	closed      bool
	now         func() time.Time
}

func OpenRotatingWriter(path string, maxBytes int64, backups, retentionDays int) (*RotatingWriter, error) {
	if strings.TrimSpace(path) == "" || maxBytes < 1 || backups < 1 || retentionDays < 1 || retentionDays > 3650 {
		return nil, errors.New("logging: path, size, backups and retention days must be positive")
	}
	abs, err := filepath.Abs(path)
	if err != nil {
		return nil, err
	}
	w := &RotatingWriter{path: abs, maxBytes: maxBytes, backups: backups, retention: time.Duration(retentionDays) * 24 * time.Hour, now: time.Now}
	if err := os.MkdirAll(filepath.Dir(abs), 0700); err != nil {
		return nil, fmt.Errorf("logging: create directory: %w", err)
	}
	if err := w.open(); err != nil {
		return nil, err
	}
	if w.size > w.maxBytes || (w.size > 0 && w.now().Sub(w.opened) >= w.retention) {
		if err := w.rotate(); err != nil {
			if w.file != nil {
				_ = w.file.Close()
			}
			return nil, err
		}
	}
	if err := w.cleanup(); err != nil {
		if w.file != nil {
			_ = w.file.Close()
		}
		return nil, err
	}
	return w, nil
}

func (w *RotatingWriter) open() error {
	f, err := os.OpenFile(w.path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
	if err != nil {
		return fmt.Errorf("logging: open file: %w", err)
	}
	info, err := f.Stat()
	if err != nil {
		_ = f.Close()
		return err
	}
	w.file, w.size, w.opened = f, info.Size(), info.ModTime()
	return nil
}

func (w *RotatingWriter) Write(data []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.closed {
		return 0, os.ErrClosed
	}
	if int64(len(data)) > w.maxBytes {
		return 0, fmt.Errorf("logging: record exceeds file size limit (%d bytes)", w.maxBytes)
	}
	if w.size > 0 && (int64(len(data)) > w.maxBytes-w.size || w.now().Sub(w.opened) >= w.retention) {
		if err := w.rotate(); err != nil {
			return 0, err
		}
	}
	if !w.now().Before(w.nextCleanup) {
		if err := w.cleanup(); err != nil {
			return 0, err
		}
	}
	if w.file == nil {
		return 0, errors.New("logging: active file is unavailable")
	}
	n, err := w.file.Write(data)
	w.size += int64(n)
	if err == nil && n != len(data) {
		err = io.ErrShortWrite
	}
	return n, err
}

func (w *RotatingWriter) rotate() error {
	if w.file == nil {
		return errors.New("logging: cannot rotate unavailable file")
	}
	if err := w.file.Sync(); err != nil {
		return err
	}
	if err := w.file.Close(); err != nil {
		w.file = nil
		return err
	}
	w.file = nil
	var target string
	for {
		w.sequence++
		target = fmt.Sprintf("%s.%s.%d", w.path, w.now().UTC().Format(archiveTimeFormat), w.sequence)
		if _, err := os.Lstat(target); os.IsNotExist(err) {
			break
		} else if err != nil {
			return err
		}
	}
	if err := os.Rename(w.path, target); err != nil {
		_ = w.open()
		return fmt.Errorf("logging: rotate: %w", err)
	}
	if err := w.open(); err != nil {
		return err
	}
	w.opened = w.now()
	return w.cleanup()
}

func (w *RotatingWriter) cleanup() error {
	entries, err := os.ReadDir(filepath.Dir(w.path))
	if err != nil {
		return err
	}
	type archive struct {
		path     string
		modified time.Time
	}
	var archives []archive
	prefix := filepath.Base(w.path) + "."
	for _, e := range entries {
		if e.IsDir() || e.Type()&os.ModeSymlink != 0 || !strings.HasPrefix(e.Name(), prefix) {
			continue
		}
		tail := strings.TrimPrefix(e.Name(), prefix)
		at := strings.LastIndexByte(tail, '.')
		if at < 0 {
			continue
		}
		if _, err := time.Parse(archiveTimeFormat, tail[:at]); err != nil {
			continue
		}
		if _, err := strconv.ParseUint(tail[at+1:], 10, 64); err != nil {
			continue
		}
		info, err := e.Info()
		if err != nil {
			return err
		}
		archives = append(archives, archive{filepath.Join(filepath.Dir(w.path), e.Name()), info.ModTime()})
	}
	sort.Slice(archives, func(i, j int) bool {
		if archives[i].modified.Equal(archives[j].modified) {
			return archives[i].path > archives[j].path
		}
		return archives[i].modified.After(archives[j].modified)
	})
	for i, a := range archives {
		if i >= w.backups || w.now().Sub(a.modified) >= w.retention {
			if err := os.Remove(a.path); err != nil && !os.IsNotExist(err) {
				return fmt.Errorf("logging: remove archive: %w", err)
			}
		}
	}
	w.nextCleanup = w.now().Add(time.Hour)
	return nil
}

// Prune enforces retention even while the node has no new log records.
func (w *RotatingWriter) Prune() error {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.closed {
		return os.ErrClosed
	}
	if w.size > 0 && w.now().Sub(w.opened) >= w.retention {
		return w.rotate()
	}
	return w.cleanup()
}

func (w *RotatingWriter) Close() error {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.closed {
		return nil
	}
	w.closed = true
	if w.file == nil {
		return nil
	}
	return errors.Join(w.file.Sync(), w.file.Close())
}
