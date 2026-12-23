# Assize

Assize pays public agencies back when a supplier breaks its lowest-price promise, without showing anyone's price.

Public contracts often promise an agency the supplier's lowest price, then rely on the supplier to report when someone else pays less. With Assize, customers pay through a contract on BNB Smart Chain, so every payment is also a price record. The contract holds back a share of each payment. When a period closes it finds the lowest price paid, still encrypted, refunds every customer that was promised it, and releases the rest to the supplier. The public sees locks, and one yes or no.

**Built for** the BNB Chain Privacy Hackathon, Zama track · **Try it:** [assizeapp.vercel.app](https://assizeapp.vercel.app), live on BSC testnet

| On BSC testnet | |
|---|---|
| `Assize` contract | [0x79F77eB0…b5B6](https://testnet.bscscan.com/address/0x79F77eB00B0D45A8d1dB0A46eE68e072Aeb1b5B6), [source on Sourcify](https://repo.sourcify.dev/97/0x79F77eB00B0D45A8d1dB0A46eE68e072Aeb1b5B6) |
| A finished period, no wallet needed | [Agreement 2](https://assizeapp.vercel.app/agreement?id=2&period=1): five locked payments, four secret refunds, one public "Yes". [Its closing transaction](https://testnet.bscscan.com/tx/0x471b2b93f7de5f44dd714e29a85758b20a8db1c7bb847158d6c07b3ac5018ed8) |
| Try it with a wallet | [Get ready](https://assizeapp.vercel.app/ready), then join a practice agreement and get refunded. It needs a little [test BNB](https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/) |

## What works
| Part | Status | Proof |
|---|---|---|
| Open an agreement, invite customers at sealed prices, or let them join at a shared one | Works | `test_F1_*`, `test_F2_*`, `test_F9_*` in `contracts/test/Assize.t.sol` |
| Order a sealed number of units and pay in one transaction | Works | `test_F3_F4_paysExactlyAndHoldsBackTheShare`, `test_F4_*` |
| Close a period, find the lowest price, refund customers | Works | `test_F5_theStoryPaysFourAgenciesBack` |
| Tell a customer it is still owed when the held share isn't enough | Works | `test_F6_aCutDeeperThanTheHeldShareIsStillOwed` |
| Public register: terms, locks, and "all refunds paid in full" | Works | `web/e2e/states.spec.ts`, first test |
| Let an inspector read one agency's records until a date | Works | `test_F11_anInspectorReadsOneAgencyUntilADate`, `web/e2e/j4-inspector.spec.ts` |
| Private test dollars in one transaction | Works | `contracts/test/Starter.t.sol` |
| Orders and refunds with Zama's test dollar, cUSDCMock | Works on BSC testnet | The closing transaction above, `contracts/test/Fork.t.sol` |

**Not real:** the suppliers, agencies and companies are invented and run by us, and the app marks each one "Sample". Test dollars have no value. The landing page's five payments are an example, and say so. Practice agreements are prepared by us with real orders in them.

## Judging criteria
| Criterion | What we built | Where to look |
|---|---|---|
| **Use case:** show what becomes possible when financial data stays confidential | A lowest-price promise that enforces itself, although nobody shows a price. A [Texas technology contract](https://static.carahsoft.com/concrete/files/1817/7245/7481/DIR-CPO-6151_Contract.pdf) (section 4.2) makes this promise and relies on the supplier to report. In a [US Postal Service audit](https://www.uspsoig.gov/sites/default/files/reports/2023-01/SM-AR-17-002.pdf), 26 of 30 purchasing officers surveyed didn't ask for price data | `closePeriod` and `_refund` in `contracts/src/Assize.sol` |
| **Confidentiality design:** what stays encrypted and who can decrypt it | The table below. Customers with and without a refund run the same operations | `_shared` in `Assize.sol`, `test_F2_onlySupplierAndCustomerOpenThePrice`, `test_F5_aZeroRefundLooksLikeARealOne` |
| **Functionality:** the full application on BNB Smart Chain testnet | Every step from opening to refund, in the browser | The [live site](https://assizeapp.vercel.app). `web/e2e/j1-refund.spec.ts` passes against it with real encryption |
| **User experience:** make encrypted state straightforward to use | One signature opens everything that is yours. A refund arrives without being claimed. Locked values are drawn as stripes from their public reference | `web/src/lib/sealed.ts`, `web/e2e/j2-one-wallet.spec.ts` |
| **Mainnet readiness:** clean, tested, documented code and a clear path to production | Randomized money tests, measured compute, and a list of what's missing | `testFuzz_F3_F5_moneyAlwaysAddsUp`, `Compute.t.sol`, [Path to mainnet](#path-to-mainnet) |

## Who can open what
| Value | Supplier | That customer | Its inspector | Everyone else |
|---|---|---|---|---|
| Price, promise, order | Yes | Yes | Yes | No |
| Refund, and "in full" | Can work it out | Yes | Yes | No |
| Lowest price of the period | Knows it | Only through its own refund | Only through that refund | No |
| Every refund paid in full? | Yes or no | Yes or no | Yes or no | Yes or no |

**What anyone can still see:** wallet addresses and which agreement each is in, who joined rather than was invited, when orders happen, and the held share. A public "no" also says that someone paid much less than someone else. With only a few customers, a refund can hint at whose price was lowest, and the app warns about it.

## How it works
1. The supplier opens an agreement with public terms: product, order sizes, held share, shortest period and end date. It seals a price for each customer, and whether that customer was promised the lowest one.
2. A customer seals a number of units. The contract multiplies it by the sealed price and collects exactly that amount in encrypted test dollars. It passes 80% on and holds 20% (the share is set per agreement).
3. If the wallet can't pay, no money moves and the order isn't counted as a sale. Only the customer and the supplier can tell.
4. After the shortest period, anyone can close it. For each customer the contract computes `(price − lowest) × units`, capped at that customer's own held share, and sends it. It handles five customers per transaction, and anyone can send the next five.
5. The customer signs once to read its refund. The public gets one decrypted answer: were all refunds paid in full?

**Start here:** `contracts/src/Assize.sol` (all the rules), `contracts/test/Assize.t.sol` (what they guarantee), `web/src/lib/sealed.ts` (opening values), `web/src/lib/transaction.ts` (sealing and sending), `web/src/screens/Buy.tsx` (the customer's page).

## Code layout
| Folder | What's in it |
|---|---|
| `contracts/src` | `Assize.sol`, and `Starter.sol`, which hands out test dollars |
| `contracts/test` | Contract tests, compute measurements and the BSC testnet fork test |
| `web/src/screens` | One file per screen |
| `web/src/lib` | Reading the chain, sealing, opening, sending, formatting |
| `web/e2e` | Browser journeys with a test wallet |
| `scripts` | Deploying, the local chain, and the sample agreements |

Tags in test names and comments: F1 open, F2 invite, F3 hold back, F4 order and pay, F5 close and refund, F6 private result, F7 public register, F8 many agreements, F9 join, F10 test dollars, F11 inspector. J1 to J4 are the browser journeys, and SC1 to SC8 the screens.

## Tech stack
| Part | Technology | Where |
|---|---|---|
| Encrypted contracts | Zama FHEVM: `@fhevm/solidity` 0.14.9, Solidity 0.8.24 | `contracts/src/Assize.sol` |
| Private test dollar | Zama's cUSDCMock on BSC testnet | `contracts/script/Deploy.s.sol` |
| Contract tests | Foundry with `@fhevm/forge` 0.14.2 | `contracts/test` |
| Sealing and opening in the browser | `@zama-fhe/sdk` and `@zama-fhe/react-sdk` 3.10 | `web/src/lib` |
| Inspector access | Zama's decryption delegation | `web/src/components/InviteInspector.tsx` |
| Web app | Next.js 16 static export, React 19, wagmi, viem | `web` |

There is no server and no database: pages read the chain directly.

## Run it locally
### Prerequisites
Node 22 or newer and [Foundry](https://getfoundry.sh). Chrome is only needed for the browser tests. Tested on Linux with Node 23.11 and Foundry 1.8.1.

### Setup
```bash
cd contracts && npm ci && cd ../scripts && npm ci && cd ../web && npm ci && cd ..
cd scripts && npm run local        # terminal 1: a local chain with the contracts on it. Leave it running
```
```bash
cd scripts && CHAIN=local npm run practice -- 4 && CHAIN=local npm run story && CHAIN=local npm run others    # terminal 2: sample agreements
cd ../web && npm run dev           # then open http://localhost:3010
```
**On the local chain nothing is encrypted.** It uses Zama's development contracts, and every page says so. The rules, screens and transactions are the same as on testnet.

To use it by hand, add the network `http://127.0.0.1:8545` (chain 31337) to a browser wallet. The browser tests bring their own wallet.

## Tests
```bash
cd contracts && forge test                          # rules, privacy and compute
cd contracts && FORK=true forge test --match-contract Fork   # the same story against the real token on BSC testnet
cd web && npm run e2e                               # browser journeys. Needs the local chain and the app running
```
`CHAIN=bsc-testnet E2E_URL=<site> npx playwright test j1` runs a journey on the live site. It needs the two keys below and spends test BNB.

The randomized test runs whole periods with random prices, units and held shares, and checks that refund plus release always equals what was held.

## Environment variables
None are needed to run it locally. To deploy or seed BSC testnet, copy `.env.example` to `.env`. It explains each one.

| Variable | For | Where to get it |
|---|---|---|
| `DEPLOYER_KEY` | Deploying, and funding the sample wallets | Any new testnet key with [test BNB](https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/) |
| `SAMPLE_WALLETS_SEED` | The sample organizations' wallets | Any new 12-word phrase |

`scripts/deploy.mjs` deploys to BSC testnet and publishes the source on Sourcify. It refuses any other chain.

## Demo
1. The supplier invites Quill Freight at a secret $352. Four agencies have already paid $388 to $410.
2. Quill Freight pays for 50 tablets.
3. A phone with no wallet opens the public page: five locks and no price.
4. Anyone closes the period. City of Marlow's open page changes by itself and shows $2,320 back.
5. The public page says every refund was paid in full.

**Reset:** `npm run story` in `scripts` opens a fresh agreement at step 1.

## Path to mainnet
- **Compute fits.** An order uses 4.1M of Zama's 20M units per transaction, and closing with five refunds 11.8M. The longest chain is 2.8M of 5M (`forge test --match-contract Compute -vv`).
- **An audit** of `Assize.sol`. None has been done.
- **A private dollar on BNB Smart Chain mainnet.** Zama's list of mainnet tokens didn't include one when we checked in December 2026.
- **A buyer that requires it.** Suppliers have little reason to volunteer, so the agency's contract has to ask for it.

## Credits and licenses
MIT, see `LICENSE`. Fonts: Chivo and Chivo Mono, SIL Open Font License. Built on Zama's FHEVM, OpenZeppelin-based test tokens by Zama, Next.js, wagmi and viem, under their own licenses.
