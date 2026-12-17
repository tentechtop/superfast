//go:build !linux

package boot

import "errors"

type directoryGuard struct {
	initialization
	kv string
}

func prepareDirectories(string, Network, stageObserver) (directoryGuard, bool, error) {
	return directoryGuard{}, false, ErrUnsupported
}
func prepareDirectoriesObserved(string, Network, stageObserver, *initializationHooks) (directoryGuard, bool, error) {
	return directoryGuard{}, false, ErrUnsupported
}
func saveInitializationFault(directoryGuard, record, error, *faultLatchIO, stageObserver) error {
	return errors.Join(ErrUnknown, ErrUnsupported)
}

func (directoryGuard) check() error                  { return ErrUnsupported }
func (*directoryGuard) complete(stageObserver) error { return ErrUnsupported }
func (*directoryGuard) completeObserved(stageObserver, *initializationHooks) error {
	return ErrUnsupported
}
func (directoryGuard) release() error { return nil }
