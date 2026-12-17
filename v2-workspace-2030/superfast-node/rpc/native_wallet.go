package rpc

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"

	"superfast-node/runtime"
	"superfast-node/structure"
)

// These endpoints accept only public addresses and an exact amount. They never
// simulate an unsigned arbitrary transaction or bypass signature admission.
type NativeWalletState struct {
	Address      string `json:"address"`
	Exists       bool   `json:"exists"`
	Balance      string `json:"balance_lamports"`
	Reserve      string `json:"rent_reserve_lamports"`
	Spendable    string `json:"spendable_lamports"`
	Transferable bool   `json:"transferable"`
}

type NativeTransferEstimate struct {
	Fee              string            `json:"fee_lamports"`
	RecipientMinimum string            `json:"recipient_minimum_lamports"`
	Source           NativeWalletState `json:"source"`
	Allowed          bool              `json:"allowed"`
	Reason           string            `json:"reason,omitempty"`
}

func nativeWalletState(ctx context.Context, backend AccountInfoBackend, address string) (NativeWalletState, structure.Account, error) {
	key, err := structure.PublicKeyFromBase58(address)
	if err != nil || key.IsZero() {
		return NativeWalletState{}, structure.Account{}, fmt.Errorf("invalid native wallet address")
	}
	info, err := backend.GetAccountInfo(ctx, address)
	if err != nil {
		return NativeWalletState{}, structure.Account{}, err
	}
	reserve, err := structure.MinimumBalanceForRentExemption(info.DataLength)
	if err != nil {
		return NativeWalletState{}, structure.Account{}, err
	}
	balance := uint64(0)
	if info.Exists {
		balance, err = strconv.ParseUint(info.Lamports, 10, 64)
		if err != nil {
			return NativeWalletState{}, structure.Account{}, err
		}
	}
	transferable := !info.Exists || (info.Owner == structure.DefaultBuiltinProgramIDs.System.String() && !info.Executable && info.DataLength == 0)
	spendable := uint64(0)
	if transferable && balance > reserve {
		spendable = balance - reserve
	}
	state := NativeWalletState{Address: address, Exists: info.Exists, Balance: strconv.FormatUint(balance, 10), Reserve: strconv.FormatUint(reserve, 10), Spendable: strconv.FormatUint(spendable, 10), Transferable: transferable}
	return state, structure.Account{Lamports: balance, Owner: structure.DefaultBuiltinProgramIDs.System}, nil
}

func nativeWalletHandler(backend LedgerBackend, estimate bool) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		accounts, ok := backend.(AccountInfoBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		values, e := parseParamsArray(params)
		if e != nil {
			return nil, e
		}
		count := 1
		if estimate {
			count = 3
		}
		if len(values) != count {
			return nil, invalidParamsError("native wallet parameter count")
		}
		from, e := parseStringParam(values[0], "source")
		if e != nil {
			return nil, e
		}
		source, account, err := nativeWalletState(ctx, accounts, from)
		if err != nil {
			return nil, invalidParamsError(err.Error())
		}
		if !estimate {
			return source, nil
		}
		to, e := parseStringParam(values[1], "recipient")
		if e != nil {
			return nil, e
		}
		amountText, e := parseStringParam(values[2], "amount lamports")
		if e != nil {
			return nil, e
		}
		amount, err := strconv.ParseUint(amountText, 10, 64)
		if err != nil || amount == 0 || strconv.FormatUint(amount, 10) != amountText || from == to {
			return nil, invalidParamsError("invalid amount or self transfer")
		}
		destination, recipient, err := nativeWalletState(ctx, accounts, to)
		if err != nil {
			return nil, invalidParamsError(err.Error())
		}
		fromKey, _ := structure.PublicKeyFromBase58(from)
		toKey, _ := structure.PublicKeyFromBase58(to)
		instruction, _ := structure.NewTransferInstruction(structure.TransferParams{Lamports: amount})
		data, _ := instruction.MarshalBinary()
		// A nonzero structural hash permits budget calculation only. No signature
		// verification or transaction execution is attempted by this read-only API.
		tx := structure.Transaction{RecentBlockhash: structure.Hash{1}, Accounts: []structure.AccountMeta{{PublicKey: fromKey, IsSigner: true, IsWritable: true}, {PublicKey: toKey, IsWritable: true}, {PublicKey: structure.DefaultBuiltinProgramIDs.System}}, Signatures: make([]structure.Signature, 1), Instructions: []structure.CompiledInstruction{{ProgramIDIndex: 2, AccountIndexes: []uint8{0, 1}, Data: data}}}
		limits, err := structure.EstimateTransactionComputeBudgetWithProgramResolver(tx, structure.DefaultBuiltinProgramIDs, nil)
		if err != nil {
			return nil, internalError(err.Error())
		}
		fee, err := structure.DefaultFeeCalculator().Calculate(1, limits)
		if err != nil {
			return nil, internalError(err.Error())
		}
		result := NativeTransferEstimate{Fee: strconv.FormatUint(fee.TotalFee, 10), Source: source, RecipientMinimum: destination.Reserve}
		if !source.Transferable || !destination.Transferable {
			result.Reason = "only ordinary native wallets are supported"
			return result, nil
		}
		if err = account.DebitLamports(fee.TotalFee, structure.DefaultRentConfig); err == nil {
			states := map[structure.PublicKey]structure.Account{fromKey: account}
			if destination.Exists {
				states[toKey] = recipient
			}
			err = runtime.TransferLamports(fromKey, toKey, amount, states, structure.DefaultRentConfig)
		}
		result.Allowed = err == nil
		if err != nil {
			result.Reason = err.Error()
		}
		return result, nil
	}
}
