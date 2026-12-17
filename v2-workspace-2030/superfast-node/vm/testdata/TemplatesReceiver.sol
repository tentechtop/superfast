// SPDX-License-Identifier: MIT
pragma solidity 0.8.37;

// Offline callback/failed-recipient test fixture; never in the template registry.
contract TemplatesReceiver {
    bool public rejectPayment;
    bool public attempted;
    bool public reentered;
    address public target;
    bytes public callbackData;
    uint256 public callbackValue;
    constructor(bool reject_) { rejectPayment = reject_; }
    function configure(address target_, bytes calldata data_, uint256 value_) external { target = target_; callbackData = data_; callbackValue = value_; }
    function invoke(address destination, bytes calldata data) external payable returns (bytes memory result) { bool ok; (ok, result) = destination.call{value: msg.value}(data); require(ok); }
    receive() external payable {
        require(!rejectPayment);
        if (target != address(0) && !attempted) { attempted = true; (reentered,) = target.call{value: callbackValue}(callbackData); }
    }
}
