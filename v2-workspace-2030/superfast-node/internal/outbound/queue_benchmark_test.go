package outbound_test

import (
	"context"
	"testing"
	"time"

	"superfast-node/internal/outbound"
)

var deliveredBytes int

func BenchmarkQueueRetry(b *testing.B) {
	for _, size := range []struct {
		name  string
		bytes int
	}{
		{"control_512B", 512},
		{"proposal_512KiB", 512 * 1024},
	} {
		b.Run(size.name, func(b *testing.B) {
			queue := newQueue(b, outbound.Limits{Messages: 16, Bytes: 8 * 1024 * 1024, RetryInterval: time.Nanosecond})
			now := time.Unix(100, 0)
			put(b, queue, outbound.Message{Key: "vote", Targets: []string{"validator"}, Payload: make([]byte, size.bytes), Repeat: true}, now)
			send := func(_ context.Context, message outbound.Message) error {
				deliveredBytes = len(message.Payload)
				return nil
			}
			b.ReportAllocs()
			b.SetBytes(int64(size.bytes))
			b.ResetTimer()
			for index := 0; index < b.N; index++ {
				now = now.Add(time.Nanosecond)
				if err := queue.Retry(context.Background(), now, 4, send); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}

func BenchmarkQueuePutAndDeliver(b *testing.B) {
	queue := newQueue(b)
	message := outbound.Message{Key: "vote", Targets: []string{"validator"}, Payload: make([]byte, 512)}
	now := time.Unix(100, 0)
	send := func(_ context.Context, message outbound.Message) error {
		deliveredBytes = len(message.Payload)
		return nil
	}
	b.ReportAllocs()
	b.SetBytes(int64(len(message.Payload)))
	b.ResetTimer()
	for index := 0; index < b.N; index++ {
		if err := queue.Put(message, now); err != nil {
			b.Fatal(err)
		}
		if err := queue.Attempt(context.Background(), message.Key, now, send); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkQueueIdleRetry(b *testing.B) {
	queue := newQueue(b)
	now := time.Unix(100, 0)
	put(b, queue, outbound.Message{Key: "vote", Payload: []byte{1}, Repeat: true}, now.Add(time.Hour))
	b.ReportAllocs()
	b.ResetTimer()
	for index := 0; index < b.N; index++ {
		if err := queue.Retry(context.Background(), now, 4, nil); err != nil {
			b.Fatal(err)
		}
	}
}
