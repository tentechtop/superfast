//go:build !linux

package boot

type directoryGuard struct {
	initialization
	kv string
}

func prepareDirectories(string, Network, stageObserver) (directoryGuard, bool, error) {
	return directoryGuard{}, false, ErrUnsupported
}

func (directoryGuard) check() error                  { return ErrUnsupported }
func (*directoryGuard) complete(stageObserver) error { return ErrUnsupported }
func (directoryGuard) release() error                { return nil }
