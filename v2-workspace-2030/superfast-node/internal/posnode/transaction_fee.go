package posnode

import (
	"fmt"

	"superfast-node/structure"
)

// validateTransactionResourceDemand 校验未截断资源需求 + 超上限交易不能按封顶手续费进入预执行或交易池。
func validateTransactionResourceDemand(transaction structure.Transaction, resolvers ...structure.ProgramBudgetResolver) error {
	computeUnits, _, err := structure.EstimateTransactionResourceDemandForAdmission(transaction, structure.DefaultBuiltinProgramIDs, transactionBudgetResolver(resolvers))
	if err != nil {
		return fmt.Errorf("posnode: estimate transaction resource demand: %w", err)
	}
	if computeUnits > structure.MaxComputeUnitsPerTransaction {
		return fmt.Errorf(
			"posnode: transaction compute demand %d exceeds limit %d",
			computeUnits,
			structure.MaxComputeUnitsPerTransaction,
		)
	}
	return nil
}

// estimateTransactionFeeDetails 估算交易手续费明细 + 入池排序和 RPC 展示必须基于节点可信费用。
func estimateTransactionFeeDetails(transaction structure.Transaction, resolvers ...structure.ProgramBudgetResolver) (structure.FeeDetails, error) {
	limits, err := structure.EstimateTransactionComputeBudgetWithProgramResolver(transaction, structure.DefaultBuiltinProgramIDs, transactionBudgetResolver(resolvers))
	if err != nil {
		return structure.FeeDetails{}, fmt.Errorf("posnode: estimate transaction budget: %w", err)
	}
	feeDetails, err := structure.DefaultFeeCalculator().Calculate(len(transaction.Signatures), limits)
	if err != nil {
		return structure.FeeDetails{}, fmt.Errorf("posnode: estimate transaction fee: %w", err)
	}
	return feeDetails, nil
}

// applyEstimatedTransactionFee 回填交易手续费字段 + Fee 不参与签名序列化，节点侧必须统一重算。
func applyEstimatedTransactionFee(transaction structure.Transaction, resolvers ...structure.ProgramBudgetResolver) (structure.Transaction, structure.FeeDetails, error) {
	feeDetails, err := estimateTransactionFeeDetails(transaction, resolvers...)
	if err != nil {
		return structure.Transaction{}, structure.FeeDetails{}, err
	}
	normalizedTransaction := transaction.Clone()
	normalizedTransaction.Fee = feeDetails.TotalFee
	return normalizedTransaction, feeDetails, nil
}

func transactionBudgetResolver(resolvers []structure.ProgramBudgetResolver) structure.ProgramBudgetResolver {
	if len(resolvers) > 0 {
		return resolvers[0]
	}
	return nil
}

// programBudgetResolver uses authenticated program accounts rather than calldata
// prefixes. Reading one account avoids copying the entire ledger for each RPC.
func (node *posNode) programBudgetResolver() structure.ProgramBudgetResolver {
	return func(address structure.PublicKey) structure.ProgramBudgetKind {
		if node.ledger == nil {
			return structure.UnknownProgramBudget
		}
		account, found, err := node.ledger.Account(address)
		if err != nil || !found {
			return structure.UnknownProgramBudget
		}
		return structure.NewProgramBudgetResolver([]structure.AddressedAccount{{Address: address, Account: account}})(address)
	}
}
