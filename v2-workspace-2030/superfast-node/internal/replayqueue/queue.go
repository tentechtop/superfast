// Package replayqueue owns bounded replay admission and acknowledgement. The
// actor consuming Ready remains the only owner of the state being replayed.
package replayqueue

import (
	"context"
	"errors"
	"sync"
)

var ErrClosed = errors.New("replayqueue: closed")

// Queue bounds admitted work, including a task received but not yet executed.
// Ready is deliberately never closed: Close cancels admission and execution
// instead of racing senders against a closed channel.
type Queue[T any] struct {
	mutex  sync.Mutex
	closed bool
	ready  chan *Work[T]
	slots  chan struct{}
	ctx    context.Context
	cancel context.CancelFunc
}

func New[T any](capacity int) *Queue[T] {
	if capacity < 1 {
		panic("replayqueue: capacity must be positive")
	}
	ctx, cancel := context.WithCancel(context.Background())
	queue := &Queue[T]{ready: make(chan *Work[T], capacity), slots: make(chan struct{}, capacity), ctx: ctx, cancel: cancel}
	for index := 0; index < capacity; index++ {
		queue.slots <- struct{}{}
	}
	return queue
}

func (queue *Queue[T]) Ready() <-chan *Work[T] { return queue.ready }

// Submit waits for capacity, then for the actor's durable acknowledgement.
// Caller cancellation stops waiting and is also delivered to Execute. It does
// not promise rollback once an executor has entered an atomic durable commit.
func (queue *Queue[T]) Submit(ctx context.Context, value T) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-queue.ctx.Done():
		return ErrClosed
	case <-queue.slots:
	}
	work := &Work[T]{queue: queue, ctx: ctx, value: value, done: make(chan error, 1)}
	queue.mutex.Lock()
	if queue.closed {
		queue.mutex.Unlock()
		work.releaseSlot()
		return ErrClosed
	}
	if err := ctx.Err(); err != nil {
		queue.mutex.Unlock()
		work.releaseSlot()
		return err
	}
	// Reserving a slot guarantees this send cannot block while holding the gate.
	queue.ready <- work
	queue.mutex.Unlock()
	stopCancellation := context.AfterFunc(ctx, func() { work.abandon(ctx.Err()) })
	defer stopCancellation()
	select {
	case err := <-work.done:
		if canceled := ctx.Err(); canceled != nil {
			work.abandon(canceled)
			return canceled
		}
		return err
	case <-ctx.Done():
		work.abandon(ctx.Err())
		return ctx.Err()
	case <-queue.ctx.Done():
		work.abandon(ErrClosed)
		return ErrClosed
	}
}

// Close seals admission, wakes capacity/acknowledgement waiters and cancels
// execution. The owner must still join its actor before closing its storage.
func (queue *Queue[T]) Close() error {
	queue.mutex.Lock()
	defer queue.mutex.Unlock()
	if queue.closed {
		return nil
	}
	queue.closed = true
	queue.cancel()
	for {
		select {
		case work := <-queue.ready:
			work.releaseSlot()
			work.abandon(ErrClosed)
		default:
			return nil
		}
	}
}

type Work[T any] struct {
	queue       *Queue[T]
	ctx         context.Context
	mutex       sync.Mutex
	started     bool
	abandoned   error
	value       T
	done        chan error
	executeOnce sync.Once
	ackOnce     sync.Once
	slotOnce    sync.Once
}

func (work *Work[T]) releaseSlot() {
	work.slotOnce.Do(func() { work.queue.slots <- struct{}{} })
}

func (work *Work[T]) acknowledge(err error) {
	work.ackOnce.Do(func() { work.done <- err })
}

func (work *Work[T]) abandon(err error) {
	work.mutex.Lock()
	if !work.started {
		work.abandoned = err
		var empty T
		work.value = empty
	}
	work.mutex.Unlock()
	work.acknowledge(err)
}

// Execute is called by the state-owning actor, at most once for each task.
// Cancellation already observed at this admission gate prevents fn from being
// called. Later cancellation reaches fn through its context; fn must check that
// context before mutations that are still safe to abandon.
func (work *Work[T]) Execute(runtimeCtx context.Context, fn func(context.Context, T) error) {
	work.executeOnce.Do(func() {
		work.releaseSlot()
		work.queue.mutex.Lock()
		work.mutex.Lock()
		err := work.abandoned
		if err == nil {
			err = work.ctx.Err()
		}
		if work.queue.closed {
			err = ErrClosed
		} else if err == nil {
			err = runtimeCtx.Err()
		}
		value := work.value
		var empty T
		work.value = empty
		work.started = err == nil
		work.mutex.Unlock()
		work.queue.mutex.Unlock()
		if err != nil {
			work.acknowledge(err)
			return
		}
		ctx, cancel := context.WithCancel(runtimeCtx)
		stopCaller := context.AfterFunc(work.ctx, cancel)
		stopQueue := context.AfterFunc(work.queue.ctx, cancel)
		defer func() {
			stopCaller()
			stopQueue()
			cancel()
		}()
		if work.ctx.Err() != nil || work.queue.ctx.Err() != nil {
			cancel()
		}
		if err := ctx.Err(); err != nil {
			work.acknowledge(err)
			return
		}
		work.acknowledge(fn(ctx, value))
	})
}
