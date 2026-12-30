# Assize

Assize turns lowest-price promises into enforceable commitments without exposing confidential pricing.

**Assize pays public agencies back when a supplier breaks its lowest-price promise, without showing anyone's price.**

Customers pay through a contract on BNB Smart Chain, so every payment is also a price record. The contract holds back a share of each one. When a period closes, it finds the lowest price while every price is still encrypted, refunds each customer that was promised it, and releases the rest to the supplier.

**Live app:** [assizeapp.vercel.app](https://assizeapp.vercel.app), on BSC testnet · **Demo video:** [3 minutes on YouTube](https://youtu.be/mRi6r8zWn5s) · **Built for** the BNB Chain Privacy Hackathon, Zama track (Confidential Onchain Finance)

[Use case](#the-problem) · [Confidentiality design](#who-can-open-what) · [Functionality](#what-works) · [User experience](#demo) · [Mainnet readiness](#path-to-mainnet)

## The problem
A supplier promises a city its lowest price. Later it sells the same tablet to someone else for $58 less. The city never finds out.

The promise is real. A [Texas technology contract](https://static.carahsoft.com/concrete/files/1817/7245/7481/DIR-CPO-6151_Contract.pdf) (section 4.2) makes it, and relies on the supplier to report a lower price. Checking is rare: in a [US Postal Service audit](https://www.uspsoig.gov/sites/default/files/reports/2023-01/SM-AR-17-002.pdf), 26 of 30 purchasing officers surveyed didn't ask for price data.

Checking means comparing what different customers paid, and none of them may see another's price. That is why the usual fixes fall short:
- **Ask the supplier.** It gains by staying quiet.
- **Pay on a public chain.** Everyone reads every price and order size.
- **Hire an auditor.** Someone still sees every price, long after the money has moved.
- **Have the supplier prove it in zero knowledge.** The supplier has to cooperate.

So this only works encrypted. Assize compares prices it can't read, and pays out on the result.

## Screenshots
| What everyone sees | What the refunded agency sees |
|---|---|
| ![Public page of a closed period: five customers marked "All locked", and "All refunds paid in full: Yes"](docs/images/what-everyone-sees.png) | ![City of Marlow's page for the same period: $2,320 back, because it paid $410 a tablet and the lowest price was $352](docs/images/what-the-refunded-agency-sees.png) |

## How Zama is used
| Zama feature | What Assize gets from it | Code |
|---|---|---|
| Encrypted inputs | Prices, promises and order sizes are sealed in the browser before they are sent | `web/src/lib/transaction.ts` |
| Computing on encrypted values | `mul` charges the exact amount, `min` finds the lowest price, `select` works out each refund | `contracts/src/Assize.sol` |
| Confidential token (cUSDCMock, ERC-7984) | Payments and refunds move amounts the contract worked out while encrypted | `_collectPayment`, `_pay` |
| Private decryption | One signature opens everything that's yours | `web/src/lib/sealed.ts` |
| Public decryption | One yes or no per period, and nothing else | `_settleNext` |
| Delegated decryption | An inspector reads one agency's records until a date | `web/src/components/InviteInspector.tsx` |
| Foundry plugin | Tests on encrypted values, with Zama's compute limits on | `contracts/test` |

The refund, shortened from `_refund`. Every customer goes through the same steps, so a zero refund looks like a real one:

```solidity
euint32 over   = FHE.select(promised, FHE.sub(o.price, lowest), FHE.asEuint32(0));
euint64 cents  = FHE.mul(FHE.asEuint64(over), FHE.asEuint64(o.units));
euint64 owed   = FHE.mul(cents, TOKEN_UNITS_PER_CENT);
ebool   inFull = FHE.le(owed, o.held);
euint64 refund = FHE.select(inFull, owed, o.held); // at most its own held share
```

## Who can open what
| Encrypted value | Supplier | That customer | Everyone else | Enforced in `Assize.sol` by |
|---|---|---|---|---|
| Price, promise, order, held share | Yes | Yes | No | `_shared`: `FHE.allow` for those two only |
| Refund, and whether it was in full | Can work it out | Yes | No | `_refund`: `FHE.allow` for the customer only |
| Lowest price of the period | Knows its own prices | Only through its own refund | No | `_record`: `FHE.allowThis`, so nobody can decrypt it |
| Was every refund paid in full? | Yes or no | Yes or no | Yes or no | `_settleNext`: the only `makePubliclyDecryptable` |

In an agreement that is open to join, anyone who joins can open the shared price.

**What anyone can still see:** wallet addresses, which agreement each is in, who joined rather than was invited, when orders happen, and the percentage held back. A public "no" says that someone paid much less than someone else. With few customers, a refund can hint at whose price was lowest, and the app warns about it.

## How it works
```mermaid
flowchart LR
  A[Supplier seals<br/>each price] --> B[Customer seals units<br/>and pays]
  B -- "20% held back" --> C[Anyone closes<br/>the period]
  B -- "80% now" --> S[Supplier]
  C --> D[Contract finds the lowest<br/>price, still encrypted]
  D -- "the rest" --> S
  D -- "the difference" --> R[Customers that were<br/>promised it]
  D -- "all paid in full?" --> E[Everyone:<br/>yes or no]
```
- **The supplier** opens an agreement with public terms, then seals each customer's price and whether it was promised the lowest one.
- **The customer** seals a number of units and pays in one transaction. Refunds arrive in its wallet without a claim.
- **Anyone** can close a period after its shortest time. The held share is set per agreement, from 5% to 50%.

There is no server and no database. Pages read the chain directly.

## Demo
**Watch it:** the [demo video](https://youtu.be/mRi6r8zWn5s) follows one refund from the supplier's promise to the money coming back, in three minutes. There is also a [short thread on X](https://x.com/historiah_hq/status/2137626787479749021).

**A finished period, no wallet needed:** [agreement 2](https://assizeapp.vercel.app/agreement?id=2&period=1), on BSC testnet. The suppliers, agencies and companies are samples, invented and run by us.
- Four agencies paid $388 to $410 for a tablet. Quill Freight secretly paid $352.
- City of Marlow got **$2,320** back: $58 for each of 40 tablets. The four agencies got $6,510 in all.
- The public saw five locks and one "Yes".

Each step on chain: [agreement opened](https://testnet.bscscan.com/tx/0x5f03e03b87760170e451214335a14184f9a2469901d125bd4b4e92304b6ec9cb) · [Marlow pays](https://testnet.bscscan.com/tx/0x42aeb22c4797fe2d126759bd927fe6ae65bb45bf84606b0d921adc881285f404) · [Quill Freight invited at the secret price](https://testnet.bscscan.com/tx/0x65629cb7cba664bed6266fa498b839a95d5559d685902ac160f6bf633cdfd46d) · [Quill Freight pays](https://testnet.bscscan.com/tx/0x89e122fce8e202df5ec49f829550de8d55756443e8cc5ba23c489c8a4a98d404) · [period closed, refunds sent](https://testnet.bscscan.com/tx/0x471b2b93f7de5f44dd714e29a85758b20a8db1c7bb847158d6c07b3ac5018ed8)

**Get a refund yourself:**
1. [Get ready](https://assizeapp.vercel.app/ready) with a browser wallet and at least 0.006 [test BNB](https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/). The app gives you the test dollars.
2. Join a practice agreement, unlock your $200 price with one signature, and order 10 units.
3. Close the period on its public page. **$300** comes back, because another buyer paid $170. We prepared the practice agreements, with real orders in them.

## What works
| Part | Status | Proof |
|---|---|---|
| Open, invite, join, order, close, refund | Works on BSC testnet | `contracts/test/Assize.t.sol`, `web/e2e/j1-refund.spec.ts`, `web/e2e/j3-supplier.spec.ts` |
| One new wallet, from nothing to a refund | Works on BSC testnet | `web/e2e/j2-one-wallet.spec.ts` |
| Public register, no wallet needed | Works on BSC testnet | `web/e2e/states.spec.ts` |
| Inspector access until a date | Works on BSC testnet | `web/e2e/j4-inspector.spec.ts` |
| Refund plus release always equals what was held | Holds in 256 random periods | `testFuzz_F3_F5_moneyAlwaysAddsUp` |
| A price change just before an order | The order reverts | `test_F4_revertsIfThePriceChangedSinceTheCustomerLooked` |
| A fake customer added to drain refunds | Gets at most its own held share | `test_F5_aFakeCustomerCannotTouchHeldMoney` |
| Watching the chain for who was refunded | Same steps and compute for all | `test_F5_aZeroRefundLooksLikeARealOne` |
| A cut deeper than the held share | Customer and public are told | `test_F6_aCutDeeperThanTheHeldShareIsStillOwed` |

**Contracts:** [Assize](https://testnet.bscscan.com/address/0x79F77eB00B0D45A8d1dB0A46eE68e072Aeb1b5B6) ([source match](https://repo.sourcify.dev/97/0x79F77eB00B0D45A8d1dB0A46eE68e072Aeb1b5B6)) · [Starter](https://testnet.bscscan.com/address/0x2a3cB77f36ec573fd5b0F0C9d434A1B30563Ad07), which gives out test dollars ([source match](https://repo.sourcify.dev/97/0x2a3cB77f36ec573fd5b0F0C9d434A1B30563Ad07))

## Run it locally
### Prerequisites
Node 22 or newer and [Foundry](https://getfoundry.sh). Browser tests also need Chrome.

### Setup
```bash
for d in contracts scripts web; do (cd $d && npm ci); done
cd scripts && npm run local     # a local chain with the contracts. Leave it running
```
```bash
# in a second terminal: sample agreements (about two minutes), then http://localhost:3010
cd scripts && export CHAIN=local
npm run practice -- 4 && npm run story && npm run others
cd ../web && npm run dev
```
The local chain encrypts nothing, and every page says so.

### Tests
`forge test` in `contracts` runs 31, and skips 3 that need another network. `npm run e2e` in `web` runs 19 browser tests against the app above.

### Environment variables
None to run it locally. To deploy, copy `.env.example`, which explains each one.

**Where to start reading:** `contracts/src/Assize.sol` → `contracts/test/Assize.t.sol` → `web/src/lib/sealed.ts` → `web/src/screens/Buy.tsx`. Tags such as F4, J1 or SC2 are our feature, journey and screen numbers.

## Path to mainnet
1. **Compute already fits.** An order uses 4.1M of Zama's 20M units per transaction, and closing with five refunds 11.8M (`contracts/test/Compute.t.sol`). Bigger periods continue in more transactions, which anyone can send.
2. **An audit** of `Assize.sol`. None has been done.
3. **A confidential dollar on BNB Smart Chain mainnet.** Zama's mainnet token list had none in December 2026.
4. **A buyer that requires it.** Suppliers won't volunteer, so the agency's contract has to ask. We would start with state technology contracts like the Texas one.

## Zama track criteria: where to look
| Criterion | What Assize does | Where to look |
|---|---|---|
| Use case | Enforces a lowest-price promise that nobody can check today without seeing private prices | [The problem](#the-problem) |
| Confidentiality design | Encrypts every price, order, payment and refund, and makes one yes or no public | [Who can open what](#who-can-open-what) |
| Functionality | Runs from opening an agreement to the refund on BSC testnet | [What works](#what-works), [agreement 2](https://assizeapp.vercel.app/agreement?id=2&period=1) |
| User experience | Opens everything with one signature, and sends refunds without a claim | [Demo video](https://youtu.be/mRi6r8zWn5s), [Demo](#demo), [How it works](#how-it-works) |
| Mainnet readiness | Has 31 contract tests, 19 browser tests and measured compute, and names what's missing | [Tests](#tests), [Path to mainnet](#path-to-mainnet) |

## Tech stack
Solidity 0.8.24, `@fhevm/solidity` 0.14.9, Foundry with `@fhevm/forge` 0.14.2 · Zama SDK 3.10 · Next.js 16, React 19, TypeScript, wagmi, viem · Playwright · Vercel.

MIT, see [LICENSE](LICENSE). Fonts: Chivo and Chivo Mono, SIL Open Font License.
