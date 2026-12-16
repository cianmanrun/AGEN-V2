"""Index finalized Solana receipts for the official token. Amounts are integer atomic units."""
import argparse
import base64
import concurrent.futures
import gzip
import json
import os
from pathlib import Path
import re
import struct
import threading
import time

import requests
import burn_trace

MINT = "HYi3Kg8mBRXxu4sFKB5mVFPbia3NJbgPE9a1bzPApump"
WALLET = "Cj2xZPNrcULHUMmBWjrRvBi3NXCcs8obUE2Sk9TQSnaL"
GENESIS = "Q4Y23cAwXsiBCKFeKuYNFipyu5poLGwZKDAiSWQnSVX3Hm68eAGrgtbYSACoLRnx3V5aTyrhYE6aoep5Phy4USU"
PUMP = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P"
AMM = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA"
TOKEN = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
WSOL = "So11111111111111111111111111111111111111112"
ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
DIGITS = {ch: i for i, ch in enumerate(ALPHABET)}
EVENT = bytes.fromhex("e445a52e51cb9a1d")
local = threading.local()


def unbase(s):
    n = 0
    for ch in s:
        n = n * 58 + DIGITS[ch]
    return bytes(len(s) - len(s.lstrip("1"))) + n.to_bytes((n.bit_length() + 7) // 8, "big")


def public_key(b):
    n = int.from_bytes(b, "big")
    chars = ""
    while n:
        n, digit = divmod(n, 58)
        chars = ALPHABET[digit] + chars
    return "1" * (len(b) - len(b.lstrip(bytes(1)))) + chars


def u64(data, offset):
    return struct.unpack_from("<Q", data, offset)[0]


def rpc(method, params):
    if not hasattr(local, "session"):
        local.session = requests.Session()
    endpoints = [os.getenv("SOLANA_RPC") or "https://solana-rpc.publicnode.com",
                 "https://api.mainnet-beta.solana.com"]
    for attempt in range(4):
        try:
            response = local.session.post(endpoints[attempt % len(endpoints)], timeout=18,
                json={"jsonrpc": "2.0", "method": method, "id": 1, "params": params})
            response.raise_for_status()
            result = response.json()["result"]
            if result is not None:
                return result
        except (requests.RequestException, KeyError, ValueError):
            pass
        time.sleep(1 + attempt)
    raise RuntimeError("RPC unavailable for " + method)


def new_signatures(stop):
    rows, cursor = [], {}
    while True:
        page = rpc("getSignaturesForAddress", [MINT, {"limit": 1000, "commitment": "finalized", **cursor}])
        for row in page:
            if row["signature"] == stop:
                return rows
            rows.append(row)
            if not stop and row["signature"] == GENESIS:
                return rows
        if len(page) < 1000:
            raise RuntimeError("RPC history did not reach the verified checkpoint")
        cursor = {"before": page[-1]["signature"]}


def trade_events(meta, groups):
    # Anchor emit_cpi survives log truncation. Use logs only when no matching CPI
    # exists for that occurrence (some versions emit both).
    cpi = []
    for group in groups:
        for ix in group["instructions"]:
            if ix["programId"] not in (PUMP, AMM) or len(ix.get("accounts", [])) != 1:
                continue
            data = unbase(ix.get("data", ""))
            if data.startswith(EVENT):
                cpi.append((ix["programId"], data[8:]))
    unmatched = list(cpi)
    stack = []
    for line in meta.get("logMessages") or []:
        if m := re.fullmatch(r"Program (\w+) invoke \[(\d+)\]", line):
            stack = stack[:int(m[2])-1] + [m[1]]
        elif re.fullmatch(r"Program \w+ (?:success|failed:.*)", line):
            if stack:
                stack.pop()
        elif stack and stack[-1] in (PUMP, AMM) and line.startswith("Program data: "):
            ev = (stack[-1], base64.b64decode(line.split()[-1]))
            if ev in unmatched:
                unmatched.remove(ev)
            else:
                yield ev
    yield from cpi


def wallet_payments(msg, groups):
    """Bind wallet debits to the Pump invocation that emitted each purchase."""
    amounts = {}
    by_index = {g["index"]: g["instructions"] for g in groups}
    for index, outer in enumerate(msg["instructions"]):
        frames = {}
        for ix in [outer] + by_index.get(index, []):
            depth = ix.get("stackHeight") or 1
            frames = {k: v for k, v in frames.items() if k < depth}
            parent = frames.get(depth-1)
            if parent is not None:
                parsed = ix.get("parsed")
                if isinstance(parsed, dict) and parsed.get("type") in ("transfer", "transferChecked"):
                    info = parsed["info"]
                    if ix["programId"] == "11111111111111111111111111111111" and info.get("source") == WALLET:
                        parent[0] += int(info["lamports"])
                    elif info.get("authority") == WALLET and info.get("mint") == WSOL:
                        parent[0] += int(info["tokenAmount"]["amount"])
                elif ix["programId"] == PUMP and len(ix.get("accounts", [])) == 1:
                    encoded = unbase(ix.get("data", ""))
                    if encoded.startswith(EVENT):
                        amounts.setdefault(encoded[8:], []).append(parent)
            if ix["programId"] == PUMP and len(ix.get("accounts", [])) > 1:
                frames[depth] = [0]
    return amounts


def summarize(tx):
    meta, msg = tx["meta"], tx["transaction"]["message"]
    sig = tx["transaction"]["signatures"][0]
    if meta["err"] is not None:
        raise ValueError("Failed transaction")
    groups = meta.get("innerInstructions") or []
    keys = msg["accountKeys"]
    tokens = {keys[r["accountIndex"]]["pubkey"]: r["mint"] for r in
              (meta.get("preTokenBalances") or []) + (meta.get("postTokenBalances") or [])}
    signed = any(k.get("signer") and k["pubkey"] == WALLET for k in keys)
    burns, buys, rewards, trades = [], [], 0, 0
    base = dict(signature=sig, slot=tx["slot"], time=tx["blockTime"])
    for prefix, instructions in [("top", msg["instructions"])] + [(str(g["index"]), g["instructions"]) for g in groups]:
        for i, ix in enumerate(instructions):
            parsed = ix.get("parsed") or {}
            if not isinstance(parsed, dict):
                continue
            info = parsed.get("info", {})
            if ix["programId"] == TOKEN and parsed.get("type") in ("burn", "burnChecked") and info.get("mint") == MINT:
                amount = info.get("amount") or info["tokenAmount"]["amount"]
                burns.append(dict(**base, id=f"{sig}:{prefix}.{i}", amount=str(amount),
                                  authority=info.get("authority") or info.get("multisigAuthority")))
    payments = wallet_payments(msg, groups) if signed else {}
    for prog, data in trade_events(meta, groups):
        tag = data[:8].hex()
        if prog == PUMP and tag == "bddb7fd34ee661ee" and len(data) >= 225 and public_key(data[8:40]) == MINT:
            creator_fee = u64(data, 217)
            amount, qty, buyer, is_buy = u64(data, 40), u64(data, 48), public_key(data[57:89]), bool(data[56])
            observed = payments.get(data)
            cost = observed.pop(0)[0] if observed else None
            if len(data) >= 262:
                tail = 263 + struct.unpack_from("<I", data, 258)[0]
                if len(data) >= tail + 36:
                    quote = tail + 36 + 34 * struct.unpack_from("<I", data, tail+32)[0]
                    if len(data) >= quote + 40 and public_key(data[quote:quote+32]) not in (WSOL, "1"*32):
                        continue
        elif prog == AMM and tag in ("67f4521f2cf5674d", "3e2f370aa503dc2a") and len(data) >= 360:
            if tokens.get(public_key(data[184:216])) != MINT or tokens.get(public_key(data[216:248])) != WSOL:
                continue
            creator_fee, cost, qty = u64(data,352), u64(data,112), u64(data,16)
            is_buy, buyer = tag == "67f4521f2cf5674d", public_key(data[152:184])
        else:
            continue
        rewards += creator_fee
        trades += 1
        if signed and buyer == WALLET and is_buy and sig != GENESIS:
            buys.append(dict(**base, amount=str(qty), cost=str(cost) if cost else None))
    return burns, buys, rewards, trades


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--seed-list", type=Path)
    parser.add_argument("--cache", type=Path)
    parser.add_argument("--limit", type=int, default=1200)
    args = parser.parse_args()
    out = args.directory
    out.mkdir(parents=True, exist_ok=True)
    state_file, ledger_file = out/"queue.json.gz", out/"official-ledger.json"
    if state_file.exists():
        state = json.loads(gzip.decompress(state_file.read_bytes()))
        ledger = json.loads(ledger_file.read_text())
        if ledger["mint"] != MINT or ledger["wallet"] != WALLET:
            raise ValueError("Checkpoint identity changed")
    else:
        state = dict(head=None, pending=[])
        ledger = dict(mint=MINT, wallet=WALLET, genesis=GENESIS, issued="1000000000000000",
                      decimals=6, checked=0, rewards="0", trades=0, buys=[], burns=[])
    rows = json.loads(args.seed_list.read_text()) if args.seed_list else new_signatures(state["head"])
    if not state["head"] and (not rows or rows[-1]["signature"] != GENESIS):
        raise ValueError("Incomplete initial history")
    if rows:
        state["head"] = rows[0]["signature"]
    queue = list(dict.fromkeys([r["signature"] for r in rows if r["err"] is None] + state["pending"]))
    if args.cache:
        selected = [sig for sig in queue if (args.cache/(sig+".gz")).is_file()]
    else:
        # Always reserve capacity for older receipts when a mint has a busy day.
        half = max(1, args.limit // 2)
        selected = list(dict.fromkeys(queue[:half] + queue[-half:]))
    deadline = time.monotonic() + 20 * 60

    def load(sig):
        if time.monotonic() > deadline:
            return None
        if args.cache:
            with gzip.open(args.cache/(sig+".gz")) as f:
                tx = json.load(f)
        else:
            try:
                tx = rpc("getTransaction", [sig, {"encoding":"jsonParsed", "commitment":"finalized", "maxSupportedTransactionVersion":1}])
            except RuntimeError:
                return None
        if tx["transaction"]["signatures"][0] != sig:
            raise ValueError("Receipt mismatch")
        return summarize(tx)

    done = set()
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        for sig, record in zip(selected, pool.map(load, selected)):
            if record is None:
                continue
            burns, buys, reward, trades = record
            ledger["burns"].extend(burns)
            ledger["buys"].extend(buys)
            ledger["rewards"] = str(int(ledger["rewards"]) + reward)
            ledger["trades"] += trades
            done.add(sig)
    ledger["checked"] += len(done)
    state["pending"] = [s for s in queue if s not in done]
    ledger["pending"] = len(state["pending"])
    supply = rpc("getAccountInfo", [MINT, {"encoding":"jsonParsed", "commitment":"finalized"}])
    acct = supply["value"]
    info = acct["data"]["parsed"]["info"]
    if acct["owner"] != TOKEN or info["mintAuthority"] is not None or info["decimals"] != 6:
        raise RuntimeError("Mint parameters changed")
    ledger.update(supply=info["supply"], supplySlot=supply["context"]["slot"], updated=int(time.time()))
    for key in ("buys","burns"):
        ledger[key].sort(key=lambda r:(-r["slot"],r["signature"]))
    burn_trace.update(ledger, state, args.cache, rpc, TOKEN)
    ledger_file.write_text(json.dumps(ledger,separators=(",",":")),encoding="utf-8")
    state_file.write_bytes(gzip.compress(json.dumps(state,separators=(",",":")).encode(),mtime=0))
    print(f"{ledger['checked']} receipts indexed, {ledger['pending']} pending, {len(ledger['burns'])} burns, {len(ledger['buys'])} purchases")


if __name__ == "__main__":
    main()
