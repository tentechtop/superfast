// evmpack converts solc creation bytecode into a checksummed native EVM program.
package main

import (
	"encoding/hex"
	"flag"
	"fmt"
	"os"
	"strings"

	"superfast-node/structure"
	"superfast-node/vm"
)

func main() {
	input := flag.String("bytecode", "", "solc .bin file containing hexadecimal creation bytecode")
	output := flag.String("out", "", "output .evmbin file")
	deployerText := flag.String("deployer", "", "native deployer public key (base58)")
	arguments := flag.String("constructor-args-hex", "", "ABI-encoded constructor arguments, appended to creation code")
	flag.Parse()
	if err := pack(*input, *output, *deployerText, *arguments); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func pack(input, output, deployerText, arguments string) error {
	if input == "" || output == "" {
		return fmt.Errorf("-bytecode, -out and -deployer are required")
	}
	key, err := structure.PublicKeyFromBase58(deployerText)
	if err != nil {
		return fmt.Errorf("invalid deployer: %w", err)
	}
	text, err := os.ReadFile(input)
	if err != nil {
		return err
	}
	code, err := hex.DecodeString(strings.TrimPrefix(strings.TrimSpace(string(text)), "0x"))
	if err != nil {
		return fmt.Errorf("invalid Solidity creation bytecode: %w", err)
	}
	args, err := hex.DecodeString(strings.TrimPrefix(strings.TrimSpace(arguments), "0x"))
	if err != nil {
		return fmt.Errorf("invalid constructor arguments: %w", err)
	}
	data, err := vm.EncodeEVMBytecode(append(code, args...), vm.Address(key))
	if err != nil {
		return err
	}
	if err := os.WriteFile(output, data, 0644); err != nil {
		return err
	}
	fmt.Printf("EVM/Cancun program: %s (%d bytes); deployer: %s\n", output, len(data), key.String())
	return nil
}
