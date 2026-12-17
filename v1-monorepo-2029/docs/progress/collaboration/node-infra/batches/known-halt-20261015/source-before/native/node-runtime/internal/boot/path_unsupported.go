//go:build !linux

package boot

type directoryGuard struct{ kv string }

func prepareDirectories(string) (directoryGuard, bool, error) {
	return directoryGuard{}, false, ErrUnsupported
}

func (directoryGuard) check() error { return ErrUnsupported }
