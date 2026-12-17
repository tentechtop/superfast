package main

import (
	"context"
	"io"
)

// Only the spawning supervisor holds the write end. Explicit stop or parent
// process death closes it, requesting the regular durable shutdown on Windows.
func parentPipeContext(parent context.Context, input io.Reader) (context.Context, context.CancelFunc) {
	ctx, cancel := context.WithCancel(parent)
	go func() { _, _ = io.Copy(io.Discard, input); cancel() }()
	return ctx, cancel
}

// Shutdown joins errors from the scope and logger. Only a tree made entirely
// of expected cancellation can be ignored; disk/listener errors must survive.
func onlyManagedCancellation(err error) bool {
	if err == context.Canceled {
		return true
	}
	if joined, ok := err.(interface{ Unwrap() []error }); ok {
		children := joined.Unwrap()
		if len(children) == 0 {
			return false
		}
		for _, child := range children {
			if !onlyManagedCancellation(child) {
				return false
			}
		}
		return true
	}
	if wrapped, ok := err.(interface{ Unwrap() error }); ok {
		return onlyManagedCancellation(wrapped.Unwrap())
	}
	return false
}
