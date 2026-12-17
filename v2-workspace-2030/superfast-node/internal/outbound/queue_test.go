package outbound_test

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"superfast-node/internal/outbound"
)

func newQueue(t testing.TB, limits ...outbound.Limits) *outbound.Queue {
	t.Helper()
	config := outbound.Limits{Messages: 16, Bytes: 8192, RetryInterval: 250 * time.Millisecond}
	if len(limits) > 0 {
		config = limits[0]
	}
	queue, err := outbound.New(config)
	if err != nil {
		t.Fatal(err)
	}
	return queue
}

func put(t testing.TB, queue *outbound.Queue, message outbound.Message, now time.Time) {
	t.Helper()
	if err := queue.Put(message, now); err != nil {
		t.Fatal(err)
	}
}

func TestDeliverySuccessRemovesAndFailureRemainsUntilRetry(t *testing.T) {
	now := time.Unix(100, 0)
	for _, repeat := range []bool{false, true} {
		t.Run(fmt.Sprint("repeat=", repeat), func(t *testing.T) {
			queue := newQueue(t)
			put(t, queue, outbound.Message{Key: "vote", Payload: []byte{1}, Repeat: repeat}, now)
			failure := errors.New("connection refused")
			attempts := 0
			send := func(context.Context, outbound.Message) error {
				attempts++
				if attempts == 1 {
					return failure
				}
				return nil
			}
			if err := queue.Attempt(context.Background(), "vote", now, send); !errors.Is(err, failure) {
				t.Fatal(err)
			}
			if count, _ := queue.Size(); count != 1 {
				t.Fatal("failed message was removed")
			}
			if err := queue.Retry(context.Background(), now.Add(249*time.Millisecond), 8, send); err != nil || attempts != 1 {
				t.Fatalf("retried before due: %d, %v", attempts, err)
			}
			if err := queue.Retry(context.Background(), now.Add(250*time.Millisecond), 8, send); err != nil || attempts != 2 {
				t.Fatalf("missing due retry: %d, %v", attempts, err)
			}
			want := 0
			if repeat {
				want = 1
			}
			if count, _ := queue.Size(); count != want {
				t.Fatalf("successful delivery left %d messages, want %d", count, want)
			}
		})
	}
}

func TestQueueOwnsInputsAndDetachesSenderAndPredicateCopies(t *testing.T) {
	queue := newQueue(t)
	now := time.Now()
	original := outbound.Message{Key: "vote", Targets: []string{"validator"}, Payload: []byte{1, 2, 3}, Repeat: true}
	put(t, queue, original, now)
	original.Payload[0], original.Targets[0] = 99, "changed"
	check := func(message outbound.Message) {
		if !reflect.DeepEqual(message.Payload, []byte{1, 2, 3}) || !reflect.DeepEqual(message.Targets, []string{"validator"}) {
			t.Fatalf("message was aliased: %+v", message)
		}
		message.Payload[0], message.Targets[0] = 88, "sender changed"
	}
	queue.RemoveIf(func(message outbound.Message) bool { check(message); return false })
	send := func(_ context.Context, message outbound.Message) error { check(message); return nil }
	if err := queue.Attempt(context.Background(), "vote", now, send); err != nil {
		t.Fatal(err)
	}
	if err := queue.Retry(context.Background(), now.Add(time.Second), 1, send); err != nil {
		t.Fatal(err)
	}
}

