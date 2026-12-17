package utils

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"superfast-node/internal/strictjson"
	"sync"
	"testing"
	"time"
)

func TestLoggingContextAndBusinessFieldsCannotShadowBuiltins(t *testing.T) {
	disabled := false
	dir := t.TempDir()
	l, err := OpenLogging(LoggingConfig{Directory: dir, Console: &disabled, AddSource: true}, ".")
	if err != nil {
		t.Fatal(err)
	}
	logger := NodeLogger(l.Logger, "node1", "stage", "node")
	logger.Info("ready", "node", "node1", "chain_id", "stage", "source", "public-account")
	if err := l.Close(); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(dir, "node.log"))
	if err != nil {
		t.Fatal(err)
	}
	for _, line := range bytes.Split(bytes.TrimSpace(data), []byte("\n")) {
		var record map[string]any
		if err := strictjson.Decode(line, &record); err != nil {
			t.Fatal("ambiguous JSON log", err)
		}
		if record["level"] != "INFO" {
			t.Fatal("severity shadowed", record)
		}
		if record["msg"] == "ready" {
			if record["event_source"] != "public-account" || record["context"].(map[string]any)["node"] != "node1" {
				t.Fatal("missing context or event source", record)
			}
		}
	}
}

func TestRotationBoundsConcurrentRecordsAndRetainsUnrelatedFiles(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "node.log")
	unrelated := filepath.Join(dir, "node.log.personal.backup")
	if err := os.WriteFile(unrelated, []byte("keep"), 0600); err != nil {
		t.Fatal(err)
	}
	w, err := OpenRotatingWriter(path, 128, 3, 7)
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for n := 0; n < 8; n++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := 0; j < 20; j++ {
				if _, err := w.Write([]byte("0123456789abcdef\n")); err != nil {
					t.Error(err)
					return
				}
			}
		}()
	}
	wg.Wait()
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	entries, _ := os.ReadDir(dir)
	if len(entries) > 5 {
		t.Fatalf("unbounded files: %d", len(entries))
	}
	for _, e := range entries {
		if e.Name() == filepath.Base(unrelated) {
			continue
		}
		data, err := os.ReadFile(filepath.Join(dir, e.Name()))
		if err != nil {
			t.Fatal(err)
		}
		if len(data) > 128 {
			t.Fatalf("size exceeded: %d", len(data))
		}
		for _, line := range strings.Split(strings.TrimSuffix(string(data), "\n"), "\n") {
			if line != "0123456789abcdef" {
				t.Fatalf("split or corrupted record: %q", line)
			}
		}
	}
	if _, err := os.Stat(unrelated); err != nil {
		t.Fatal("unrelated file deleted", err)
	}
	if _, err := w.Write([]byte("late")); !errors.Is(err, os.ErrClosed) {
		t.Fatal("write after close", err)
	}
}

func TestRetentionPrunesIdleArchivesAndRotatesOldActiveFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "node.log")
	w, err := OpenRotatingWriter(path, 64, 10, 1)
	if err != nil {
		t.Fatal(err)
	}
	defer w.Close()
	if _, err := w.Write([]byte("old record\n")); err != nil {
		t.Fatal(err)
	}
	old := time.Now().Add(-48 * time.Hour)
	archive := path + "." + old.UTC().Format(archiveTimeFormat) + ".1"
	if err := os.WriteFile(archive, []byte("archive"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(archive, old, old); err != nil {
		t.Fatal(err)
	}
	w.opened = old
	if err := w.Prune(); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(archive); !os.IsNotExist(err) {
		t.Fatal("expired archive remains", err)
	}
	info, err := os.Stat(path)
	if err != nil || info.Size() != 0 {
		t.Fatal("old active file not rotated", err)
	}
}

func TestLoggingConfigOverridesAndRejectsUnboundedSettings(t *testing.T) {
	t.Setenv("LOG_LEVEL", "warn")
	t.Setenv("LOG_DIR", "ops")
	t.Setenv("LOG_MAX_SIZE_MB", "2")
	t.Setenv("LOG_MAX_BACKUPS", "3")
	t.Setenv("LOG_RETENTION_DAYS", "4")
	t.Setenv("LOG_CONSOLE", "false")
	base := t.TempDir()
	c, err := (LoggingConfig{}).Resolve(base)
	if err != nil {
		t.Fatal(err)
	}
	if c.Level != "warn" || c.Directory != filepath.Join(base, "ops") || c.MaxSizeMB != 2 || c.MaxBackups != 3 || c.RetentionDays != 4 || *c.Console {
		t.Fatalf("wrong resolved config %+v", c)
	}
	for _, key := range []string{"LOG_MAX_SIZE_MB", "LOG_MAX_BACKUPS", "LOG_RETENTION_DAYS"} {
		original := os.Getenv(key)
		t.Setenv(key, "-1")
		if _, err := (LoggingConfig{}).Resolve(base); err == nil {
			t.Fatal("accepted negative", key)
		}
		t.Setenv(key, original)
	}
	t.Setenv("LOG_FILE", "../escape.log")
	if _, err := (LoggingConfig{}).Resolve(base); err == nil {
		t.Fatal("accepted path in filename")
	}
}

func TestLoggingFailureCancelsNodeAndIsReturnedOnClose(t *testing.T) {
	disabled := false
	l, err := OpenLogging(LoggingConfig{Directory: t.TempDir(), Console: &disabled}, ".")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := l.Context(context.Background())
	defer cancel()
	if err := l.file.Close(); err != nil {
		t.Fatal(err)
	}
	l.Logger.Error("disk failure test")
	select {
	case <-ctx.Done():
	case <-time.After(time.Second):
		t.Fatal("logging failure did not cancel node")
	}
	if err := l.Close(); err == nil {
		t.Fatal("logging failure lost on shutdown")
	}
}

func TestLoggerFiltersLevelsAndRedactsGroupsAndMaps(t *testing.T) {
	var b bytes.Buffer
	l, err := NewLogger(LoggerConfig{Level: "warn", Output: &b})
	if err != nil {
		t.Fatal(err)
	}
	l.Info("filtered")
	l.Warn("visible", slog.Group("credentials", "private_key", "should-never-appear"), "config", map[string]any{"staker_seed": "also-secret", "public_key": "public", "nested": map[string]any{"token": "third-secret"}})
	data := b.Bytes()
	if bytes.Contains(data, []byte("filtered")) || bytes.Contains(data, []byte("should-never-appear")) || bytes.Contains(data, []byte("also-secret")) || bytes.Contains(data, []byte("third-secret")) {
		t.Fatalf("unfiltered logging %s", data)
	}
	var record map[string]any
	if err := json.Unmarshal(data, &record); err != nil {
		t.Fatal(err)
	}
	if !bytes.Contains(data, []byte("public")) || !bytes.Contains(data, []byte("[REDACTED]")) {
		t.Fatal("missing public field or redaction")
	}
}
