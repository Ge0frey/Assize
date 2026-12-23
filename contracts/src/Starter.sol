// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface ITestDollars {
    function mint(address to, uint256 amount) external;
    function approve(address spender, uint256 amount) external returns (bool);
}

interface IConfidentialWrapper {
    /// @dev Returns an encrypted amount; typed as its raw reference, which Starter ignores.
    function wrap(address to, uint256 amount) external returns (bytes32);
    function underlying() external view returns (address);
}

/// @title Starter
/// @notice Gives any wallet 100,000 private test dollars in one transaction. Testnet only: they have no value.
contract Starter {
    uint256 public constant AMOUNT = 100_000e6;

    IConfidentialWrapper public immutable wrapper;
    ITestDollars public immutable testDollars;

    constructor(IConfidentialWrapper wrapper_) {
        wrapper = wrapper_;
        testDollars = ITestDollars(wrapper_.underlying());
    }

    /// @notice F10: creates public test dollars, then makes them private for the caller.
    function getTestDollars() external {
        testDollars.mint(address(this), AMOUNT);
        testDollars.approve(address(wrapper), AMOUNT);
        wrapper.wrap(msg.sender, AMOUNT);
    }
}
