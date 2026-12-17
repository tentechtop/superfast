package p2p

import (
	"testing"
	"unsafe"
)

// These offsets come from the Win32 PROCESS_MEMORY_COUNTERS_EX ABI, where
// DWORD is 32 bits and SIZE_T has the process pointer width.
func TestProcessMemoryCountersWindowsABI(t *testing.T) {
	var counters processMemoryCounters
	var expectedSize, expectedWorkingSet, expectedPrivateUsage uintptr
	switch unsafe.Sizeof(uintptr(0)) {
	case 4:
		expectedSize, expectedWorkingSet, expectedPrivateUsage = 44, 12, 40
	case 8:
		expectedSize, expectedWorkingSet, expectedPrivateUsage = 80, 16, 72
	default:
		t.Fatal("unsupported Windows pointer width")
	}
	if unsafe.Sizeof(counters) != expectedSize || unsafe.Offsetof(counters.WorkingSet) != expectedWorkingSet || unsafe.Offsetof(counters.PrivateUsage) != expectedPrivateUsage {
		t.Fatalf("incorrect Win32 memory-counter layout: size=%d working_set_offset=%d private_usage_offset=%d", unsafe.Sizeof(counters), unsafe.Offsetof(counters.WorkingSet), unsafe.Offsetof(counters.PrivateUsage))
	}
}
