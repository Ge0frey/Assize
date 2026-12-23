// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IConfidentialToken} from "../../src/interfaces/IConfidentialToken.sol";

/// @notice Test-only stand-in for cUSDCMock. `_move` runs the same encrypted operations as the token deployed
///         on BSC testnet (ERC7984Upgradeable._update), so compute measured with it carries over.
///         `test/Fork.t.sol` runs the same story against the deployed token itself.
contract TestDollars is IConfidentialToken, ZamaMultiChainConfig {
    mapping(address => euint64) private _balances;
    mapping(address => mapping(address => uint48)) private _operators;
    mapping(address => bool) public blocked;

    error Blocked(address who);
    error NotOperator();
    error NotAllowed();

    function mint(address to, uint64 amount) external {
        _give(to, amount);
    }

    function _give(address to, uint64 amount) internal {
        euint64 minted = FHE.asEuint64(amount);
        euint64 updated = FHE.isInitialized(_balances[to]) ? FHE.add(_balances[to], minted) : minted;
        FHE.allowThis(updated);
        FHE.allow(updated, to);
        _balances[to] = updated;
    }

    function setBlocked(address who, bool value) external {
        blocked[who] = value;
    }

    function setOperator(address operator, uint48 until) external {
        _operators[msg.sender][operator] = until;
    }

    function isOperator(address holder, address spender) public view returns (bool) {
        return holder == spender || block.timestamp <= _operators[holder][spender];
    }

    function confidentialBalanceOf(address who) external view returns (euint64) {
        return _balances[who];
    }

    function confidentialTransfer(address to, euint64 amount) external returns (euint64) {
        if (!FHE.isAllowed(amount, msg.sender)) revert NotAllowed();
        return _move(msg.sender, to, amount);
    }

    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64 moved) {
        if (!FHE.isAllowed(amount, msg.sender)) revert NotAllowed();
        if (!isOperator(from, msg.sender)) revert NotOperator();
        moved = _move(from, to, amount);
        FHE.allowTransient(moved, msg.sender);
    }

    function _move(address from, address to, euint64 amount) private returns (euint64 moved) {
        if (blocked[from]) revert Blocked(from);
        if (blocked[to]) revert Blocked(to);

        euint64 balance = _balances[from];
        ebool enough;
        euint64 updated;
        if (FHE.isInitialized(balance)) {
            enough = FHE.ge(balance, amount);
            updated = FHE.select(enough, FHE.sub(balance, amount), balance);
        } else {
            enough = FHE.eq(amount, 0);
            updated = FHE.asEuint64(0);
        }
        FHE.allowThis(updated);
        FHE.allow(updated, from);
        _balances[from] = updated;

        moved = FHE.select(enough, amount, FHE.asEuint64(0));
        updated = FHE.add(_balances[to], moved);
        FHE.allowThis(updated);
        FHE.allow(updated, to);
        _balances[to] = updated;

        FHE.allow(moved, from);
        FHE.allow(moved, to);
        FHE.allowThis(moved);
    }
}
