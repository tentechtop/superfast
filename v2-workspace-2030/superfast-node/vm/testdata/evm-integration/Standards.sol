// SPDX-License-Identifier: MIT
pragma solidity 0.8.37;

import {ERC1155} from "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import {ERC1155Supply} from "@openzeppelin/contracts/token/ERC1155/extensions/ERC1155Supply.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts/proxy/utils/UUPSUpgradeable.sol";

// Test fixtures only, deliberately excluded from the production template registry.
contract MultiToken is ERC1155Supply {
    address public immutable owner = msg.sender;
    constructor() ERC1155("ipfs://superfast-test/{id}.json") {}
    function mint(address to, uint256 id, uint256 value) external {
        require(msg.sender == owner, "owner"); _mint(to, id, value, "");
    }
    function mintBatch(address to, uint256[] memory ids, uint256[] memory values) external {
        require(msg.sender == owner, "owner"); _mintBatch(to, ids, values, "");
    }
    function burn(address from, uint256 id, uint256 value) external {
        require(msg.sender == from || isApprovedForAll(from, msg.sender), "operator"); _burn(from, id, value);
    }
}

contract MultiReceiver {
    uint256 public received;
    uint256 public seenBalance;
    address public operator;
    bytes32 public dataHash;
    uint8 public mode; // 1 wrong selector, 2 revert, 3 transfer back during callback
    function configure(uint8 next) external { mode = next; }
    function supportsInterface(bytes4 id) external pure returns (bool) { return id == 0x4e2312e0 || id == 0x01ffc9a7; }
    function onERC1155Received(address op, address from, uint256 id, uint256 value, bytes calldata data) external returns (bytes4) {
        require(mode != 2, "receiver rejection");
        received += value; operator = op; dataHash = keccak256(data);
        seenBalance = MultiToken(msg.sender).balanceOf(address(this), id);
        if (mode == 3) MultiToken(msg.sender).safeTransferFrom(address(this), from, id, value, "");
        return mode == 1 ? bytes4(0) : this.onERC1155Received.selector;
    }
    function onERC1155BatchReceived(address op, address, uint256[] calldata, uint256[] calldata values, bytes calldata data) external returns (bytes4) {
        require(mode != 2, "receiver rejection");
        for (uint256 i; i < values.length; ++i) received += values[i];
        operator = op; dataHash = keccak256(data);
        return mode == 1 ? bytes4(0) : this.onERC1155BatchReceived.selector;
    }
}

contract UpgradeV1 is UUPSUpgradeable {
    address public owner;
    uint256 public value;
    bool private initialized;
    constructor() { initialized = true; }
    function initialize(uint256 initial) external { require(!initialized, "initialized"); initialized = true; owner = msg.sender; value = initial; }
    function set(uint256 next) external { require(msg.sender == owner, "owner"); value = next; }
    function version() external pure virtual returns (uint256) { return 1; }
    function context() external payable returns (address, address, uint256) { return (address(this), msg.sender, msg.value); }
    function failAfterWrite() external { value = 999; revert("delegate rollback"); }
    function _authorizeUpgrade(address) internal view override { require(msg.sender == owner, "owner"); }
}
contract UpgradeV2 is UpgradeV1 {
    uint256 public extra;
    function version() external pure override returns (uint256) { return 2; }
    function migrate(uint256 next) external { require(msg.sender == owner && extra == 0, "migration"); extra = next; }
}
contract UpgradeWrongUUID {
    function proxiableUUID() external pure returns (bytes32) { return bytes32(uint256(1)); }
}
contract FixtureProxy is ERC1967Proxy {
    constructor(address implementation, bytes memory data) payable ERC1967Proxy(implementation, data) {}
}

contract Create2Child {
    uint256 public value;
    address public immutable creator = msg.sender;
    constructor(uint256 initial, bool fail) payable { value = initial; require(!fail, "constructor"); }
    function destroy(address payable beneficiary) external { selfdestruct(beneficiary); }
}
contract Create2Factory {
    uint256 public deployments;
    function deploy(bytes32 salt, bytes memory code) external payable returns (address child) {
        assembly { child := create2(callvalue(), add(code, 32), mload(code), salt) }
        require(child != address(0), "create2 failed"); deployments++;
    }
    function attempt(bytes32 salt, bytes memory code) external returns (address child) {
        assembly { child := create2(0, add(code, 32), mload(code), salt) }
    }
}
contract PrecompileProbe {
    uint256 public marker;
    function run(address target, bytes calldata input, uint256 gasLimit) external returns (bool ok, bytes memory output) {
        (ok, output) = target.staticcall{gas: gasLimit}(input);
    }
    function mustRun(address target, bytes calldata input, uint256 gasLimit) external {
        marker = 1;
        (bool ok,) = target.staticcall{gas: gasLimit}(input); require(ok, "precompile");
    }
    function transientRoundtrip(uint256 value, bool fail) external returns (uint256 result) {
        assembly { result := tload(0) tstore(0, value) }
        require(!fail, "transient");
    }
}
