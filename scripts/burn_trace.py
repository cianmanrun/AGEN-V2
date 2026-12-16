"""Link a treasury burn to its immediately preceding successful token-account receipt."""
import gzip
import json
import time


def balance(tx, phase, account, mint, owner):
    meta = tx["meta"]
    keys = tx["transaction"]["message"]["accountKeys"]
    index = next((i for i, key in enumerate(keys) if key["pubkey"] == account), None)
    if index is None:
        return None
    entries = meta.get(phase + "TokenBalances")
    if entries is None:
        return None
    for item in entries:
        if item["accountIndex"] == index:
            if item.get("mint") != mint or item.get("owner") != owner:
                return None
            return int(item["uiTokenAmount"]["amount"])
    # A closed or newly created token account has no token-balance row on one side.
    return 0 if meta[phase + "Balances"][index] == 0 else None


def receipt_account(tx, burn, mint, program, owner):
    groups = [("top", tx["transaction"]["message"]["instructions"])]
    groups.extend((str(g["index"]), g["instructions"]) for g in tx["meta"].get("innerInstructions") or [])
    for prefix, instructions in groups:
        for i, ix in enumerate(instructions):
            if f"{burn['signature']}:{prefix}.{i}" != burn["id"] or ix["programId"] != program:
                continue
            parsed = ix.get("parsed", {})
            if not isinstance(parsed, dict) or parsed.get("type") not in ("burn", "burnChecked"):
                continue
            info = parsed["info"]
            amount = info.get("amount") or info.get("tokenAmount", {}).get("amount")
            if info.get("mint") == mint and info.get("authority") == owner and amount == burn["amount"]:
                return info.get("account")


def update(ledger, state, cache, rpc, token_program):
    mint, owner = ledger["mint"], ledger["wallet"]
    traces = ledger.setdefault("traces", {})
    buys = {}
    for row in ledger["buys"]:
        if row["cost"] and int(row["cost"]) > 0:
            buys.setdefault(row["amount"], []).append(row)
    def read(sig):
        if cache:
            path = cache / (sig + ".gz")
            if not path.is_file():
                return None
            with gzip.open(path) as f:
                tx = json.load(f)
        else:
            tx = rpc("getTransaction", [sig, {"encoding":"jsonParsed","maxSupportedTransactionVersion":1,"commitment":"finalized"}])
        keys = tx["transaction"]["message"]["accountKeys"]
        if tx["transaction"]["signatures"][0] == sig and tx["meta"]["err"] is None and any(k.get("signer") and k["pubkey"] == owner for k in keys):
            return tx

    pending = [r for r in ledger["burns"] if r["id"] not in traces and r["authority"] == owner and r["amount"] in buys]
    cursor = next((i + 1 for i,r in enumerate(pending) if r["id"] == state.get("traceCursor")), 0)
    pending = pending[cursor:] + pending[:cursor]
    deadline = time.monotonic() + (180 if cache else 120)
    for burn in pending[:64 if cache else 8]:
        if time.monotonic() > deadline:
            break
        state["traceCursor"] = burn["id"]
        try:
            tx = read(burn["signature"])
            if not tx:
                continue
            account = receipt_account(tx, burn, mint, token_program, owner)
            qty = int(burn["amount"])
            if not account or qty<=0 or balance(tx,"pre",account,mint,owner)!=qty or balance(tx,"post",account,mint,owner)!=0:
                continue
            previous = rpc("getSignaturesForAddress", [account, {"before":burn["signature"],"limit":20,"commitment":"finalized"}])
            prior = next((r for r in previous if r["err"] is None), None)
            candidates = [r for r in buys[burn["amount"]] if prior and r["signature"]==prior["signature"]]
            if len(candidates)!=1:
                continue
            buy = candidates[0]
            purchase = read(buy["signature"])
            if not purchase or purchase["slot"]!=prior["slot"] or purchase["slot"]>tx["slot"]:
                continue
            if balance(purchase,"pre",account,mint,owner)!=0 or balance(purchase,"post",account,mint,owner)!=qty:
                continue
            traces[burn["id"]] = {"account":account,"buy":buy["signature"],"buySlot":purchase["slot"],
                "buyTime":purchase["blockTime"],"cost":buy["cost"],"quantity":burn["amount"]}
        except RuntimeError:
            # A missing archival response leaves the row unlinked for a later run.
            continue
