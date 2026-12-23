// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {Starter, IConfidentialWrapper} from "../src/Starter.sol";
import {LocalDollars} from "./utils/LocalDollars.sol";

contract StarterTest is TestFhevm {
    LocalDollars internal token;
    Starter internal starter;
    address internal judge = makeAddr("judge");

    function setUp() public override {
        super.setUp();
        token = new LocalDollars();
        starter = new Starter(IConfidentialWrapper(address(token)));
    }

    function test_F10_onePressGivesOneHundredThousandPrivateTestDollars() public {
        vm.prank(judge);
        starter.getTestDollars();
        assertEq(decrypt(token.confidentialBalanceOf(judge), address(token), "judge"), 100_000e6);
        assertEq(token.publicBalance(judge), 0, "nothing is left in public form");
        assertEq(token.publicBalance(address(starter)), 0, "Starter keeps nothing");
    }

    function test_F10_canBePressedAgain() public {
        vm.startPrank(judge);
        starter.getTestDollars();
        starter.getTestDollars();
        vm.stopPrank();
        assertEq(plaintextOf(token.confidentialBalanceOf(judge)), 200_000e6);
    }
}
