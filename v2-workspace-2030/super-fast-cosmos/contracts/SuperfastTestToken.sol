// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Local development ERC20, separate from native SFAST.
/// @dev Fixed supply; no owner, proxy, external mint or administrative functions.
contract SuperfastTestToken is ERC20 {
    constructor(address recipient) ERC20("Superfast Test Token", "SFTT") {
        _mint(recipient, 1_000_000 * 10 ** decimals());
    }
}
