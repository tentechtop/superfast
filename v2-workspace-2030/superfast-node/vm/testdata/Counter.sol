// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract Counter {
    uint256 public value;
    address public immutable owner;
    event Changed(address indexed caller, uint256 value);

    constructor(uint256 initial) payable { value = initial; owner = msg.sender; }
    function set(uint256 next) external { value = next; emit Changed(msg.sender, next); }
    function fail(uint256 next) external { value = next; revert("rollback"); }
    function pay(address payable receiver, uint256 amount) external {
        require(msg.sender == owner, "owner");
        (bool ok,) = receiver.call{value: amount}("");
        require(ok, "payment");
    }
    function environment() external view returns (uint256, uint256, uint256) {
        return (block.chainid, block.number, block.timestamp);
    }
    function previousBlockHash() external view returns (bytes32) { return blockhash(block.number - 1); }
}

contract CounterFactory {
    function create(uint256 initial) external returns (address) { return address(new Counter(initial)); }
    function setOn(address child, uint256 next) external { Counter(child).set(next); }
}
