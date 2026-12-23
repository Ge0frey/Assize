// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";

/// @notice The part of an ERC-7984 confidential token that Assize uses.
interface IConfidentialToken {
    /// @dev Moves `amount`, or zero if the caller holds less. The caller must be allowed to use `amount`.
    function confidentialTransfer(address to, euint64 amount) external returns (euint64 transferred);

    /// @dev Moves `amount`, or zero if `from` holds less. The caller must be an operator of `from`.
    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64 transferred);

    function isOperator(address holder, address spender) external view returns (bool);
}
