// Package outbound owns bounded, retryable wire messages. It does not interpret
// protocols or start goroutines; the caller supplies a context-aware transport.
package outbound

import (
	"container/list"
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
)

var ErrCapacity = errors.New("outbound: queue capacity exceeded")

type Limits struct {
	Messages       int
	Bytes          int
	RetryInterval  time.Duration
	AttemptTimeout time.Duration
}

// Message is copied when admitted and before delivery. Key identifies a
// replaceable message slot. Repeat is for protocols whose transport success is
// not a delivery acknowledgement: the owner must explicitly prune those slots.
type Message struct {
	Key     string
	Targets []string
	Payload []byte
	Repeat  bool
}

type Sender func(context.Context, Message) error

type entry struct {
	message Message
	bytes   int
	next    time.Time
	active  bool
	element *list.Element
}

type Queue struct {
	mu       sync.Mutex
	limits   Limits
	entries  map[string]*entry
	order    list.List
	resident int
	bytes    int
}

func New(limits Limits) (*Queue, error) {
	if limits.Messages <= 0 || limits.Bytes <= 0 || limits.RetryInterval <= 0 || limits.AttemptTimeout < 0 {
		return nil, fmt.Errorf("outbound: invalid limits")
	}
	return &Queue{limits: limits, entries: make(map[string]*entry)}, nil
}

// Put replaces a slot atomically. Capacity errors leave the previous slot
// intact. Both key/target bytes and payload bytes count towards the byte limit;
// the message limit bounds the remaining per-entry bookkeeping.
func (queue *Queue) Put(message Message, now time.Time) error {
	if message.Key == "" || len(message.Payload) == 0 {
		return fmt.Errorf("outbound: empty message key or payload")
	}
	queue.mu.Lock()
	defer queue.mu.Unlock()
	remaining := queue.limits.Bytes
	for _, length := range []int{len(message.Key), len(message.Payload)} {
		if length > remaining {
			return ErrCapacity
		}
		remaining -= length
	}
	// Include target string headers as well as their data, so a large slice of
	// empty targets cannot escape the byte bound.
	for _, target := range message.Targets {
		if remaining < 16 || len(target) > remaining-16 {
			return ErrCapacity
		}
		remaining -= len(target) + 16
	}
	size := queue.limits.Bytes - remaining
	previous := queue.entries[message.Key]
	used, count := queue.bytes, queue.resident
	if previous != nil && !previous.active {
		used -= previous.bytes
		count--
	}
	if count >= queue.limits.Messages {
		return ErrCapacity
	}
	if size > queue.limits.Bytes-used {
		return ErrCapacity
	}
	if previous != nil {
		queue.remove(previous)
	}
	item := &entry{message: own(message), bytes: size, next: now}
	item.element = queue.order.PushBack(item)
	queue.entries[item.message.Key] = item
	queue.resident++
	queue.bytes += size
	return nil
}

func own(message Message) Message {
	message = clone(message)
	message.Key = strings.Clone(message.Key)
	for index, target := range message.Targets {
		message.Targets[index] = strings.Clone(target)
	}
	return message
}

func clone(message Message) Message {
	message.Payload = append([]byte(nil), message.Payload...)
	message.Targets = append([]string(nil), message.Targets...)
	return message
}

// Attempt sends a newly admitted slot if due. A successful one-shot message is
// removed; failures and Repeat messages are rescheduled independently.
func (queue *Queue) Attempt(ctx context.Context, key string, now time.Time, send Sender) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	queue.mu.Lock()
	item := queue.entries[key]
	if item == nil || item.active || item.next.After(now) {
		queue.mu.Unlock()
		return nil
	}
	message := queue.claim(item)
	queue.mu.Unlock()
	return queue.deliver(ctx, now, item, message, send)
}

// Retry visits due slots in FIFO rotation. A failed slot moves behind other
// slots, and no slot is attempted twice in one call. The budget bounds work even
// while producers add messages. Cancellation stops admission of more attempts.
func (queue *Queue) Retry(ctx context.Context, now time.Time, budget int, send Sender) error {
	if budget <= 0 {
		return fmt.Errorf("outbound: retry budget must be positive")
	}
	queue.mu.Lock()
	remaining := len(queue.entries)
	queue.mu.Unlock()
	var failures []error
	for attempted := 0; attempted < budget && remaining > 0; {
		if err := ctx.Err(); err != nil {
			failures = append(failures, err)
			break
		}
		queue.mu.Lock()
		front := queue.order.Front()
		if front == nil {
			queue.mu.Unlock()
			break
		}
		item := front.Value.(*entry)
		queue.order.MoveToBack(front)
		remaining--
		if item.active || item.next.After(now) {
			queue.mu.Unlock()
			continue
		}
		message := queue.claim(item)
		queue.mu.Unlock()
		attempted++
		if err := queue.deliver(ctx, now, item, message, send); err != nil {
			failures = append(failures, err)
		}
	}
	return errors.Join(failures...)
}

func (queue *Queue) claim(item *entry) Message {
	item.active = true
	queue.order.MoveToBack(item.element)
	return clone(item.message)
}

func (queue *Queue) deliver(ctx context.Context, now time.Time, item *entry, message Message, send Sender) error {
	attemptCtx := ctx
	if queue.limits.AttemptTimeout > 0 {
		var cancel context.CancelFunc
		attemptCtx, cancel = context.WithTimeout(ctx, queue.limits.AttemptTimeout)
		defer cancel()
	}
	err := send(attemptCtx, message)
	if err == nil {
		err = attemptCtx.Err()
	}
	queue.mu.Lock()
	defer queue.mu.Unlock()
	// Completion of an older attempt must never acknowledge a replacement.
	if queue.entries[message.Key] == item {
		item.active = false
		if err == nil && !message.Repeat {
			queue.remove(item)
		} else {
			item.next = now.Add(queue.limits.RetryInterval)
		}
	} else {
		// A removed/replaced active entry remains charged until its sender
		// returns. Producers cannot evade the limits by replacing busy slots.
		queue.resident--
		queue.bytes -= item.bytes
	}
	return err
}

// RemoveIf supplies detached copies and does not hold the queue lock while the
// protocol decides staleness. A concurrently replaced slot is left untouched.
func (queue *Queue) RemoveIf(remove func(Message) bool) {
	queue.mu.Lock()
	snapshot := make([]*entry, 0, len(queue.entries))
	for element := queue.order.Front(); element != nil; element = element.Next() {
		snapshot = append(snapshot, element.Value.(*entry))
	}
	queue.mu.Unlock()
	for _, item := range snapshot {
		if !remove(clone(item.message)) {
			continue
		}
		queue.mu.Lock()
		if queue.entries[item.message.Key] == item {
			queue.remove(item)
		}
		queue.mu.Unlock()
	}
}

func (queue *Queue) remove(item *entry) {
	delete(queue.entries, item.message.Key)
	queue.order.Remove(item.element)
	if !item.active {
		queue.resident--
		queue.bytes -= item.bytes
	}
}

// Size includes retired in-flight entries until their send returns. The wire
// bodies owned by the queue therefore stay within Limits.Bytes, even during
// replacement. Detached copies held by senders add at most that bound again.
func (queue *Queue) Size() (messages, bytes int) {
	queue.mu.Lock()
	defer queue.mu.Unlock()
	return queue.resident, queue.bytes
}
