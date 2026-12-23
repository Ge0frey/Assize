// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {
    ebool,
    euint16,
    euint32,
    euint64,
    externalEbool,
    externalEuint16,
    externalEuint32
} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm, EncryptedInput} from "@fhevm/forge/TestFhevm.sol";
import {Assize} from "../../src/Assize.sol";
import {TestDollars} from "./TestDollars.sol";

/// @notice Shared setup: sealing helpers, and the story of five customers on one agreement.
abstract contract AssizeTest is TestFhevm {
    uint64 internal constant DOLLAR = 1e6;
    uint32 internal constant SHORTEST = 60;

    TestDollars internal dollars;
    Assize internal assize;

    address internal supplier = makeAddr("Corrin Devices");
    address internal marlow = makeAddr("City of Marlow");
    address internal tarn = makeAddr("Tarn County Schools");
    address internal elsin = makeAddr("Port Elsin Transit");
    address internal ashby = makeAddr("Ashby Fire District");
    address internal quill = makeAddr("Quill Freight");
    address internal outsider = makeAddr("outsider");

    function setUp() public virtual override {
        super.setUp();
        dollars = new TestDollars();
        assize = new Assize(dollars);
    }

    // ---- sealing

    function terms(bool openToJoin) internal view returns (Assize.Terms memory) {
        return Assize.Terms({
            product: "Rugged tablet",
            unit: "tablet",
            minUnits: 1,
            maxUnits: 99,
            heldPercent: 20,
            openToJoin: openToJoin,
            shortestPeriod: SHORTEST,
            endsAt: uint64(block.timestamp + 90 days)
        });
    }

    function open(address by) internal returns (uint256) {
        return open(by, terms(false));
    }

    function open(address by, Assize.Terms memory t) internal returns (uint256 id) {
        vm.prank(by);
        id = assize.openAgreement(t, externalEuint32.wrap(0), "");
    }

    function openShared(address by, uint32 cents) internal returns (uint256 id) {
        (externalEuint32 price, bytes memory proof) = encryptUint32(cents, address(assize), by);
        vm.prank(by);
        id = assize.openAgreement(terms(true), price, proof);
    }

    function invite(uint256 id, address by, address customer, uint32 dollarsEach, bool promised) internal {
        inviteCents(id, by, customer, dollarsEach * 100, promised);
    }

    function inviteCents(uint256 id, address by, address customer, uint32 cents, bool promised) internal {
        EncryptedInput memory e = encryptValues(tvUint32(cents), tvBool(promised), address(assize), by);
        vm.prank(by);
        assize.invite(id, customer, e.externalEuint32At(0), e.externalEboolAt(1), e.inputProof());
    }

    function changePrice(uint256 id, address by, address customer, uint32 dollarsEach) internal {
        (externalEuint32 price, bytes memory proof) = encryptUint32(dollarsEach * 100, address(assize), by);
        vm.prank(by);
        assize.changePrice(id, customer, price, proof);
    }

    /// @dev Gives test dollars and permission to collect, as the Get ready screen does.
    function ready(address who, uint64 amount) internal {
        dollars.mint(who, amount * DOLLAR);
        vm.prank(who);
        dollars.setOperator(address(assize), uint48(block.timestamp + 7 days));
    }

    function order(uint256 id, address by, uint16 units) internal {
        bytes32 seen = euint32.unwrap(assize.priceInForce(id, by));
        (externalEuint16 sealedUnits, bytes memory proof) = encryptUint16(units, address(assize), by);
        vm.prank(by);
        assize.order(id, seen, sealedUnits, proof);
    }

    function close(uint256 id) internal {
        (Assize.Agreement memory a,) = assize.getAgreement(id);
        vm.warp(block.timestamp + a.terms.shortestPeriod);
        vm.prank(outsider);
        assize.closePeriod(id, a.currentPeriod);
    }

    // ---- reading as the test, without permission checks

    function balance(address who) internal returns (uint256) {
        euint64 b = dollars.confidentialBalanceOf(who);
        return euint64.unwrap(b) == 0 ? 0 : plaintextOf(b);
    }

    function refundOf(uint256 id, uint256 n, address who) internal returns (uint256) {
        return plaintextOf(assize.getOrder(id, n, who).refund);
    }

    function inFull(uint256 id, uint256 n, address who) internal returns (bool) {
        return plaintextOf(assize.getOrder(id, n, who).refundedInFull);
    }

    // ---- the story

    /// @dev Four agencies order, then Quill Freight buys at a secret $352.
    function story() internal returns (uint256 id) {
        id = open(supplier);
        invite(id, supplier, marlow, 410, true);
        invite(id, supplier, tarn, 402, true);
        invite(id, supplier, elsin, 395, true);
        invite(id, supplier, ashby, 388, true);
        invite(id, supplier, quill, 352, false);
        ready(marlow, 100_000);
        ready(tarn, 100_000);
        ready(elsin, 100_000);
        ready(ashby, 100_000);
        ready(quill, 100_000);
        order(id, marlow, 40);
        order(id, tarn, 25);
        order(id, elsin, 60);
        order(id, ashby, 10);
        order(id, quill, 50);
    }
}
