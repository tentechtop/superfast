//go:build !windows

package posnode

import (
	"os"
	"path/filepath"
)

func protectOwnershipTemp(temp, _ string, mode os.FileMode) error {
	return os.Chmod(temp, mode.Perm()&0600)
}

func replaceOwnershipConfig(temp, destination string, mode os.FileMode) error {
	if err := os.Chmod(temp, mode.Perm()&0600); err != nil {
		return err
	}
	if err := os.Rename(temp, destination); err != nil {
		return err
	}
	dir, err := os.Open(filepath.Dir(destination))
	if err != nil {
		return err
	}
	defer dir.Close()
	return dir.Sync()
}
