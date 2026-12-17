import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { ContractFactory, Contract, Wallet, ZeroAddress, parseEther, parseUnits, keccak256 } from 'ethers';
import solc from 'solc';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const dependencyRoot = resolve(here, 'node_modules/@openzeppelin/contracts');

function compileToken() {
    const source = readFileSync(resolve(root, 'contracts/SuperfastTestToken.sol'), 'utf8');
    const input = {
        language: 'Solidity', sources: { 'SuperfastTestToken.sol': { content: source } },
        settings: { evmVersion: 'prague', optimizer: { enabled: true, runs: 200 },
            outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } } }
    };
    const output = JSON.parse(solc.compile(JSON.stringify(input), { import: path => {
        if (!path.startsWith('@openzeppelin/contracts/')) return { error: 'Only pinned OpenZeppelin imports are allowed' };
        const target = resolve(dependencyRoot, path.slice('@openzeppelin/contracts/'.length));
        const within = relative(dependencyRoot, target);
        if (within.startsWith('..') || isAbsolute(within)) return { error: 'Import is outside the dependency root' };
        try { return { contents: readFileSync(target, 'utf8') }; } catch (error) { return { error: error.message }; }
    } }));
    const errors = (output.errors ?? []).filter(entry => entry.severity === 'error');
    assert.equal(errors.length, 0, JSON.stringify(errors));
    return { ...output.contracts['SuperfastTestToken.sol'].SuperfastTestToken,
        source_sha256: createHash('sha256').update(source).digest('hex'), compiler: solc.version(), openzeppelin: '5.4.0' };
}

