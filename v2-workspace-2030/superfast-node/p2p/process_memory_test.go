package p2p

import (
	"os"
	"runtime"
	"testing"
)

func TestProcessMemoryReportsResidentBytesOnSupportedOS(t *testing.T) {
	if runtime.GOOS != "windows" && runtime.GOOS != "linux" {
		t.Skip("resident metric unavailable on this platform")
	}
	if runtime.GOOS == "linux" {
		if _, err := os.Stat("/proc/self/status"); err != nil {
			t.Skip("procfs is unavailable")
		}
	}
	if resident := processRSSBytes(); resident < 1<<20 {
		t.Fatalf("resident process memory unavailable or implausible: %d", resident)
	}
}
