package p2p

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

var getProcessMemoryInfo = windows.NewLazySystemDLL("psapi.dll").NewProc("GetProcessMemoryInfo")

// PROCESS_MEMORY_COUNTERS_EX uses pointer-sized SIZE_T fields on both 32/64 bit.
// WorkingSetSize is resident physical memory; PrivateUsage is a different metric.
type processMemoryCounters struct {
	Size, PageFaultCount                     uint32
	PeakWorkingSet, WorkingSet               uintptr
	QuotaPeakPagedPool, QuotaPagedPool       uintptr
	QuotaPeakNonPagedPool, QuotaNonPagedPool uintptr
	Pagefile, PeakPagefile, PrivateUsage     uintptr
}

func processRSSBytes() uint64 {
	var counters processMemoryCounters
	counters.Size = uint32(unsafe.Sizeof(counters))
	result, _, _ := getProcessMemoryInfo.Call(uintptr(windows.CurrentProcess()), uintptr(unsafe.Pointer(&counters)), uintptr(counters.Size))
	if result == 0 {
		return 0
	}
	return uint64(counters.WorkingSet)
}