export async function deployAndVerifyERC20({ provider, sender, recipient, stage, committed, until }) {
    const artifact = compileToken();
    writeFileSync(resolve(stage, 'SuperfastTestToken.json'), JSON.stringify(artifact, null, 2));
    const factory = new ContractFactory(artifact.abi, artifact.evm.bytecode.object, sender);
    const token = await factory.deploy(sender.address);
    const deployment = await committed(token.deploymentTransaction());
    const address = await token.getAddress();
    const code = await provider.getCode(address);
    assert.equal(code.toLowerCase(), `0x${artifact.evm.deployedBytecode.object}`.toLowerCase());
    assert.equal(await token.name(), 'Superfast Test Token');
    assert.equal(await token.symbol(), 'SFTT');
    assert.equal(await token.decimals(), 18n);
    const supply = parseUnits('1000000', 18);
    assert.equal(await token.totalSupply(), supply);
    assert.equal(await token.balanceOf(sender.address), supply);
    const minted = token.interface.parseLog(deployment.logs[0]);
    assert.equal(minted.name, 'Transfer'); assert.equal(minted.args[0], ZeroAddress);
    assert.equal(minted.args[1], sender.address); assert.equal(minted.args[2], supply);

    // A fresh independent spender signs transferFrom itself; no RPC signing.
    const spender = Wallet.createRandom().connect(provider);
    await committed(await sender.sendTransaction({ to: spender.address, value: parseEther('1') }));
    const spenderToken = token.connect(spender);
    const noApproval = await spenderToken.transferFrom(sender.address, recipient, 1n, { gasLimit: 100000 });
    const denied = await until(() => provider.getTransactionReceipt(noApproval.hash), 'unapproved ERC20 transfer receipt');
    assert.equal(denied.status, 0);
    assert.equal(await token.balanceOf(sender.address), supply);
    assert.equal(await token.balanceOf(recipient), 0n);
    assert.equal(await token.allowance(sender.address, spender.address), 0n);

    const amount = parseUnits('123.456789012345678901', 18);
    assert.equal(await token.transfer.staticCall(recipient, amount), true);
    const nativeBefore = await provider.getBalance(sender.address);
    const transfer = await token.transfer(recipient, amount);
    const transferred = await committed(transfer);
    assert.equal(nativeBefore - await provider.getBalance(sender.address), transferred.gasUsed * transferred.gasPrice);
    assert.equal(await token.balanceOf(recipient), amount);
    assert.equal(await token.balanceOf(sender.address), supply - amount);
    const sent = token.interface.parseLog(transferred.logs[0]);
    assert.equal(sent.name, 'Transfer'); assert.equal(sent.args[2], amount);

    const limit = parseUnits('50.25', 18);
    const approval = await token.approve(spender.address, limit);
    const approved = await committed(approval);
    assert.equal(await token.allowance(sender.address, spender.address), limit);
    const approvalEvent = token.interface.parseLog(approved.logs[0]);
    assert.equal(approvalEvent.name, 'Approval'); assert.equal(approvalEvent.args[2], limit);
    await assert.rejects(() => spenderToken.transferFrom.staticCall(sender.address, recipient, limit + 1n));

    const allowanceSpend = parseUnits('20.125', 18);
    const spend = await spenderToken.transferFrom(sender.address, recipient, allowanceSpend);
    const spent = await committed(spend);
    assert.equal(await token.allowance(sender.address, spender.address), limit - allowanceSpend);
    assert.equal(await token.balanceOf(recipient), amount + allowanceSpend);
    assert.equal(await token.balanceOf(sender.address), supply - amount - allowanceSpend);
    assert.equal(token.interface.parseLog(spent.logs[0]).name, 'Transfer');

    const revoke = await token.approve(spender.address, 0n); await committed(revoke);
    assert.equal(await token.allowance(sender.address, spender.address), 0n);
    await assert.rejects(() => spenderToken.transferFrom.staticCall(sender.address, recipient, 1n));
    await assert.rejects(() => token.transfer.staticCall(recipient, supply));
    await assert.rejects(() => token.transfer.staticCall(ZeroAddress, 1n));
    assert.equal(await token.totalSupply(), supply);
    assert.equal(await token.balanceOf(spender.address), 0n);

    const report = {
        name: 'Superfast Test Token', symbol: 'SFTT', decimals: 18, contract: address,
        total_supply: '1000000', total_supply_raw: supply.toString(),
        deploy_tx: token.deploymentTransaction().hash, deployment_block: deployment.blockNumber,
        transfer_tx: transfer.hash, transfer_amount_raw: amount.toString(),
        approve_tx: approval.hash, transfer_from_tx: spend.hash, transfer_from_amount_raw: allowanceSpend.toString(),
        revoke_tx: revoke.hash, unapproved_revert_tx: noApproval.hash,
        owner: sender.address, recipient, spender: spender.address,
        final_owner_balance_raw: (supply - amount - allowanceSpend).toString(),
        final_recipient_balance_raw: (amount + allowanceSpend).toString(), final_allowance_raw: '0',
        source_sha256: artifact.source_sha256, deployed_code_keccak256: keccak256(code),
        compiler: artifact.compiler, openzeppelin: artifact.openzeppelin,
        native_sfast_fee_verified: true, unauthorized_transfer_reverted: true,
        allowance_limit_enforced: true, revoked_allowance_enforced: true,
        insufficient_tokens_rejected: true, zero_receiver_rejected: true,
        transfer_approval_events_verified: true, fixed_supply_conserved: true
    };
    return { report, async verifyAfterRestart(restartedProvider) {
        const restored = new Contract(address, artifact.abi, restartedProvider);
        assert.equal(await restored.totalSupply(), supply);
        assert.equal(await restored.balanceOf(sender.address), supply - amount - allowanceSpend);
        assert.equal(await restored.balanceOf(recipient), amount + allowanceSpend);
        assert.equal(await restored.allowance(sender.address, spender.address), 0n);
        assert.equal(keccak256(await restartedProvider.getCode(address)), report.deployed_code_keccak256);
        assert.equal((await restartedProvider.getTransactionReceipt(spend.hash)).status, 1);
        const logs = await restartedProvider.getLogs({ address, fromBlock: transferred.blockNumber, toBlock: transferred.blockNumber });
        assert.equal(logs.length, 1); assert.equal(restored.interface.parseLog(logs[0]).args[2], amount);
        report.restart_persistence = true;
    } };
}
