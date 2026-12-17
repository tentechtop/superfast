// airdrop-manifest creates public, domain-bound Merkle allocations offline.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"

	"superfast-node/contracts/airdrop"
)

func main() {
	if err := run(os.Args[1:], os.Stdout, os.Stderr); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(args []string, output, diagnostics io.Writer) error {
	flags := flag.NewFlagSet("airdrop-manifest", flag.ContinueOnError)
	flags.SetOutput(diagnostics)
	input := flags.String("input", "", "public JSON [{owner,amountLamports}] file; no secrets")
	out := flags.String("out", "", "new output manifest JSON file; existing files are never overwritten")
	request := airdrop.Request{}
	flags.StringVar(&request.NativeChainID, "chain-id", "", "exact native chain ID from the intended network")
	flags.StringVar(&request.Program, "program", "", "initialized native EVM program public address")
	flags.StringVar(&request.State, "state", "", "initialized realm state public address")
	flags.StringVar(&request.ExpectedContract, "expected-contract", "", "expected child CREATE address protected by Factory.deployTemplateAt")
	flags.StringVar(&request.Campaign, "campaign", "", "nonzero 0x-prefixed bytes32 public campaign ID")
	flags.StringVar(&request.Expiry, "expiry", "", "positive decimal uint64 Unix seconds, checked against chain time before deployment")
	if err := flags.Parse(args); err != nil {
		return err
	}
	if flags.NArg() != 0 || *input == "" || *out == "" {
		return fmt.Errorf("-input, -out and all chain/domain flags are required; see contracts/airdrop/README.md")
	}
	file, err := os.Open(*input)
	if err != nil {
		return err
	}
	allocations, readErr := airdrop.ReadAllocations(file)
	closeErr := file.Close()
	if readErr != nil {
		return readErr
	}
	if closeErr != nil {
		return closeErr
	}
	manifest, err := airdrop.Build(request, allocations)
	if err != nil {
		return err
	}
	data, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return err
	}
	data = append(data, '\n')
	destination, err := os.OpenFile(*out, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644)
	if err != nil {
		return fmt.Errorf("create new manifest (no overwrite): %w", err)
	}
	n, writeErr := destination.Write(data)
	closeErr = destination.Close()
	if writeErr != nil {
		return writeErr
	}
	if n != len(data) {
		return io.ErrShortWrite
	}
	if closeErr != nil {
		return closeErr
	}
	_, err = fmt.Fprintf(output, "Public allocations only; no transactions signed or sent. root=%s budgetLamports=%s recipients=%d output=%s\n", manifest.Root, manifest.BudgetLamports, len(manifest.Allocations), *out)
	return err
}
