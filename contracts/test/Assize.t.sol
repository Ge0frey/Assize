// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ebool, euint32, euint64, externalEuint16, externalEuint32} from "encrypted-types/EncryptedTypes.sol";
import {Vm} from "forge-std/Vm.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {IACL} from "@fhevm/forge/interfaces/IACL.sol";
import {ZamaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {SignedDecryptionPermit, TransportKeypair} from "@fhevm/forge/TestFhevm.sol";
import {AssizeTest} from "./utils/AssizeTest.sol";
import {Assize} from "../src/Assize.sol";

/// @notice One section per feature. Test names carry the feature they prove.
contract AssizeTests is AssizeTest {
    // ---------------------------------------------------------------- F1 open an agreement

    function test_F1_registerListsTheTerms() public {
        uint256 id = open(supplier);
        (Assize.Agreement memory a, uint256 customers) = assize.getAgreement(id);
        assertEq(assize.agreementCount(), 1);
        assertEq(a.supplier, supplier);
        assertEq(a.terms.product, "Rugged tablet");
        assertEq(a.terms.heldPercent, 20);
        assertEq(a.terms.minUnits, 1);
        assertEq(a.terms.maxUnits, 99);
        assertEq(a.terms.shortestPeriod, SHORTEST);
        assertEq(a.currentPeriod, 1);
        assertEq(customers, 0);
        assertEq(assize.suppliedBy(supplier).length, 1);
    }

    function test_F1_refusesTermsThatCannotWork() public {
        Assize.Terms memory t = terms(false);
        t.heldPercent = 4;
        _expectBadTerms(t, Assize.BadTerms.selector);
        t.heldPercent = 51;
        _expectBadTerms(t, Assize.BadTerms.selector);
        t = terms(false);
        t.minUnits = 0;
        _expectBadTerms(t, Assize.BadTerms.selector);
        t = terms(false);
        t.maxUnits = 0;
        _expectBadTerms(t, Assize.BadTerms.selector);
        t = terms(false);
        t.product = "";
        _expectBadTerms(t, Assize.BadTerms.selector);
        t = terms(false);
        t.endsAt = uint64(block.timestamp + t.shortestPeriod - 1);
        _expectBadTerms(t, Assize.EndsTooSoon.selector);
    }

    function _expectBadTerms(Assize.Terms memory t, bytes4 why) private {
        vm.expectRevert(why);
        assize.openAgreement(t, externalEuint32.wrap(0), "");
    }

    // ---------------------------------------------------------------- F2 invite a customer

    function test_F2_onlySupplierAndCustomerOpenThePrice() public {
        uint256 id = open(supplier);
        invite(id, supplier, quill, 352, false);
        invite(id, supplier, marlow, 410, true);
        Assize.Customer memory quills = assize.getCustomer(id, quill);
        Assize.Customer memory marlows = assize.getCustomer(id, marlow);

        assertEq(decrypt(quills.price, address(assize), "Corrin Devices"), 35_200);
        assertEq(decrypt(quills.price, address(assize), "Quill Freight"), 35_200);
        assertFalse(decrypt(quills.promised, address(assize), "Quill Freight"));
        assertTrue(decrypt(marlows.promised, address(assize), "City of Marlow"));

        _onlyTheseTwoCanOpen(quills, "City of Marlow");
        _onlyTheseTwoCanOpen(marlows, "Quill Freight");
    }

    /// @dev Neither an outsider, nor another customer of the same agreement, nor the public.
    function _onlyTheseTwoCanOpen(Assize.Customer memory c, string memory otherCustomer) private {
        string[2] memory strangers = ["outsider", otherCustomer];
        for (uint256 i; i < 2; ++i) {
            vm.expectRevert();
            this.openPrice(c.price, strangers[i]);
            vm.expectRevert();
            this.openAnswer(c.promised, strangers[i]);
        }
        vm.expectRevert();
        this.publicPrice(c.price);
        vm.expectRevert();
        this.publicAnswer(c.promised);
    }

    function publicPrice(euint32 v) external {
        decryptPublic(v);
    }

    function publicAnswer(ebool v) external {
        decryptPublic(v);
    }

    function test_F2_refusesStrangersAndRepeats() public {
        uint256 id = open(supplier);
        invite(id, supplier, marlow, 410, true);
        (externalEuint32 p, bytes memory proof) = encryptUint32(1, address(assize), outsider);

        vm.prank(outsider);
        vm.expectRevert(Assize.NotTheSupplier.selector);
        assize.changePrice(id, marlow, p, proof);

        vm.expectRevert(Assize.AlreadyCustomer.selector);
        this.inviteExternally(id, marlow);

        vm.warp(block.timestamp + 91 days);
        vm.expectRevert(Assize.AgreementEnded.selector);
        this.inviteExternally(id, quill);
    }

    function inviteExternally(uint256 id, address who) external {
        invite(id, supplier, who, 400, true);
    }

    function openPrice(euint32 v, string memory who) external {
        decrypt(v, address(assize), who);
    }

    function openMoney(euint64 v, string memory who) external {
        decrypt(v, address(assize), who);
    }

    function openAnswer(ebool v, string memory who) external {
        decrypt(v, address(assize), who);
    }

    // ---------------------------------------------------------------- F3 and F4 order, pay, hold back

    function test_F3_F4_paysExactlyAndHoldsBackTheShare() public {
        uint256 id = open(supplier);
        invite(id, supplier, marlow, 410, true);
        ready(marlow, 100_000);
        order(id, marlow, 40);

        assertEq(balance(marlow), (100_000 - 16_400) * DOLLAR);
        assertEq(balance(supplier), 13_120 * DOLLAR);
        assertEq(balance(address(assize)), 3_280 * DOLLAR);

        Assize.Order memory o = assize.getOrder(id, 1, marlow);
        assertEq(decrypt(o.units, address(assize), "City of Marlow"), 40);
        assertEq(decrypt(o.held, address(assize), "City of Marlow"), 3_280 * DOLLAR);
        assertEq(decrypt(o.units, address(assize), "Corrin Devices"), 40);
        assertTrue(decrypt(o.lastPaid, address(assize), "City of Marlow"));
        vm.expectRevert();
        this.openPrice(o.units, "outsider");
        vm.expectRevert();
        this.openMoney(o.held, "outsider");
        vm.expectRevert();
        this.publicPrice(o.units);
        vm.expectRevert();
        this.publicAmount(o.held);
        vm.expectRevert();
        this.publicAnswer(o.lastPaid);
    }

    function test_F4_tooFewDollarsMovesNothingAndIsNotASale() public {
        uint256 id = open(supplier);
        invite(id, supplier, marlow, 410, true);
        invite(id, supplier, quill, 352, false);
        ready(marlow, 100_000);
        ready(quill, 100); // can't pay for even one
        order(id, marlow, 40);
        order(id, quill, 50);

        assertEq(balance(quill), 100 * DOLLAR);
        Assize.Order memory o = assize.getOrder(id, 1, quill);
        assertFalse(decrypt(o.lastPaid, address(assize), "Quill Freight"));
        assertEq(plaintextOf(o.units), 0);
        assertEq(plaintextOf(o.held), 0);

        close(id);
        assertEq(refundOf(id, 1, marlow), 0, "an unpaid $352 must not count as the lowest price");
        assertTrue(inFull(id, 1, marlow));
    }

    function test_F4_zeroUnitsAndUnitsOutsideTheBandAreNotSales() public {
        uint256 id = open(supplier);
        invite(id, supplier, marlow, 410, true);
        invite(id, supplier, quill, 1, false);
        ready(marlow, 100_000);
        ready(quill, 100_000);
        order(id, marlow, 40);
        order(id, quill, 0);
        assertFalse(plaintextOf(assize.getOrder(id, 1, quill).lastPaid));
        order(id, quill, 100); // the band ends at 99
        assertFalse(plaintextOf(assize.getOrder(id, 1, quill).lastPaid));
        assertEq(balance(quill), 100_000 * DOLLAR);
        close(id);
        assertEq(refundOf(id, 1, marlow), 0);
    }

    function test_F4_laterOrdersAddUnitsAndAFailedOneKeepsTheRest() public {
        uint256 id = open(supplier);
        invite(id, supplier, marlow, 410, true);
        ready(marlow, 20_500); // enough for 50 tablets
        order(id, marlow, 30);
        order(id, marlow, 20);
        order(id, marlow, 1);
        Assize.Order memory o = assize.getOrder(id, 1, marlow);
        assertEq(plaintextOf(o.units), 50);
        assertEq(plaintextOf(o.held), 4_100 * DOLLAR);
        assertFalse(plaintextOf(o.lastPaid));
        assertEq(balance(marlow), 0);
    }

    function test_F4_unitsInOnePeriodStayWithin16Bits() public {
        Assize.Terms memory t = terms(false);
        t.maxUnits = type(uint16).max;
        uint256 id = open(supplier, t);
        inviteCents(id, supplier, marlow, 1, true);
        ready(marlow, 100_000);
        order(id, marlow, 65_535);
        order(id, marlow, 1);
        assertEq(plaintextOf(assize.getOrder(id, 1, marlow).units), 65_535);
        assertFalse(plaintextOf(assize.getOrder(id, 1, marlow).lastPaid));
        assertEq(balance(marlow), 100_000 * DOLLAR - 65_535 * 10_000);
    }

    function test_F4_theHighestPriceAndSizeDoNotOverflow() public {
        Assize.Terms memory t = terms(false);
        t.maxUnits = type(uint16).max;
        t.heldPercent = 50;
        uint256 id = open(supplier, t);
        uint32 top = type(uint32).max - 1;
        inviteCents(id, supplier, marlow, top, true);
        inviteCents(id, supplier, quill, 0, false);
        uint64 due = uint64(top) * 65_535 * 10_000;
        dollars.mint(marlow, due);
        ready(marlow, 0);
        ready(quill, 1);
        order(id, marlow, 65_535);
        order(id, quill, 1);
        assertEq(balance(marlow), 0);
        close(id);
        assertEq(refundOf(id, 1, marlow), due / 2);
        assertFalse(inFull(id, 1, marlow));
    }

    function test_F4_revertsIfThePriceChangedSinceTheCustomerLooked() public {
        uint256 id = open(supplier);
        invite(id, supplier, marlow, 410, true);
        ready(marlow, 100_000);
        bytes32 seen = euint32.unwrap(assize.priceInForce(id, marlow));
        changePrice(id, supplier, marlow, 499);
        (externalEuint16 units, bytes memory proof) = encryptUint16(40, address(assize), marlow);
        vm.prank(marlow);
        vm.expectRevert(Assize.PriceHasChanged.selector);
        assize.order(id, seen, units, proof);
    }

    function test_F4_refusesWithoutPermissionMembershipOrTime() public {
        uint256 id = open(supplier);
        invite(id, supplier, marlow, 410, true);
        (externalEuint16 units, bytes memory proof) = encryptUint16(40, address(assize), marlow);
        bytes32 seen = euint32.unwrap(assize.priceInForce(id, marlow));

        vm.prank(marlow);
        vm.expectRevert(Assize.NotAllowedToCollectPayments.selector);
        assize.order(id, seen, units, proof);

        vm.prank(outsider);
        vm.expectRevert(Assize.NotACustomer.selector);
        assize.order(id, seen, units, proof);

        vm.warp(block.timestamp + 91 days);
        vm.prank(marlow);
        vm.expectRevert(Assize.AgreementEnded.selector);
        assize.order(id, seen, units, proof);
    }

    function test_F2_aPriceChangeAfterAnOrderWaitsForTheNextPeriod() public {
        uint256 id = open(supplier);
        invite(id, supplier, marlow, 410, true);
        ready(marlow, 100_000);
        order(id, marlow, 10);
        changePrice(id, supplier, marlow, 300);
        order(id, marlow, 10);
        assertEq(balance(marlow), (100_000 - 8_200) * DOLLAR, "both orders at $410");
        close(id);
        order(id, marlow, 10);
        assertEq(balance(marlow), (100_000 - 8_200 - 3_000) * DOLLAR, "the next period at $300");
    }

    // ---------------------------------------------------------------- F5 close and refund

    function test_F5_theStoryPaysFourAgenciesBack() public {
        uint256 id = story();
        uint256 marlowBefore = balance(marlow);
        close(id);

        assertEq(refundOf(id, 1, marlow), 2_320 * DOLLAR);
        assertEq(refundOf(id, 1, tarn), 1_250 * DOLLAR);
        assertEq(refundOf(id, 1, elsin), 2_580 * DOLLAR);
        assertEq(refundOf(id, 1, ashby), 360 * DOLLAR);
        assertEq(refundOf(id, 1, quill), 0);
        assertEq(balance(marlow) - marlowBefore, 2_320 * DOLLAR);
        assertEq(balance(address(assize)), 0, "everything held was refunded or released");
        assertEq(balance(supplier), (16_400 + 10_050 + 23_700 + 3_880 + 17_600 - 6_510) * DOLLAR);

        Assize.PeriodView memory p = assize.getPeriod(id, 1);
        assertTrue(p.finished);
        assertTrue(decryptPublic(p.allPaidInFull));
        (Assize.Agreement memory a,) = assize.getAgreement(id);
        assertEq(a.currentPeriod, 2);
    }

    function test_F5_refundsStaySealedFromEveryoneElse() public {
        uint256 id = story();
        close(id);
        Assize.Order memory o = assize.getOrder(id, 1, marlow);
        assertEq(decrypt(o.refund, address(assize), "City of Marlow"), 2_320 * DOLLAR);
        assertTrue(decrypt(o.refundedInFull, address(assize), "City of Marlow"));
        vm.expectRevert();
        this.openMoney(o.refund, "outsider");
        vm.expectRevert();
        this.openMoney(o.refund, "Quill Freight");
        vm.expectRevert();
        this.openAnswer(o.refundedInFull, "Tarn County Schools");
        vm.expectRevert();
        this.publicAmount(o.refund);
        vm.expectRevert();
        this.publicAnswer(o.refundedInFull);
    }

    function publicAmount(euint64 v) external {
        decryptPublic(v);
    }

    /// @dev Same customers and events; only the hidden values differ. Nothing public may differ with them.
    function test_F5_aZeroRefundLooksLikeARealOne() public {
        (bytes32 owed, FhevmHCUMeter memory owedCost) = _shapeOfClosing(410, true, 352);
        (bytes32 alreadyLowest, FhevmHCUMeter memory lowestCost) = _shapeOfClosing(352, true, 352);
        (bytes32 notPromised, FhevmHCUMeter memory notPromisedCost) = _shapeOfClosing(410, false, 352);
        assertEq(owed, alreadyLowest);
        assertEq(owed, notPromised);
        assertEq(owedCost.transaction, lowestCost.transaction);
        assertEq(owedCost.transaction, notPromisedCost.transaction);
        assertEq(owedCost.maxHandle, lowestCost.maxHandle);
        assertEq(owedCost.maxHandle, notPromisedCost.maxHandle);
    }

    function _shapeOfClosing(uint32 price, bool promised, uint32 other)
        private
        returns (bytes32 shape, FhevmHCUMeter memory cost)
    {
        uint256 id = open(supplier);
        invite(id, supplier, marlow, price, promised);
        invite(id, supplier, quill, other, false);
        ready(marlow, 100_000);
        ready(quill, 100_000);
        order(id, marlow, 40);
        order(id, quill, 50);
        vm.recordLogs();
        resetHCU();
        close(id);
        cost = lastHCU();
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertGt(logs.length, 0);
        for (uint256 i; i < logs.length; ++i) {
            shape = keccak256(abi.encode(shape, logs[i].emitter, logs[i].topics[0], logs[i].data.length));
        }
    }

    function test_F5_twelveCustomersAreSettledOnceEach() public {
        uint256 id = open(supplier);
        address[] memory who = new address[](12);
        for (uint256 i; i < 12; ++i) {
            who[i] = makeAddr(string.concat("customer ", vm.toString(i)));
            invite(id, supplier, who[i], uint32(111 - i), true); // the last pays $100, the lowest
            ready(who[i], 10_000);
            resetHCU(); // each order is its own transaction on a real network
            order(id, who[i], 10);
        }
        resetHCU();
        close(id);
        assertEq(assize.getPeriod(id, 1).settled, 5);
        assertFalse(assize.getPeriod(id, 1).finished);
        resetHCU();
        assize.continueRefunds(id, 1);
        assertEq(assize.getPeriod(id, 1).settled, 10);
        resetHCU();
        assize.continueRefunds(id, 1);
        assertTrue(assize.getPeriod(id, 1).finished);

        for (uint256 i; i < 12; ++i) {
            assertEq(balance(who[i]), 9_000 * DOLLAR, "everyone ends up paying $100 each");
        }
        assertTrue(decryptPublic(assize.getPeriod(id, 1).allPaidInFull));
        assertEq(balance(address(assize)), 0);

        vm.expectRevert(Assize.NothingToContinue.selector);
        assize.continueRefunds(id, 1);
    }

    function test_F5_closingRules() public {
        uint256 id = open(supplier);
        vm.warp(block.timestamp + SHORTEST);
        vm.expectRevert(Assize.NothingToClose.selector);
        assize.closePeriod(id, 1);

        invite(id, supplier, marlow, 410, true);
        ready(marlow, 100_000);
        order(id, marlow, 1);
        assize.closePeriod(id, 1);

        // The second of two people closing at once, even when period 2 could already be closed.
        order(id, marlow, 1);
        vm.warp(block.timestamp + SHORTEST);
        vm.expectRevert(Assize.AlreadyClosed.selector);
        assize.closePeriod(id, 1);

        assize.closePeriod(id, 2);
        order(id, marlow, 1);
        vm.expectRevert(Assize.PeriodTooYoung.selector);
        assize.closePeriod(id, 3);
        vm.expectRevert(Assize.NothingToContinue.selector);
        assize.continueRefunds(id, 3);
    }

    function test_F5_ordersDuringRefundsCountTowardTheNextPeriod() public {
        uint256 id = open(supplier);
        address[] memory who = new address[](6);
        for (uint256 i; i < 6; ++i) {
            who[i] = makeAddr(string.concat("customer ", vm.toString(i)));
            invite(id, supplier, who[i], 200, true);
            ready(who[i], 10_000);
            resetHCU();
            order(id, who[i], 10);
        }
        resetHCU();
        close(id);
        invite(id, supplier, quill, 100, false);
        ready(quill, 10_000);
        order(id, quill, 10); // cheaper, but in period 2
        resetHCU();
        assize.continueRefunds(id, 1);
        for (uint256 i; i < 6; ++i) {
            assertEq(refundOf(id, 1, who[i]), 0);
        }
        assertEq(assize.orderedIn(id, 2).length, 1);
        assertEq(balance(address(assize)), 200 * DOLLAR, "only period 2's held share remains");
    }

    function test_F5_aFakeCustomerCannotTouchHeldMoney() public {
        uint256 id = open(supplier);
        invite(id, supplier, marlow, 410, true);
        invite(id, supplier, outsider, 0, true); // the supplier's own second wallet
        ready(marlow, 100_000);
        ready(outsider, 1);
        order(id, marlow, 40);
        order(id, outsider, 1);
        close(id);
        assertEq(refundOf(id, 1, marlow), 3_280 * DOLLAR, "Marlow gets its whole held share back");
        assertFalse(inFull(id, 1, marlow));
        assertEq(balance(outsider), 1 * DOLLAR, "the fake customer gains nothing");
    }

    function test_F5_oneBlockedCustomerDoesNotStopTheOthers() public {
        uint256 id = story();
        uint256 before = balance(tarn);
        dollars.setBlocked(tarn, true);
        close(id);
        assertEq(balance(marlow), (100_000 - 16_400 + 2_320) * DOLLAR);
        assertEq(balance(tarn), before);
        assertEq(plaintextOf(assize.undelivered(tarn)), 1_250 * DOLLAR);
        assertEq(balance(address(assize)), 1_250 * DOLLAR);

        vm.expectRevert(); // still blocked: the amount stays put
        assize.collect(tarn);

        dollars.setBlocked(tarn, false);
        assize.collect(tarn);
        assertEq(balance(tarn), before + 1_250 * DOLLAR);
        vm.expectRevert(Assize.NothingToCollect.selector);
        assize.collect(tarn);
    }

    // ---------------------------------------------------------------- F6 private result

    function test_F6_aCutDeeperThanTheHeldShareIsStillOwed() public {
        uint256 id = open(supplier);
        invite(id, supplier, marlow, 410, true);
        invite(id, supplier, quill, 205, false); // half price; the held share is 20%
        ready(marlow, 100_000);
        ready(quill, 100_000);
        order(id, marlow, 40);
        order(id, quill, 50);
        close(id);
        Assize.Order memory o = assize.getOrder(id, 1, marlow);
        assertEq(decrypt(o.refund, address(assize), "City of Marlow"), 3_280 * DOLLAR);
        assertFalse(decrypt(o.refundedInFull, address(assize), "City of Marlow"));
        assertFalse(decryptPublic(assize.getPeriod(id, 1).allPaidInFull));
    }

    // ---------------------------------------------------------------- F8 many suppliers and products

    function test_F8_closingOneAgreementLeavesTheOthersAlone() public {
        address halden = makeAddr("Halden Paper Supply");
        uint256[4] memory ids = [open(supplier), open(supplier), open(halden), open(halden)];
        address[2] memory by = [supplier, halden];
        ready(marlow, 100_000);
        for (uint256 i; i < 4; ++i) {
            invite(ids[i], by[i / 2], marlow, uint32(100 + i), true);
            resetHCU();
            order(ids[i], marlow, 10);
        }
        assertEq(assize.boughtBy(marlow).length, 4);
        assertEq(assize.suppliedBy(halden).length, 2);

        resetHCU();
        close(ids[1]);
        for (uint256 i; i < 4; ++i) {
            (Assize.Agreement memory a,) = assize.getAgreement(ids[i]);
            assertEq(a.currentPeriod, i == 1 ? 2 : 1);
        }
        assertEq(balance(address(assize)), (200 + 204 + 206) * DOLLAR, "the other held shares stay");
    }

    // ---------------------------------------------------------------- F9 join an agreement

    function test_F9_aJoinerIsRefundedDownToTheLowestPrice() public {
        uint256 id = openShared(supplier, 20_000);
        invite(id, supplier, quill, 170, false);
        ready(quill, 100_000);
        order(id, quill, 15);

        address judge = makeAddr("judge");
        ready(judge, 100_000);
        vm.prank(judge);
        assize.join(id);
        assertEq(decrypt(assize.priceInForce(id, judge), address(assize), "judge"), 20_000);
        order(id, judge, 10);
        close(id);
        assertEq(refundOf(id, 1, judge), 300 * DOLLAR);
        assertTrue(inFull(id, 1, judge));

        vm.prank(judge);
        vm.expectRevert(Assize.AlreadyCustomer.selector);
        assize.join(id);
    }

    function test_F9_inviteOnlyMeansInviteOnly() public {
        uint256 id = open(supplier);
        vm.prank(outsider);
        vm.expectRevert(Assize.NotOpenToJoin.selector);
        assize.join(id);
        vm.expectRevert(Assize.UnknownAgreement.selector);
        assize.join(99);
    }

    // ---------------------------------------------------------------- F11 inspector access

    /// @dev Access is granted on Zama's access contract by the agency itself; Assize has no say in it.
    function test_F11_anInspectorReadsOneAgencyUntilADate() public {
        uint256 id = story();
        close(id);
        address inspector = makeAddr("inspector");
        vm.prank(marlow);
        IACL(ZamaConfig.getCoprocessorConfig().ACLAddress)
            .delegateForUserDecryption(inspector, address(assize), uint64(block.timestamp + 30 days));
        euint64 marlows = assize.getOrder(id, 1, marlow).refund;
        euint64 tarns = assize.getOrder(id, 1, tarn).refund;
        assertEq(this.openAsInspector(marlows, marlow), 2_320 * DOLLAR);
        vm.expectRevert();
        this.openAsInspector(tarns, tarn);
        vm.expectRevert();
        this.openMoney(tarns, "inspector");

        vm.warp(block.timestamp + 31 days);
        vm.expectRevert();
        this.openAsInspector(marlows, marlow);
    }

    function openAsInspector(euint64 v, address agency) external returns (uint64) {
        address[] memory where = new address[](1);
        where[0] = address(assize);
        TransportKeypair memory keys = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit("inspector", keys, where, block.timestamp, 1 days, agency);
        return decrypt(v, address(assize), keys, permit);
    }

    // ---------------------------------------------------------------- randomized

    struct Buyer {
        address who;
        uint32 price;
        uint16 units;
        bool promised;
        uint64 funds;
        bool paid;
    }

    /// @dev Random prices, sizes, promises, budgets and held shares, checked against the same rules in plain
    ///      arithmetic. Proves for every order: refund + released = held, and nothing is left or missing.
    /// forge-config: default.fuzz.runs = 100
    function testFuzz_F3_F5_moneyAlwaysAddsUp(uint256 seed, uint8 count, uint8 percent) public {
        Assize.Terms memory t = terms(false);
        t.heldPercent = uint8(bound(percent, 5, 50));
        uint256 id = open(supplier, t);
        Buyer[] memory b = new Buyer[](bound(count, 1, 7));
        uint32 lowest = type(uint32).max;
        uint256 paidIn;

        for (uint256 i; i < b.length; ++i) {
            uint256 r = uint256(keccak256(abi.encode(seed, i)));
            b[i].who = makeAddr(string.concat("buyer ", vm.toString(i)));
            b[i].price = uint32(bound(r, 0, 100_000));
            b[i].units = uint16(bound(r >> 32, 0, 110)); // sometimes outside the band of 1 to 99
            b[i].promised = (r >> 64) & 1 == 1;
            b[i].funds = uint64(bound(r >> 72, 1, 100_000)) * DOLLAR;
            uint64 due = uint64(b[i].price) * b[i].units * 10_000;
            b[i].paid = b[i].units >= 1 && b[i].units <= 99 && b[i].funds >= due;

            inviteCents(id, supplier, b[i].who, b[i].price, b[i].promised);
            dollars.mint(b[i].who, b[i].funds);
            ready(b[i].who, 0);
            resetHCU();
            order(id, b[i].who, b[i].units);
            if (b[i].paid) {
                paidIn += due;
                if (b[i].price < lowest) lowest = b[i].price;
            }
            assertEq(balance(b[i].who), b[i].funds - (b[i].paid ? due : 0));
        }

        resetHCU();
        close(id);
        if (!assize.getPeriod(id, 1).finished) {
            resetHCU();
            assize.continueRefunds(id, 1);
        }

        uint256 refunds;
        bool everyone = true;
        for (uint256 i; i < b.length; ++i) {
            uint256 cents = b[i].paid ? uint256(b[i].price) * b[i].units : 0;
            uint256 held = cents * t.heldPercent * 100;
            uint256 owed = b[i].promised && b[i].paid ? uint256(b[i].price - lowest) * b[i].units * 10_000 : 0;
            uint256 refund = owed < held ? owed : held;
            assertEq(plaintextOf(assize.getOrder(id, 1, b[i].who).held), held);
            assertEq(refundOf(id, 1, b[i].who), refund);
            assertEq(inFull(id, 1, b[i].who), refund == owed);
            everyone = everyone && refund == owed;
            refunds += refund;
        }
        assertEq(balance(supplier), paidIn - refunds);
        assertEq(balance(address(assize)), 0);
        assertEq(decryptPublic(assize.getPeriod(id, 1).allPaidInFull), everyone);
    }
}
