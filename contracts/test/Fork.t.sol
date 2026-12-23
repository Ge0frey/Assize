// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {console} from "forge-std/console.sol";
import {euint32, euint64, externalEuint16, externalEuint32} from "encrypted-types/EncryptedTypes.sol";
import {EncryptedInput, TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {Assize} from "../src/Assize.sol";
import {Starter, IConfidentialWrapper} from "../src/Starter.sol";
import {IConfidentialToken} from "../src/interfaces/IConfidentialToken.sol";

interface IDeployedToken is IConfidentialToken {
    function setOperator(address operator, uint48 until) external;
    function confidentialBalanceOf(address account) external view returns (euint64);
    function confidentialTotalSupply() external view returns (euint64);
}

/// @notice The story against the real cUSDCMock, on a fork of BSC testnet.
///         Needs a network: run with `FORK=true forge test --match-contract ForkTest -vv`.
contract ForkTest is TestFhevm {
    address internal constant CUSDC_MOCK = 0xbD875FBC6048461f703691793049Da082CeF9e78;
    uint64 internal constant DOLLAR = 1e6;

    IDeployedToken internal token = IDeployedToken(CUSDC_MOCK);
    Assize internal assize;
    Starter internal starter;
    address internal supplier = makeAddr("Corrin Devices fork");

    function setUp() public override {
        super.setUp();
        if (!vm.envOr("FORK", false)) return;
        uint256 block_ = vm.envOr("FORK_BLOCK", uint256(0)); // pin a block to let Foundry cache the reads
        if (block_ == 0) fhevm.createSelectFork(getFhevmChain("bnb_smart_chain_testnet"));
        else fhevm.createSelectFork(getFhevmChain("bnb_smart_chain_testnet"), block_);
        // The token's total supply was encrypted before the fork, so its value has to be stated.
        forkUnknown(token.confidentialTotalSupply(), 1_000_000 * DOLLAR);
        assize = new Assize(token);
        starter = new Starter(IConfidentialWrapper(CUSDC_MOCK));
    }

    /// @dev The smallest real payment: Assize moves an amount it computed itself, and pays most of it onwards.
    function test_oneOrderWithTheRealToken() public {
        vm.skip(!vm.envOr("FORK", false));
        uint256 id = _open();
        address who = _customer(id, "Marlow fork", 41_000, true);
        _order(id, who, 40);

        assertEq(plaintextOf(token.confidentialBalanceOf(who)), (100_000 - 16_400) * DOLLAR);
        assertEq(plaintextOf(token.confidentialBalanceOf(supplier)), 13_120 * DOLLAR);
        assertEq(plaintextOf(token.confidentialBalanceOf(address(assize))), 3_280 * DOLLAR);
        assertTrue(plaintextOf(assize.getOrder(id, 1, who).lastPaid));
    }

    function test_theStoryWithTheRealToken() public {
        vm.skip(!vm.envOr("FORK", false));

        string[5] memory names = ["Marlow fork", "Tarn fork", "Elsin fork", "Ashby fork", "Quill fork"];
        uint32[5] memory price = [uint32(41_000), 40_200, 39_500, 38_800, 35_200];
        uint16[5] memory units = [uint16(40), 25, 60, 10, 50];
        uint64[5] memory refund = [uint64(2_320), 1_250, 2_580, 360, 0];

        uint256 id = _open();
        for (uint256 i; i < 5; ++i) {
            _order(id, _customer(id, names[i], price[i], i < 4), units[i]);
        }

        vm.warp(block.timestamp + 60);
        resetHCU();
        assize.closePeriod(id, 1);
        FhevmHCUMeter memory used = lastHCU();
        console.log("close with the real token (total, longest chain):", used.transaction, used.maxHandle);

        for (uint256 i; i < 5; ++i) {
            uint64 left = 100_000 - uint64(price[i]) / 100 * units[i] + refund[i];
            assertEq(plaintextOf(token.confidentialBalanceOf(makeAddr(names[i]))), left * DOLLAR);
        }
        assertEq(plaintextOf(token.confidentialBalanceOf(address(assize))), 0);
        assertTrue(decryptPublic(assize.getPeriod(id, 1).allPaidInFull));
    }

    function _open() private returns (uint256) {
        Assize.Terms memory t =
            Assize.Terms("Rugged tablet", "tablet", 1, 99, 20, false, 60, uint64(block.timestamp + 90 days));
        vm.prank(supplier);
        return assize.openAgreement(t, externalEuint32.wrap(0), "");
    }

    function _customer(uint256 id, string memory name, uint32 cents, bool promised) private returns (address who) {
        who = makeAddr(name);
        EncryptedInput memory e = encryptValues(tvUint32(cents), tvBool(promised), address(assize), supplier);
        vm.prank(supplier);
        assize.invite(id, who, e.externalEuint32At(0), e.externalEboolAt(1), e.inputProof());

        vm.startPrank(who);
        starter.getTestDollars();
        token.setOperator(address(assize), uint48(block.timestamp + 7 days));
        vm.stopPrank();
    }

    function _order(uint256 id, address who, uint16 units) private {
        (externalEuint16 sealedUnits, bytes memory proof) = encryptUint16(units, address(assize), who);
        bytes32 seen = euint32.unwrap(assize.priceInForce(id, who));
        vm.prank(who);
        assize.order(id, seen, sealedUnits, proof);
    }
}
