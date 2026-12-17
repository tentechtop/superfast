//go:build !linux

package boot

type replayWrites struct{}

func loadReplayWrites(directoryGuard, storeIO, record, bool, bool, stageObserver) (*replayWrites, error) {
	return nil, ErrUnsupported
}
func loadReplayWritesTracked(directoryGuard, storeIO, record, bool, bool, stageObserver, *replayWork) (*replayWrites, error) {
	return nil, ErrUnsupported
}
func (*replayWrites) verifyPoint(storeIO) error { return ErrUnsupported }
func (*replayWrites) checkAnchor() error        { return ErrUnsupported }
func (*replayWrites) Close() error              { return ErrUnsupported }
func (c *core) persistReplay(ReplayPoint, bool, ReplayPoint) error {
	c.unknown = true
	return ErrUnsupported
}
