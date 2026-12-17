package cmd

import (
	"context"
	cmtquery "github.com/cometbft/cometbft/libs/pubsub/query"
	coretypes "github.com/cometbft/cometbft/rpc/core/types"
	cmttypes "github.com/cometbft/cometbft/types"
)

// Comet's local RPC client leaves subscriber channels open on unsubscribe.
// Cosmos EVM's RPCStream.Close waits for them to close. This adapter preserves
// event data and closes each channel when its subscription is cancelled.
type closingEvents struct{ bus *cmttypes.EventBus }

func (c closingEvents) Subscribe(ctx context.Context, subscriber, query string, capacity ...int) (<-chan coretypes.ResultEvent, error) {
	q, err := cmtquery.New(query)
	if err != nil {
		return nil, err
	}
	size := 1
	if len(capacity) > 0 {
		size = capacity[0]
	}
	sub, err := c.bus.Subscribe(ctx, subscriber, q, size)
	if err != nil {
		return nil, err
	}
	out := make(chan coretypes.ResultEvent, size)
	go func() {
		defer close(out)
		for {
			select {
			case <-sub.Canceled():
				return
			case <-ctx.Done():
				return
			case msg := <-sub.Out():
				select {
				case out <- coretypes.ResultEvent{Query: query, Data: msg.Data(), Events: msg.Events()}:
				case <-sub.Canceled():
					return
				case <-ctx.Done():
					return
				}
			}
		}
	}()
	return out, nil
}
func (c closingEvents) Unsubscribe(ctx context.Context, subscriber, query string) error {
	q, err := cmtquery.New(query)
	if err != nil {
		return err
	}
	return c.bus.Unsubscribe(ctx, subscriber, q)
}
func (c closingEvents) UnsubscribeAll(ctx context.Context, subscriber string) error {
	return c.bus.UnsubscribeAll(ctx, subscriber)
}
