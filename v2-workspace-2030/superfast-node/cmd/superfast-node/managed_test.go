package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"testing"
	"time"
)

func TestSupervisorPipeClosesContextOnParentExit(t *testing.T) {
	reader, writer := io.Pipe()
	defer reader.Close()
	ctx, cancel := parentPipeContext(context.Background(), reader)
	defer cancel()
	select {
	case <-ctx.Done():
		t.Fatal("closed before parent exit")
	default:
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	select {
	case <-ctx.Done():
	case <-time.After(time.Second):
		t.Fatal("parent EOF did not cancel node")
	}
}

func TestManagedStopPreservesJoinedStorageErrors(t *testing.T) {
	for _, err := range []error{context.Canceled, fmt.Errorf("startup: %w", context.Canceled), errors.Join(context.Canceled, nil), errors.Join(fmt.Errorf("scope: %w", context.Canceled), context.Canceled)} {
		if !onlyManagedCancellation(err) {
			t.Fatalf("normal supervisor cancellation was a failure: %v", err)
		}
	}
	for _, err := range []error{nil, os.ErrPermission, context.DeadlineExceeded, errors.Join(context.Canceled, os.ErrPermission)} {
		if onlyManagedCancellation(err) {
			t.Fatalf("discarded a real shutdown error: %v", err)
		}
	}
}
