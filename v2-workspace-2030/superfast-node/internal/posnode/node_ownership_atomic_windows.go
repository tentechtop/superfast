//go:build windows

package posnode

import (
	"fmt"
	"os"
	"unsafe"

	"golang.org/x/sys/windows"
)

// CreateTemp's Unix permission bits do not set a Windows DACL. Copy the old
// file's DACL before placing any configuration secrets in the temporary file.
func protectOwnershipTemp(temp, destination string, _ os.FileMode) error {
	descriptor, err := windows.GetNamedSecurityInfo(destination, windows.SE_FILE_OBJECT, windows.DACL_SECURITY_INFORMATION)
	if err != nil {
		return fmt.Errorf("posnode: read existing configuration ACL: %w", err)
	}
	dacl, _, err := descriptor.DACL()
	if err != nil {
		return err
	}
	return windows.SetNamedSecurityInfo(temp, windows.SE_FILE_OBJECT, windows.DACL_SECURITY_INFORMATION|windows.PROTECTED_DACL_SECURITY_INFORMATION, nil, nil, dacl, nil)
}

// ReplaceFileW retains the existing configuration's DACL. Do not fall back to
// Rename/MoveFileEx, which would substitute the temporary file's inherited ACL.
func replaceOwnershipConfig(temp, destination string, _ os.FileMode) error {
	target, err := windows.UTF16PtrFromString(destination)
	if err != nil {
		return err
	}
	replacement, err := windows.UTF16PtrFromString(temp)
	if err != nil {
		return err
	}
	// A unique backup also preserves the original on documented partial-failure
	// paths. Never discard this backup on a failed replacement.
	backupPath := temp + ".original"
	backup, err := windows.UTF16PtrFromString(backupPath)
	if err != nil {
		return err
	}
	result, _, callErr := windows.NewLazySystemDLL("kernel32.dll").NewProc("ReplaceFileW").Call(uintptr(unsafe.Pointer(target)), uintptr(unsafe.Pointer(replacement)), uintptr(unsafe.Pointer(backup)), 0, 0, 0)
	if result == 0 {
		if _, err := os.Stat(destination); os.IsNotExist(err) {
			if restoreErr := os.Rename(backupPath, destination); restoreErr != nil {
				return fmt.Errorf("posnode: config replacement failed; original retained at %s: %w", backupPath, callErr)
			}
		}
		return fmt.Errorf("posnode: atomically replace ownership config with its existing ACL: %w", callErr)
	}
	return os.Remove(backupPath)
}
