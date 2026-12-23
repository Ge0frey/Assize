// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {
    FHE,
    ebool,
    euint16,
    euint32,
    euint64,
    externalEbool,
    externalEuint16,
    externalEuint32
} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IConfidentialToken} from "./interfaces/IConfidentialToken.sol";

/// @title Assize
/// @notice Pays customers back when a supplier breaks its lowest-price promise, without showing anyone's price.
///
/// Customers pay through this contract, so each payment is also a price record. A share of every payment is
/// held back. When a period closes, the contract finds the lowest price paid, refunds every customer that was
/// promised it out of that customer's own held share, and releases the rest to the supplier.
///
/// Prices, units, promises, refunds and answers stay encrypted throughout. No branch depends on them: every
/// customer runs through the same operations, so a zero refund looks like a real one.
///
/// Amounts: prices are whole US cents in 32 bits, units fit in 16 bits, and the token has 6 decimals. One cent
/// is 10,000 token units, so price x units x 10,000 stays below 2^62 and never overflows 64 bits.
contract Assize is ZamaMultiChainConfig {
    // ---------------------------------------------------------------- types

    /// @notice What everyone can read about an agreement.
    struct Terms {
        string product;
        string unit;
        uint16 minUnits;
        uint16 maxUnits;
        uint8 heldPercent;
        bool openToJoin;
        uint32 shortestPeriod; // seconds
        uint64 endsAt;
    }

    struct Agreement {
        address supplier;
        uint32 currentPeriod; // the first period is 1
        euint32 sharedPrice; // only set when openToJoin
        Terms terms;
    }

    enum Membership {
        None,
        Invited,
        Joined
    }

    struct Customer {
        Membership membership;
        euint32 price;
        ebool promised;
    }

    /// @dev One per customer per period. The price is saved at the first order; later orders add units.
    struct Order {
        bool exists;
        euint32 price;
        euint32 units; // paid units only, at most 65,535
        euint64 held;
        ebool lastPaid; // did the latest order go through?
        euint64 refund; // set when the period is settled
        ebool refundedInFull; // set when the period is settled
    }

    struct Period {
        uint64 openedAt;
        uint64 closedAt; // 0 while open
        uint32 settled; // customers settled so far
        bool finished;
        euint32 lowest;
        ebool allPaidInFull; // public once finished
        address[] customers; // everyone who ordered, paid or not
    }

    struct PeriodView {
        uint64 openedAt;
        uint64 closedAt;
        uint32 orders;
        uint32 settled;
        bool finished;
        ebool allPaidInFull;
    }

    // ---------------------------------------------------------------- constants

    uint8 public constant MIN_HELD_PERCENT = 5;
    uint8 public constant MAX_HELD_PERCENT = 50;

    /// @notice Refunds paid per transaction, set by Zama's compute limits.
    uint256 public constant REFUNDS_PER_TRANSACTION = 5;

    uint32 private constant NO_SALE = type(uint32).max;
    uint32 private constant MAX_UNITS_PER_PERIOD = type(uint16).max;
    uint64 private constant TOKEN_UNITS_PER_CENT = 10_000;

    IConfidentialToken public immutable token;

    // ---------------------------------------------------------------- storage

    uint256 public agreementCount;

    mapping(uint256 id => Agreement) private _agreements;
    mapping(uint256 id => address[]) private _customerList;
    mapping(uint256 id => mapping(address => Customer)) private _customers;
    mapping(uint256 id => mapping(uint256 period => Period)) private _periods;
    mapping(uint256 id => mapping(uint256 period => mapping(address => Order))) private _orders;
    mapping(address => uint256[]) private _suppliedBy;
    mapping(address => uint256[]) private _boughtBy;

    /// @dev Payments the token refused to deliver, kept here until `collect` succeeds.
    mapping(address => euint64) private _undelivered;

    // ---------------------------------------------------------------- events and errors

    event AgreementOpened(uint256 indexed id, address indexed supplier, string product);
    event CustomerAdded(uint256 indexed id, address indexed customer, bool joined);
    event PriceChanged(uint256 indexed id, address indexed customer);
    event OrderPlaced(uint256 indexed id, uint256 indexed period, address indexed customer);
    event PeriodClosed(uint256 indexed id, uint256 indexed period, address closedBy);
    event RefundsPaid(uint256 indexed id, uint256 indexed period, uint256 settled, uint256 total);
    event PeriodFinished(uint256 indexed id, uint256 indexed period);
    event PaymentUndelivered(address indexed to);

    error UnknownAgreement();
    error BadTerms();
    error EndsTooSoon();
    error AgreementEnded();
    error NotTheSupplier();
    error AlreadyCustomer();
    error NotACustomer();
    error NotOpenToJoin();
    error PriceHasChanged();
    error NotAllowedToCollectPayments();
    error AlreadyClosed();
    error PeriodTooYoung();
    error NothingToClose();
    error NothingToContinue();
    error NothingToCollect();

    constructor(IConfidentialToken token_) {
        token = token_;
    }

    // ---------------------------------------------------------------- F1: open an agreement

    /// @param sharedPrice the sealed price every joiner gets. Ignored unless `terms.openToJoin`.
    function openAgreement(Terms calldata terms, externalEuint32 sharedPrice, bytes calldata proof)
        external
        returns (uint256 id)
    {
        if (
            bytes(terms.product).length == 0 || bytes(terms.unit).length == 0 || terms.minUnits == 0
                || terms.maxUnits < terms.minUnits || terms.heldPercent < MIN_HELD_PERCENT
                || terms.heldPercent > MAX_HELD_PERCENT || terms.shortestPeriod == 0
        ) revert BadTerms();
        if (terms.endsAt < block.timestamp + terms.shortestPeriod) revert EndsTooSoon();

        id = ++agreementCount;
        Agreement storage a = _agreements[id];
        a.supplier = msg.sender;
        a.currentPeriod = 1;
        a.terms = terms;
        if (terms.openToJoin) {
            euint32 price = FHE.fromExternal(sharedPrice, proof);
            FHE.allowThis(price);
            FHE.allow(price, msg.sender);
            a.sharedPrice = price;
        }
        _periods[id][1].openedAt = uint64(block.timestamp);
        _suppliedBy[msg.sender].push(id);
        emit AgreementOpened(id, msg.sender, terms.product);
    }

    // ---------------------------------------------------------------- F2, F9: customers

    /// @notice Adds a customer at a sealed price. `promised` seals whether it was promised the lowest price.
    function invite(
        uint256 id,
        address customer,
        externalEuint32 sealedPrice,
        externalEbool sealedPromised,
        bytes calldata proof
    ) external {
        _requireSupplier(id);
        _addCustomer(
            id,
            customer,
            Membership.Invited,
            FHE.fromExternal(sealedPrice, proof),
            FHE.fromExternal(sealedPromised, proof)
        );
    }

    /// @notice Joins an open agreement at its shared price. Joiners are publicly known to be promised the lowest.
    function join(uint256 id) external {
        Agreement storage a = _existing(id);
        if (!a.terms.openToJoin) revert NotOpenToJoin();
        _addCustomer(id, msg.sender, Membership.Joined, a.sharedPrice, FHE.asEbool(true));
    }

    /// @notice Sets a new sealed price. A customer that already ordered this period keeps its price until the next.
    function changePrice(uint256 id, address customer, externalEuint32 sealedPrice, bytes calldata proof) external {
        _requireSupplier(id);
        Customer storage c = _customers[id][customer];
        if (c.membership == Membership.None) revert NotACustomer();
        c.price = _shared(FHE.fromExternal(sealedPrice, proof), customer, msg.sender);
        emit PriceChanged(id, customer);
    }

    function _addCustomer(uint256 id, address customer, Membership how, euint32 price, ebool promised) private {
        Agreement storage a = _agreements[id];
        if (block.timestamp > a.terms.endsAt) revert AgreementEnded();
        Customer storage c = _customers[id][customer];
        if (c.membership != Membership.None) revert AlreadyCustomer();
        c.membership = how;
        c.price = _shared(price, customer, a.supplier);
        c.promised = _shared(promised, customer, a.supplier);
        _customerList[id].push(customer);
        _boughtBy[customer].push(id);
        emit CustomerAdded(id, customer, how == Membership.Joined);
    }

    // ---------------------------------------------------------------- F3, F4: order and pay

    /// @notice Orders sealed `units` and pays price x units in one step.
    /// @param priceSeen the reference of the sealed price the customer agreed to (see `priceInForce`). If the
    ///        supplier changed the price since, the order reverts instead of charging a different amount.
    /// @dev An order outside the size band, or with too few test dollars, moves no money and isn't a sale.
    ///      Nothing public says so: only the customer and the supplier can open the result.
    function order(uint256 id, bytes32 priceSeen, externalEuint16 sealedUnits, bytes calldata proof) external {
        (uint256 n, Order storage o) = _openOrder(id, priceSeen);
        Terms storage terms = _agreements[id].terms;
        address supplier = _agreements[id].supplier;

        (euint32 units, ebool valid) = _checkUnits(FHE.fromExternal(sealedUnits, proof), o.units, terms);
        (euint64 paidCents, ebool paid) = _collectPayment(o.price, units, valid);
        _record(_periods[id][n], o, supplier, units, paid);

        // Split what was paid. One percent of a cent is 100 token units, so nothing is rounded.
        euint64 held = FHE.mul(paidCents, uint64(terms.heldPercent) * 100);
        o.held = _shared(FHE.add(o.held, held), msg.sender, supplier);
        _pay(supplier, FHE.mul(paidCents, uint64(100 - terms.heldPercent) * 100));
        emit OrderPlaced(id, n, msg.sender);
    }

    /// @dev Checks who, when and at what price, then finds or creates the caller's order for this period.
    function _openOrder(uint256 id, bytes32 priceSeen) private returns (uint256 n, Order storage o) {
        Agreement storage a = _existing(id);
        if (block.timestamp > a.terms.endsAt) revert AgreementEnded();
        if (_customers[id][msg.sender].membership == Membership.None) revert NotACustomer();
        if (!token.isOperator(msg.sender, address(this))) revert NotAllowedToCollectPayments();
        euint32 price = priceInForce(id, msg.sender);
        if (euint32.unwrap(price) != priceSeen) revert PriceHasChanged();

        n = a.currentPeriod;
        o = _orders[id][n][msg.sender];
        if (!o.exists) {
            o.exists = true;
            o.price = price;
            o.units = FHE.asEuint32(0);
            o.held = FHE.asEuint64(0);
            _periods[id][n].customers.push(msg.sender);
        }
    }

    /// @dev Collects exactly price x units from the caller. The token moves all of it or nothing.
    function _collectPayment(euint32 price, euint32 units, ebool valid)
        private
        returns (euint64 paidCents, ebool paid)
    {
        euint64 cents = FHE.mul(FHE.asEuint64(price), FHE.asEuint64(units));
        euint64 due = FHE.mul(cents, TOKEN_UNITS_PER_CENT);
        FHE.allowTransient(due, address(token));
        euint64 moved = token.confidentialTransferFrom(msg.sender, address(this), due);
        paid = FHE.and(valid, FHE.eq(moved, due));
        paidCents = FHE.select(paid, cents, FHE.asEuint64(0));
    }

    /// @dev Adds paid units to the order, and lets the price count toward the lowest only if it was paid.
    function _record(Period storage p, Order storage o, address supplier, euint32 units, ebool paid) private {
        euint32 counted = FHE.select(paid, units, FHE.asEuint32(0));
        o.units = _shared(FHE.add(o.units, counted), msg.sender, supplier);
        o.lastPaid = _shared(paid, msg.sender, supplier);

        euint32 sale = FHE.select(paid, o.price, FHE.asEuint32(NO_SALE));
        p.lowest = FHE.isInitialized(p.lowest) ? FHE.min(p.lowest, sale) : sale;
        FHE.allowThis(p.lowest);
    }

    /// @dev Units outside the band, or over the period's total, count as zero.
    function _checkUnits(euint16 asked, euint32 already, Terms storage terms)
        private
        returns (euint32 units, ebool valid)
    {
        valid = FHE.and(FHE.ge(asked, terms.minUnits), FHE.le(asked, terms.maxUnits));
        euint32 wide = FHE.asEuint32(asked);
        valid = FHE.and(valid, FHE.le(FHE.add(already, wide), MAX_UNITS_PER_PERIOD));
        units = FHE.select(valid, wide, FHE.asEuint32(0));
    }

    // ---------------------------------------------------------------- F5: close and refund

    /// @notice Closes `period` and pays the first refunds. Anyone can call it.
    /// @dev Naming the period means that of two people closing at once, the second gets `AlreadyClosed` and
    ///      can't close the next period by accident.
    function closePeriod(uint256 id, uint256 period) external {
        Agreement storage a = _existing(id);
        if (period != a.currentPeriod) revert AlreadyClosed();
        Period storage p = _periods[id][period];
        if (block.timestamp < p.openedAt + a.terms.shortestPeriod) revert PeriodTooYoung();
        if (p.customers.length == 0) revert NothingToClose();

        p.closedAt = uint64(block.timestamp);
        a.currentPeriod += 1;
        _periods[id][period + 1].openedAt = uint64(block.timestamp);
        emit PeriodClosed(id, period, msg.sender);
        _settleNext(id, period);
    }

    /// @notice Pays the next refunds of a closed period. Anyone can call it.
    function continueRefunds(uint256 id, uint256 period) external {
        Period storage p = _periods[id][period];
        if (p.closedAt == 0 || p.finished) revert NothingToContinue();
        _settleNext(id, period);
    }

    function _settleNext(uint256 id, uint256 n) private {
        Period storage p = _periods[id][n];
        uint256 total = p.customers.length;
        uint256 from = p.settled;
        uint256 to = from + REFUNDS_PER_TRANSACTION;
        if (to > total) to = total;
        p.settled = uint32(to);

        ebool allInFull = p.allPaidInFull;
        euint64 released;
        for (uint256 i = from; i < to; ++i) {
            address customer = p.customers[i];
            (euint64 rest, ebool inFull) =
                _refund(_orders[id][n][customer], _customers[id][customer].promised, p.lowest, customer);
            released = i == from ? rest : FHE.add(released, rest);
            allInFull = i == 0 ? inFull : FHE.and(allInFull, inFull);
        }
        FHE.allowThis(allInFull);
        p.allPaidInFull = allInFull;

        // One payment for the whole batch, so the supplier's side costs the same however many are refunded.
        _pay(_agreements[id].supplier, released);
        emit RefundsPaid(id, n, to, total);
        if (to == total) {
            p.finished = true;
            FHE.makePubliclyDecryptable(allInFull);
            emit PeriodFinished(id, n);
        }
    }

    /// @dev refund + rest = held, for every order. The same operations run whether or not anything is owed.
    ///      An unpaid order has zero units, which makes `owed` zero whatever the price difference wraps to.
    function _refund(Order storage o, ebool promised, euint32 lowest, address customer)
        private
        returns (euint64 rest, ebool inFull)
    {
        euint32 over = FHE.select(promised, FHE.sub(o.price, lowest), FHE.asEuint32(0));
        euint64 owedCents = FHE.mul(FHE.asEuint64(over), FHE.asEuint64(o.units));
        euint64 owed = FHE.mul(owedCents, TOKEN_UNITS_PER_CENT);
        inFull = FHE.le(owed, o.held);
        euint64 refund = FHE.select(inFull, owed, o.held);
        rest = FHE.sub(o.held, refund);

        FHE.allowThis(refund);
        FHE.allow(refund, customer);
        o.refund = refund;
        FHE.allowThis(inFull);
        FHE.allow(inFull, customer);
        o.refundedInFull = inFull;

        _pay(customer, refund);
    }

    // ---------------------------------------------------------------- payments

    /// @dev The token can refuse an address (denylist) or stop altogether (pause). Then the amount waits here,
    ///      so one blocked customer never holds up everyone else's refund.
    function _pay(address to, euint64 amount) private {
        FHE.allowTransient(amount, address(token));
        try token.confidentialTransfer(to, amount) returns (euint64) {}
        catch {
            euint64 waiting = _undelivered[to];
            waiting = FHE.isInitialized(waiting) ? FHE.add(waiting, amount) : amount;
            FHE.allowThis(waiting);
            FHE.allow(waiting, to);
            _undelivered[to] = waiting;
            emit PaymentUndelivered(to);
        }
    }

    /// @notice Sends a payment the token refused earlier. Anyone can call it for anyone.
    function collect(address to) external {
        euint64 waiting = _undelivered[to];
        if (!FHE.isInitialized(waiting)) revert NothingToCollect();
        _undelivered[to] = euint64.wrap(0);
        FHE.allowTransient(waiting, address(token));
        token.confidentialTransfer(to, waiting);
    }

    // ---------------------------------------------------------------- reading

    function getAgreement(uint256 id) external view returns (Agreement memory agreement, uint256 customerCount) {
        return (_existing(id), _customerList[id].length);
    }

    function getPeriod(uint256 id, uint256 n) external view returns (PeriodView memory) {
        Period storage p = _periods[id][n];
        return PeriodView(p.openedAt, p.closedAt, uint32(p.customers.length), p.settled, p.finished, p.allPaidInFull);
    }

    function getCustomer(uint256 id, address customer) external view returns (Customer memory) {
        return _customers[id][customer];
    }

    function getOrder(uint256 id, uint256 n, address customer) external view returns (Order memory) {
        return _orders[id][n][customer];
    }

    /// @notice The sealed price the customer's next order pays: this period's saved price, or its latest one.
    function priceInForce(uint256 id, address customer) public view returns (euint32) {
        Order storage o = _orders[id][_agreements[id].currentPeriod][customer];
        return o.exists ? o.price : _customers[id][customer].price;
    }

    function customersOf(uint256 id) external view returns (address[] memory) {
        return _customerList[id];
    }

    function orderedIn(uint256 id, uint256 n) external view returns (address[] memory) {
        return _periods[id][n].customers;
    }

    function suppliedBy(address supplier) external view returns (uint256[] memory) {
        return _suppliedBy[supplier];
    }

    function boughtBy(address customer) external view returns (uint256[] memory) {
        return _boughtBy[customer];
    }

    /// @notice A sealed payment the token refused to deliver, or zero.
    function undelivered(address to) external view returns (euint64) {
        return _undelivered[to];
    }

    // ---------------------------------------------------------------- helpers

    function _existing(uint256 id) private view returns (Agreement storage a) {
        a = _agreements[id];
        if (a.supplier == address(0)) revert UnknownAgreement();
    }

    function _requireSupplier(uint256 id) private view {
        if (_existing(id).supplier != msg.sender) revert NotTheSupplier();
    }

    /// @dev Lets the contract, the customer and the supplier use and open a sealed value. Nobody else can.
    function _shared(euint32 v, address customer, address supplier) private returns (euint32) {
        FHE.allowThis(v);
        FHE.allow(v, customer);
        FHE.allow(v, supplier);
        return v;
    }

    function _shared(euint64 v, address customer, address supplier) private returns (euint64) {
        FHE.allowThis(v);
        FHE.allow(v, customer);
        FHE.allow(v, supplier);
        return v;
    }

    function _shared(ebool v, address customer, address supplier) private returns (ebool) {
        FHE.allowThis(v);
        FHE.allow(v, customer);
        FHE.allow(v, supplier);
        return v;
    }
}
