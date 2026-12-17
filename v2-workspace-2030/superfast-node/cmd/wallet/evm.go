package main

import (
	"encoding/hex"
	"flag"
	"fmt"
	"strings"

	"github.com/ethereum/go-ethereum/common"
	"superfast-node/blockchain"
	"superfast-node/structure"
	"superfast-node/vm"
)

func runEVMCall(args []string) error {
	flags := flag.NewFlagSet("evm-call", flag.ContinueOnError)
	rpcURL := flags.String("rpc", defaultRPCURL, "native RPC URL")
	payerPath := flags.String("payer-key", "", "native ed25519 wallet keystore")
	programText := flags.String("program", "", "native EVM program address")
	stateText := flags.String("state", "", "native EVM state account address")
	operation := flags.String("operation", "call", "create, call or withdraw")
	toText := flags.String("to", "", "optional EVM 0x contract address (default: primary contract)")
	dataHex := flags.String("data-hex", "", "ABI calldata, or creation bytecode for an additional contract")
	dataFile := flags.String("data-file", "", "file containing raw binary calldata or creation code")
	gasLimit := flags.Uint64("gas-limit", structure.MaxComputeUnitsPerTransaction, "native CU / EVM gas ceiling including state processing")
	value := flags.Uint64("value-lamports", 0, "native value deposited into this call, or withdrawn to the signer")
	simulate := flags.Bool("simulate", false, "execute without committing")
	if err := flags.Parse(args); err != nil {
		return err
	}
	payer, err := loadEd25519KeyPair(*payerPath)
	if err != nil {
		return err
	}
	program, err := structure.PublicKeyFromBase58(strings.TrimSpace(*programText))
	if err != nil {
		return fmt.Errorf("invalid native program: %w", err)
	}
	state, err := structure.PublicKeyFromBase58(strings.TrimSpace(*stateText))
	if err != nil {
		return fmt.Errorf("invalid native state account: %w", err)
	}
	if state == payer.PublicKey || state == program {
		return fmt.Errorf("EVM state, caller and program must be distinct")
	}
	instruction := structure.EVMInstruction{GasLimit: *gasLimit, ValueLamports: *value}
	switch *operation {
	case "create":
		instruction.Operation = structure.EVMOperationCreate
	case "call":
		instruction.Operation = structure.EVMOperationCall
	case "withdraw":
		instruction.Operation = structure.EVMOperationWithdraw
	default:
		return fmt.Errorf("operation must be create, call or withdraw")
	}
	if *toText != "" {
		if !common.IsHexAddress(*toText) {
			return fmt.Errorf("invalid 20-byte EVM destination")
		}
		instruction.To = common.HexToAddress(*toText)
	}
	instruction.Data, err = contractInstructionData(*dataHex, "", *dataFile)
	if err != nil {
		return err
	}
	data, err := instruction.MarshalBinary()
	if err != nil {
		return err
	}
	blockhash, err := latestBlockhash(*rpcURL)
	if err != nil {
		return err
	}
	transaction, err := blockchain.NewInvokeContractTransaction(payer, program, []structure.AccountMeta{
		{PublicKey: state, IsWritable: true},
		{PublicKey: payer.PublicKey, IsSigner: true, IsWritable: true},
	}, data, nil, blockhash)
	if err != nil {
		return err
	}
	if *simulate {
		return simulateAndPrint(*rpcURL, transaction)
	}
	signature, err := submitTransaction(*rpcURL, transaction)
	if err != nil {
		return err
	}
	address := vm.EVMCallerAddress(vm.Address(payer.PublicKey))
	return printJSON(map[string]any{"signature": signature, "program": program.String(), "state": state.String(), "evm_sender": "0x" + hex.EncodeToString(address[:]), "operation": *operation})
}
