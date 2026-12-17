// Package lifecycle owns task admission and resource teardown without global
// process signals. The zero value of Group is ready to use.
package lifecycle

import (
	"context"
	"sync"
)

type Group struct {
	mu       sync.Mutex
	active   int
	stopping bool
	done     chan struct{}
}

// Enter returns a release function for a synchronous task, or rejects admission
// after Stop. No WaitGroup Add/Wait race and no goroutine per timed wait exist.
func (g *Group) Enter() (func(), bool) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.stopping {
		return nil, false
	}
	g.active++
	var once sync.Once
	return func() {
		once.Do(func() {
			g.mu.Lock()
			defer g.mu.Unlock()
			g.active--
			if g.stopping && g.active == 0 {
				close(g.done)
			}
		})
	}, true
}
func (g *Group) Start(fn func()) bool {
	release, ok := g.Enter()
	if !ok {
		return false
	}
	go func() { defer release(); fn() }()
	return true
}
func (g *Group) Stop() <-chan struct{} {
	g.mu.Lock()
	defer g.mu.Unlock()
	if !g.stopping {
		g.stopping = true
		g.done = make(chan struct{})
		if g.active == 0 {
			close(g.done)
		}
	}
	return g.done
}
func (g *Group) Wait(ctx context.Context) error {
	select {
	case <-g.Stop():
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}