func TestCapacityRejectionIsAtomicAndCountsEmptyTargetHeaders(t *testing.T) {
	now := time.Now()
	queue := newQueue(t, outbound.Limits{Messages: 1, Bytes: 32, RetryInterval: time.Second})
	put(t, queue, outbound.Message{Key: "a", Payload: []byte{1}}, now)
	for _, message := range []outbound.Message{
		{Key: "b", Payload: []byte{1}},
		{Key: "a", Payload: []byte(strings.Repeat("x", 32))},
		{Key: "a", Payload: []byte{1}, Targets: []string{"", ""}},
	} {
		if err := queue.Put(message, now); !errors.Is(err, outbound.ErrCapacity) {
			t.Fatalf("expected capacity error, got %v", err)
		}
	}
	if count, bytes := queue.Size(); count != 1 || bytes != 2 {
		t.Fatalf("rejection mutated size: %d messages, %d bytes", count, bytes)
	}
	if err := queue.Attempt(context.Background(), "a", now, func(_ context.Context, message outbound.Message) error {
		if len(message.Payload) != 1 || message.Payload[0] != 1 {
			t.Fatal("rejection replaced the previous message")
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	put(t, queue, outbound.Message{Key: "a", Payload: []byte(strings.Repeat("x", 31))}, now)
	if count, bytes := queue.Size(); count != 1 || bytes != 32 {
		t.Fatalf("exact capacity rejected: %d messages, %d bytes", count, bytes)
	}
}

func TestRetryUsesIndependentClocksAndFairBudget(t *testing.T) {
	queue := newQueue(t)
	now := time.Now()
	var order []string
	send := func(_ context.Context, message outbound.Message) error {
		order = append(order, message.Key)
		return errors.New("not connected")
	}
	for _, key := range []string{"a", "b", "c"} {
		put(t, queue, outbound.Message{Key: key, Payload: []byte{1}}, now)
	}
	for index := 0; index < 3; index++ {
		if err := queue.Retry(context.Background(), now, 1, send); err == nil {
			t.Fatal("expected failed attempt")
		}
	}
	if !reflect.DeepEqual(order, []string{"a", "b", "c"}) {
		t.Fatalf("failed head starved other messages: %v", order)
	}
	put(t, queue, outbound.Message{Key: "new proposal", Payload: []byte{2}, Repeat: true}, now.Add(200*time.Millisecond))
	if err := queue.Attempt(context.Background(), "new proposal", now.Add(200*time.Millisecond), send); err == nil {
		t.Fatal("expected failed attempt")
	}
	order = nil
	_ = queue.Retry(context.Background(), now.Add(250*time.Millisecond), 8, send)
	if !reflect.DeepEqual(order, []string{"a", "b", "c"}) {
		t.Fatalf("new proposal delayed older retries or retried twice: %v", order)
	}
}

func TestCancellationAndAttemptTimeoutBoundWork(t *testing.T) {
	now := time.Now()
	t.Run("caller cancellation", func(t *testing.T) {
		queue := newQueue(t)
		for _, key := range []string{"a", "b"} {
			put(t, queue, outbound.Message{Key: key, Payload: []byte{1}}, now)
		}
		ctx, cancel := context.WithCancel(context.Background())
		calls := 0
		err := queue.Retry(ctx, now, 2, func(ctx context.Context, _ outbound.Message) error {
			calls++
			cancel()
			return nil
		})
		if !errors.Is(err, context.Canceled) || calls != 1 {
			t.Fatalf("retry continued after cancellation: %d, %v", calls, err)
		}
		if count, _ := queue.Size(); count != 2 {
			t.Fatal("canceled message was acknowledged")
		}
		if err := queue.Attempt(ctx, "b", now, func(context.Context, outbound.Message) error { t.Fatal("canceled send started"); return nil }); !errors.Is(err, context.Canceled) {
			t.Fatal(err)
		}
	})
	t.Run("slow sender", func(t *testing.T) {
		queue := newQueue(t, outbound.Limits{Messages: 2, Bytes: 100, RetryInterval: time.Second, AttemptTimeout: 10 * time.Millisecond})
		for _, key := range []string{"slow", "healthy"} {
			put(t, queue, outbound.Message{Key: key, Payload: []byte{1}}, now)
		}
		var order []string
		err := queue.Retry(context.Background(), now, 2, func(ctx context.Context, message outbound.Message) error {
			order = append(order, message.Key)
			if message.Key == "slow" {
				<-ctx.Done()
				return ctx.Err()
			}
			return nil
		})
		if !errors.Is(err, context.DeadlineExceeded) || !reflect.DeepEqual(order, []string{"slow", "healthy"}) {
			t.Fatalf("slow sender prevented other work: %v, %v", order, err)
		}
		if count, _ := queue.Size(); count != 1 {
			t.Fatal("slow send was lost or healthy send was retained")
		}
	})
}

func TestConcurrentReplacementCannotBeAcknowledgedByOldAttempt(t *testing.T) {
	queue := newQueue(t)
	now := time.Now()
	put(t, queue, outbound.Message{Key: "vote", Payload: []byte{1}}, now)
	started, finish, done := make(chan struct{}), make(chan struct{}), make(chan error, 1)
	go func() {
		done <- queue.Attempt(context.Background(), "vote", now, func(context.Context, outbound.Message) error {
			close(started)
			<-finish
			return nil
		})
	}()
	<-started
	put(t, queue, outbound.Message{Key: "vote", Payload: []byte{2}}, now)
	if count, _ := queue.Size(); count != 2 {
		t.Fatal("retired in-flight message escaped accounting")
	}
	close(finish)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if count, bytes := queue.Size(); count != 1 || bytes != 5 {
		t.Fatalf("old completion removed or leaked replacement: %d messages, %d bytes", count, bytes)
	}
	if err := queue.Attempt(context.Background(), "vote", now, func(_ context.Context, message outbound.Message) error {
		if message.Payload[0] != 2 {
			t.Fatal("new payload lost")
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
}

func TestRemovedActiveMessageStillConsumesCapacity(t *testing.T) {
	queue := newQueue(t, outbound.Limits{Messages: 1, Bytes: 32, RetryInterval: time.Second})
	now := time.Now()
	put(t, queue, outbound.Message{Key: "a", Payload: []byte{1}}, now)
	started, finish, done := make(chan struct{}), make(chan struct{}), make(chan error, 1)
	go func() {
		done <- queue.Attempt(context.Background(), "a", now, func(context.Context, outbound.Message) error {
			close(started)
			<-finish
			return nil
		})
	}()
	<-started
	queue.RemoveIf(func(outbound.Message) bool { return true })
	if err := queue.Put(outbound.Message{Key: "b", Payload: []byte{2}}, now); !errors.Is(err, outbound.ErrCapacity) {
		t.Fatal("busy entry was evicted from capacity accounting")
	}
	close(finish)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	put(t, queue, outbound.Message{Key: "b", Payload: []byte{2}}, now)
}

func TestPruningCannotDeleteAReplacementAndConcurrentRetrySkipsBusySlot(t *testing.T) {
	queue := newQueue(t)
	now := time.Now()
	put(t, queue, outbound.Message{Key: "a", Payload: []byte{1}}, now)
	queue.RemoveIf(func(outbound.Message) bool {
		put(t, queue, outbound.Message{Key: "a", Payload: []byte{2}}, now)
		return true
	})
	var wait sync.WaitGroup
	wait.Add(1)
	started, finish := make(chan struct{}), make(chan struct{})
	go func() {
		defer wait.Done()
		if err := queue.Retry(context.Background(), now, 1, func(_ context.Context, message outbound.Message) error {
			if message.Payload[0] != 2 {
				t.Error("replacement lost")
			}
			close(started)
			<-finish
			return nil
		}); err != nil {
			t.Error(err)
		}
	}()
	<-started
	if err := queue.Retry(context.Background(), now, 1, func(context.Context, outbound.Message) error { t.Error("busy message sent twice"); return nil }); err != nil {
		t.Fatal(err)
	}
	close(finish)
	wait.Wait()
	if count, bytes := queue.Size(); count != 0 || bytes != 0 {
		t.Fatalf("completed entries leaked: %d, %d", count, bytes)
	}
}

func TestInvalidConfigurationAndMessages(t *testing.T) {
	for _, limits := range []outbound.Limits{
		{},
		{Messages: 1, Bytes: 1},
		{Messages: 1, Bytes: 1, RetryInterval: time.Second, AttemptTimeout: -1},
	} {
		if _, err := outbound.New(limits); err == nil {
			t.Fatal("accepted invalid limits")
		}
	}
	queue := newQueue(t)
	for _, message := range []outbound.Message{{}, {Key: "a"}, {Payload: []byte{1}}} {
		if err := queue.Put(message, time.Now()); err == nil {
			t.Fatal("accepted incomplete message")
		}
	}
	if err := queue.Retry(context.Background(), time.Now(), 0, nil); err == nil {
		t.Fatal("accepted zero retry budget")
	}
}
