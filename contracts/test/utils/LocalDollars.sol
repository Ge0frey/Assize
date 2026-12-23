// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {TestDollars} from "./TestDollars.sol";

/// @notice Local development only. TestDollars plus the calls Starter and the web app make on the deployed
///         token, acting as its own underlying dollar.
contract LocalDollars is TestDollars {
    mapping(address => uint256) public publicBalance;

    function underlying() external view returns (address) {
        return address(this);
    }

    function mint(address to, uint256 amount) external {
        publicBalance[to] += amount;
    }

    function approve(address, uint256) external pure returns (bool) {
        return true;
    }

    function wrap(address to, uint256 amount) external returns (euint64) {
        publicBalance[msg.sender] -= amount;
        _give(to, uint64(amount));
        return this.confidentialBalanceOf(to);
    }
}
