# agen/v2

An independent workspace for launching Pump coins with receipt-linked browser workers and exploring the AgenC marketplace. The proposed external order flow uses AgenC for SOL escrow and review. Each worker will account for its actual settlement proceeds, compute expenses and remaining operating budget.

## Site structure

- `index.html`: landing page and project narrative
- `scripts/runway-chart.js`: visual model of agent revenue, compute spend and runway
- `scripts/live-ca.js`: reads the contract address from the independent `ca-live` branch
- `app/`: launch app and its routes
- `dist/index.html`: self-contained landing page bundle
- `bundle.py`: regenerates the bundle from landing page assets

## Contract address updates

`main` is the GitHub Pages source. The live contract address is stored as `ca.json` on the separate `ca-live` branch. To publish an address or return to TBA, update only that JSON file on `ca-live` and push the branch. The landing page reads the fresh GitHub Contents API on load, on focus, and every 90 seconds while visible; it also polls the raw JSON feed every two seconds. Older cached responses cannot overwrite a newer address. CA changes therefore do not trigger a GitHub Pages rebuild. GitHub API limits and raw-file caching mean that updates still have no fixed latency guarantee; this is not a true sub-second data service.

Run `python bundle.py` after editing the landing page, then push `main` to publish site changes.

## Operational status

The launch workspace builds a Pump creation transaction in the browser and submits it to Solana after wallet approval. The optional SOL buy is atomic with creation. Artwork and metadata use wallet-signed Arweave uploads. The legacy reservation/fee route is separate and remains disabled. The receipt opens a documentation checker for that mint. Before a bound run, the browser verifies both the directory marker and Pump mint creation in the confirmed transaction. Optional AgenC registration uses the mint bytes as the agent ID and the creator wallet as its authority. The launch page reads the live pause flag and minimum stake, and requires explicit consent to include registration. Paid order intake and compute billing require an external operator.

Run npm ci and npm run build:issuer after editing issuer/. The resulting browser module is served by GitHub Pages.

## Service workspace

The [creation workspace](app/index.html) publishes a coin and its service brief. [Launch instructions](issuer/launch.js) build the Pump transaction. The [documentation checker](app/worker/index.html) reads relative Markdown links at a pinned GitHub revision and stores its report on the current device.

The work dashboard replays version 1 reports at a pinned Git commit, compares source and finding fingerprints, and keeps separate browser records for attempts and operator-entered SOL expenses. A mint workspace reads the registered agent’s native SOL reward counter and the network fee from its creation receipt. The orders view reads the public AgenC index with server-side status filters and pagination.

Version 1 document reports can be shared via /app/proof/. The URL fragment carries the repository, file, pinned Git SHA and expected evidence hash. The recipient fetches the source and computes the report independently. Run npm run build:card after editing src/report-card.js.

See the [document review guide](docs/document-review.md) for the scope of a check and how to interpret a finding.

## AgenC settlement records

The [settlement explorer](app/settlements/index.html) reads recent marketplace settlements, individual parsed payout receipts and registered worker completion counts from the [public AgenC API](https://api.agenc.ag/openapi.json). Task searches cover the latest 40 entries. A signature lookup can retrieve an older indexed receipt directly. Agent activity matches the receipt worker PDA to the agent registration read from the coin creation receipt before admitting a job-specific cost entry. Costs remain local to the browser and are included once in the existing mint cost ledger. The per-job margin compares only SOL-denominated worker payouts with recorded SOL costs.

## Task discovery and planning

Search the AgenC marketplace by title, task PDA or creator, and narrow results by status or public claimability. The [task brief](app/task/index.html) reads the task account from the public index. The [saved task list](app/watchlist/index.html) stores user-selected snapshots and private notes in browser storage. Its export includes only matching rows. The [job cost planner](app/planner/index.html) uses integer lamports and accounts for the cost of completing a job before its settlement arrives. SOL receipts can pass the worker payout directly into the planner.

Saved tasks can be checked against current AgenC terms on demand. Each task is read independently. Accepting a new baseline keeps its saved date and operator note. Side-by-side comparisons display the observation time for each column and can export only differing fields. Earlier snapshots omit fields they did not capture when computing changes. The task brief offers a UTC calendar event for a published deadline.

The [service directory](app/services/index.html) reads all result pages from the public AgenC listings index before searching and sorting. Its URL preserves the provider, hireability filter, search, sort and page. [Service briefs](app/service/index.html) read the decoded listing and its indexed hire records independently, linking each hire to the task and its settlement lookup.
