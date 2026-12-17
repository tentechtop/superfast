package utils

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// LoggingConfig is local operational policy and is excluded from chain identity.
type LoggingConfig struct {
	Level         string `json:"level,omitempty"`
	Format        string `json:"format,omitempty"`
	Directory     string `json:"directory,omitempty"`
	Filename      string `json:"filename,omitempty"`
	MaxSizeMB     int    `json:"max_size_mb,omitempty"`
	MaxBackups    int    `json:"max_backups,omitempty"`
	RetentionDays int    `json:"retention_days,omitempty"`
	Console       *bool  `json:"console,omitempty"`
	AddSource     bool   `json:"add_source,omitempty"`
}

func (c LoggingConfig) Resolve(baseDirectory string) (LoggingConfig, error) {
	var err error
	for key, dest := range map[string]*string{"LOG_LEVEL": &c.Level, "LOG_FORMAT": &c.Format, "LOG_DIR": &c.Directory, "LOG_FILE": &c.Filename} {
		if value, ok := os.LookupEnv(key); ok {
			*dest = value
		}
	}
	for key, dest := range map[string]*int{"LOG_MAX_SIZE_MB": &c.MaxSizeMB, "LOG_MAX_BACKUPS": &c.MaxBackups, "LOG_RETENTION_DAYS": &c.RetentionDays} {
		if value, ok := os.LookupEnv(key); ok {
			*dest, err = strconv.Atoi(value)
			if err != nil || *dest <= 0 {
				return c, fmt.Errorf("logging: %s must be a positive integer", key)
			}
		}
	}
	for key, dest := range map[string]*bool{"LOG_ADD_SOURCE": &c.AddSource} {
		if value, ok := os.LookupEnv(key); ok {
			*dest, err = strconv.ParseBool(value)
			if err != nil {
				return c, fmt.Errorf("logging: invalid %s", key)
			}
		}
	}
	if value, ok := os.LookupEnv("LOG_CONSOLE"); ok {
		console, err := strconv.ParseBool(value)
		if err != nil {
			return c, errors.New("logging: invalid LOG_CONSOLE")
		}
		c.Console = &console
	}
	if _, err := ParseLogLevel(c.Level); err != nil {
		return c, err
	}
	c.Level = strings.ToLower(strings.TrimSpace(c.Level))
	if c.Level == "" {
		c.Level = "info"
	}
	if c.Format, err = ParseLogFormat(c.Format); err != nil {
		return c, err
	}
	if c.MaxSizeMB == 0 {
		c.MaxSizeMB = 100
	}
	if c.MaxBackups == 0 {
		c.MaxBackups = 10
	}
	if c.RetentionDays == 0 {
		c.RetentionDays = 7
	}
	if c.MaxSizeMB < 1 || c.MaxSizeMB > 1024 || c.MaxBackups < 1 || c.MaxBackups > 1000 || c.RetentionDays < 1 || c.RetentionDays > 3650 {
		return c, errors.New("logging: size must be 1..1024 MiB, backups 1..1000, retention 1..3650 days")
	}
	if c.Directory == "" {
		c.Directory = "logs"
	}
	if !filepath.IsAbs(c.Directory) {
		c.Directory = filepath.Join(baseDirectory, c.Directory)
	}
	if c.Directory, err = filepath.Abs(c.Directory); err != nil {
		return c, err
	}
	if c.Filename == "" {
		c.Filename = "node.log"
	}
	if filepath.Base(c.Filename) != c.Filename || c.Filename == "." || c.Filename == ".." || strings.ContainsAny(c.Filename, `<>:"/\|?*`) {
		return c, errors.New("logging: filename must be a plain filename; use directory for its location")
	}
	if c.Console == nil {
		enabled := true
		c.Console = &enabled
	}
	return c, nil
}

type Logging struct {
	Logger *slog.Logger
	Config LoggingConfig
	file   *RotatingWriter
	output io.Writer
	failed chan error
	stop   chan struct{}
	done   chan struct{}
	mu     sync.Mutex
	err    error
	once   sync.Once
}

func OpenLogging(config LoggingConfig, baseDirectory string) (*Logging, error) {
	c, err := config.Resolve(baseDirectory)
	if err != nil {
		return nil, err
	}
	w, err := OpenRotatingWriter(filepath.Join(c.Directory, c.Filename), int64(c.MaxSizeMB)<<20, c.MaxBackups, c.RetentionDays)
	if err != nil {
		return nil, err
	}
	l := &Logging{Config: c, file: w, output: w, failed: make(chan error, 1), stop: make(chan struct{}), done: make(chan struct{})}
	if *c.Console {
		l.output = io.MultiWriter(w, os.Stdout)
	}
	l.Logger, err = NewLogger(LoggerConfig{Level: c.Level, Format: c.Format, AddSource: c.AddSource, Output: l})
	if err != nil {
		_ = w.Close()
		return nil, err
	}
	go func() {
		defer close(l.done)
		ticker := time.NewTicker(time.Hour)
		defer ticker.Stop()
		for {
			select {
			case <-l.stop:
				return
			case <-ticker.C:
				if err := w.Prune(); err != nil {
					l.fail(err)
				}
			}
		}
	}()
	l.Logger.Info("logging configured", "event", "logging.configured", "configured_level", c.Level, "format", c.Format, "path", w.path, "max_size_bytes", int64(c.MaxSizeMB)<<20, "max_backups", c.MaxBackups, "retention_days", c.RetentionDays, "console", *c.Console)
	return l, nil
}

// NodeLogger keeps immutable process attribution separate from per-event
// fields, so legacy events cannot emit duplicate node/chain keys.
func NodeLogger(logger *slog.Logger, node, chain, component string) *slog.Logger {
	return logger.With(slog.Group("context", "node", node, "chain_id", chain, "component", component))
}

func (l *Logging) fail(err error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.err != nil {
		return
	}
	l.err = fmt.Errorf("logging output failed: %w", err)
	_, _ = fmt.Fprintln(os.Stderr, l.err)
	l.failed <- l.err
}
func (l *Logging) Write(data []byte) (int, error) {
	n, err := l.output.Write(data)
	if err != nil {
		l.fail(err)
	}
	return n, err
}

// Context cancels the node on persistent output failure. Shutdown still drains
// work; Close returns the failure to the process supervisor.
func (l *Logging) Context(parent context.Context) (context.Context, context.CancelFunc) {
	ctx, cancel := context.WithCancel(parent)
	go func() {
		select {
		case <-ctx.Done():
		case <-l.failed:
			cancel()
		}
	}()
	return ctx, cancel
}
func (l *Logging) Close() error {
	l.once.Do(func() {
		close(l.stop)
		<-l.done
		if err := l.file.Close(); err != nil {
			l.fail(err)
		}
	})
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.err
}
