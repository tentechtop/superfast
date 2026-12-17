// Offline vector checker only; it does not start a node or accept network messages.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"time"

	"superfast.local/node/internal/protocol/borsh/fixture"
)

func main() {
	input := flag.String("vectors", "", "controlled offline fixture path")
	output := flag.String("output", "", "new batch report path")
	flag.Parse()
	if *input == "" || *output == "" || flag.NArg() != 0 {
		fmt.Fprintln(os.Stderr, "use --vectors PATH --output PATH")
		os.Exit(2)
	}
	absolute, err := filepath.Abs(*output)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}
	inputAbs, err := filepath.Abs(*input)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}
	parent, err := filepath.EvalSymlinks(filepath.Dir(absolute))
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}
	cwd, err := os.Getwd()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}
	expected, err := filepath.EvalSymlinks(filepath.Join(cwd, "docs/progress/evidence/f2-go-2026-10-12"))
	if err != nil || parent != expected || !regexp.MustCompile(`^(?:final|wip)[a-z0-9-]*-go-(?:literal|derived)\.json$`).MatchString(filepath.Base(absolute)) || absolute == inputAbs {
		fmt.Fprintln(os.Stderr, "output must be a named Go report in this batch evidence directory")
		os.Exit(2)
	}
	if _, err := os.Lstat(absolute); !os.IsNotExist(err) {
		fmt.Fprintln(os.Stderr, "output must be fresh; existing files and symlinks are preserved")
		os.Exit(2)
	}
	report, err := fixture.RunFile(*input)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	document := struct {
		fixture.Report
		RecordedAt string   `json:"recordedAt"`
		Command    []string `json:"command"`
		Runtime    string   `json:"runtime"`
		OS         string   `json:"os"`
		Arch       string   `json:"arch"`
	}{report, time.Now().UTC().Format(time.RFC3339Nano), os.Args, runtime.Version(), runtime.GOOS, runtime.GOARCH}
	raw, err := json.MarshalIndent(document, "", "  ")
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	file, err := os.OpenFile(absolute, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	_, err = file.Write(append(raw, '\n'))
	closeErr := file.Close()
	if err != nil || closeErr != nil {
		fmt.Fprintln(os.Stderr, err)
		fmt.Fprintln(os.Stderr, closeErr)
		os.Exit(1)
	}
	fmt.Printf("%s\n", report.Result)
	os.Exit(report.ActualExitCode)
}
