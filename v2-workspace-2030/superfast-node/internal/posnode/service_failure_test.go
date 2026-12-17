package posnode

import (
	"errors"
	"testing"
)

func TestApplicationFailureAdapterReachesSupervisor(t *testing.T) {
	node := &posNode{terminalErrors: make(chan error, 1)}
	binding := &hotStuff2Bindings{node: node}
	failure := errors.New("durable write failed")
	binding.Failed(failure)
	select {
	case err := <-node.terminalErrors:
		if !errors.Is(err, failure) {
			t.Fatal(err)
		}
	default:
		t.Fatal("supervisor was not notified")
	}
}
