//go:build !linux || android

package durablelog

func openPlatform(_, _ string) (fileOps, bool, func() error, func() error, func() error, error) {
	return nil, false, nil, nil, nil, ErrUnsupported
}
