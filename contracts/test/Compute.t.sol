// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {console} from "forge-std/console.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {AssizeTest} from "./utils/AssizeTest.sol";

/// @notice Zama caps each transaction at 20M compute units, and 5M in one chain of dependent steps.
///         These runs keep both caps on, so a call that goes over would revert.
contract ComputeTest is AssizeTest {
    uint256 internal constant TRANSACTION_CAP = 20_000_000;
    uint256 internal constant CHAIN_CAP = 5_000_000;

    function _report(string memory what) internal returns (FhevmHCUMeter memory used) {
        used = lastHCU();
        console.log(what, used.transaction, used.maxHandle);
        assertLt(used.transaction, TRANSACTION_CAP);
        assertLt(used.maxHandle, CHAIN_CAP);
    }

    function test_compute_order() public {
        uint256 id = open(supplier);
        invite(id, supplier, marlow, 410, true);
        ready(marlow, 100_000);
        order(id, marlow, 1);
        // The costliest case: the customer, the supplier and the period all have earlier values.
        resetHCU();
        order(id, marlow, 40);
        _report("order (total, longest chain):");
    }

    function test_compute_closeWithFiveRefunds() public {
        uint256 id = open(supplier);
        address[5] memory who = [marlow, tarn, elsin, ashby, quill];
        uint32[5] memory price = [uint32(410), 402, 395, 388, 352];
        uint16[5] memory units = [uint16(40), 25, 60, 10, 50];
        for (uint256 i; i < 5; ++i) {
            invite(id, supplier, who[i], price[i], i < 4);
            ready(who[i], 100_000);
            resetHCU();
            order(id, who[i], units[i]);
        }
        resetHCU();
        close(id);
        _report("close with five refunds (total, longest chain):");
    }
}
