// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {Assize} from "../src/Assize.sol";
import {Starter, IConfidentialWrapper} from "../src/Starter.sol";
import {IConfidentialToken} from "../src/interfaces/IConfidentialToken.sol";
import {LocalDollars} from "../test/utils/LocalDollars.sol";

/// @notice Deploys Assize and Starter to BSC testnet, or to a local node with a local token.
///         The key comes from DEPLOYER_KEY. Mainnet is refused.
contract Deploy is Script {
    address internal constant CUSDC_MOCK = 0xbD875FBC6048461f703691793049Da082CeF9e78;

    error UnsupportedChain(uint256 chainId);

    function run() external {
        if (block.chainid != 97 && block.chainid != 31337) revert UnsupportedChain(block.chainid);

        vm.startBroadcast(vm.envUint("DEPLOYER_KEY"));
        address token = block.chainid == 97 ? CUSDC_MOCK : address(new LocalDollars());
        Assize assize = new Assize(IConfidentialToken(token));
        Starter starter = new Starter(IConfidentialWrapper(token));
        vm.stopBroadcast();

        console.log("token  ", token);
        console.log("assize ", address(assize));
        console.log("starter", address(starter));
        console.log("block  ", block.number);
    }
}
