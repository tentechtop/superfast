package lifecycle

import (
	"context"
	"errors"
	"fmt"
	"sync"
)

type resource struct {
	name  string
	close func(context.Context) error
}
type Scope struct {
	ctx           context.Context
	cancel        context.CancelFunc
	group         *Group
	before, after []resource
	once          sync.Once
	done          chan struct{}
	err           error
}

func New(parent context.Context, group *Group) *Scope {
	ctx, cancel := context.WithCancel(parent)
	if group == nil {
		group = new(Group)
	}
	return &Scope{ctx: ctx, cancel: cancel, group: group, done: make(chan struct{})}
}
func (s *Scope) Context() context.Context { return s.ctx }

// Resources are registered during construction, before Close can be invoked.
func (s *Scope) BeforeWorkers(name string, close func(context.Context) error) {
	s.before = append(s.before, resource{name, close})
}
func (s *Scope) AfterWorkers(name string, close func(context.Context) error) {
	s.after = append(s.after, resource{name, close})
}

// Close stops task admission first, cancels work, closes listeners, then drains
// every admitted task before releasing durable resources. A caller deadline
// never authorizes closing a database under still-running work.
func (s *Scope) Close(ctx context.Context) error {
	s.once.Do(func() {
		drained := s.group.Stop()
		s.cancel()
		go func() {
			for _, r := range s.before {
				if err := r.close(ctx); err != nil {
					s.err = errors.Join(s.err, fmt.Errorf("close %s: %w", r.name, err))
				}
			}
			<-drained
			for _, r := range s.after {
				if err := r.close(context.Background()); err != nil {
					s.err = errors.Join(s.err, fmt.Errorf("close %s: %w", r.name, err))
				}
			}
			close(s.done)
		}()
	})
	select {
	case <-s.done:
		return s.err
	case <-ctx.Done():
		return fmt.Errorf("lifecycle: teardown still pending; durable resources retained: %w", ctx.Err())
	}
}
