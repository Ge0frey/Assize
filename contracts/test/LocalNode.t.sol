// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";

/// @notice Not a test of Assize: puts Zama's development contracts on a running `anvil` node, once.
///         `scripts/local.mjs` runs it with LOCAL_NODE=true before deploying.
contract LocalNodeTest is TestFhevm {
    function test_prepareTheLocalNode() public {
        vm.skip(!vm.envOr("LOCAL_NODE", false));
        fhevm.createSelectFork(getFhevmChain("anvil"));
    }
}
