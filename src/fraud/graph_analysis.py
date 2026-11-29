"""
graph_analysis.py -- circular-trading and shell-hub detection over a UPI transaction graph.

Two patterns, because they look different and need different tests:

1. CIRCULAR TRADING RINGS (A pays B pays C pays A, again and again). Money goes round and the
   businesses look busy with no real customers. Detection:
     - build the directed graph of who paid whom
     - strongly connected components (SCCs) of 3+ firms are the only places a cycle can live
     - enumerate short simple cycles (3-5 firms) inside them
     - keep a cycle only if the payments really happen IN ORDER around the loop (each leg after the
       one before it), not just if the edges exist somewhere in the month. A static cycle in a busy
       graph is common and innocent; a time-ordered, repeating one is not.
     - score it on how many times the loop completed, how similar the amounts are (a pass-through
       keeps the amount nearly constant) and how fast it closes.

2. HUB-AND-SPOKE SHELL (many firms pay one account that pays many firms back). Detection: an account
   with many counterparties, money flowing straight through it (out about equals in), high PageRank
   (money concentrates on it), and a UPI throughput far above its declared GST turnover.

Everything returns plain evidence strings so a reviewer can see WHY something was flagged.
This works on synthetic demo data with planted patterns; real data would need tuning and a human reviewer.
"""

from __future__ import annotations

import math
from bisect import bisect_right
from collections import defaultdict
from datetime import datetime, timedelta
from statistics import mean, pstdev

import networkx as nx

MAX_CYCLE_LEN = 5
MAX_CYCLES = 500
LOOP_WINDOW = timedelta(days=7)  # a loop that closes within a week is "fast"


def _loop_chains(cycle: list[str], times: dict[tuple[str, str], list[datetime]]) -> list[tuple[datetime, datetime]]:
    """
    greedy, time-ordered completions of the loop. Try each firm as the starting point; from there
    take the earliest payment on each leg that happens AFTER the previous leg, and when the loop
    closes start again after it ended. Returns (start, end) for every completed loop.
    """
    best: list[tuple[datetime, datetime]] = []
    legs = [(cycle[i], cycle[(i + 1) % len(cycle)]) for i in range(len(cycle))]
    for r in range(len(legs)):
        order = legs[r:] + legs[:r]
        chains, cursor = [], datetime.min
        while True:
            t, start, ok = cursor, None, True
            for leg in order:
                ts = times.get(leg, [])
                i = bisect_right(ts, t)  # strictly after the previous leg
                if i >= len(ts):
                    ok = False
                    break
                t = ts[i]
                start = start or t
            if not ok or start is None:
                break
            chains.append((start, t))
            cursor = t
        if len(chains) > len(best):
            best = chains
    return best


def _layout(g: nx.DiGraph) -> dict[str, tuple[float, float]]:
    comps = sorted((list(c) for c in nx.weakly_connected_components(g)), key=len, reverse=True)
    if not comps:
        return {}

    def lay(nodes: list[str]) -> dict[str, tuple[float, float]]:
        sub = g.subgraph(nodes).to_undirected()
        n = len(nodes)
        if n == 1:
            return {nodes[0]: (0.5, 0.5)}
        is_loop = all(d == 2 for _, d in sub.degree()) and nx.is_connected(sub)  # a plain ring of firms -> draw it as a polygon
        raw = nx.circular_layout(sub) if is_loop else nx.spring_layout(sub, seed=11, k=2.4 / math.sqrt(n), iterations=300)
        xs, ys = [p[0] for p in raw.values()], [p[1] for p in raw.values()]
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        return {k: ((p[0] - x0) / ((x1 - x0) or 1), (p[1] - y0) / ((y1 - y0) or 1)) for k, p in raw.items()}  # each group -> unit box

    out: dict[str, tuple[float, float]] = {}
    main, rest = comps[0], comps[1:]
    big = len(main) > 8 and rest
    # main group takes the left 62% (or everything if it is alone); the others stack on the right in proportion to their size
    left_w = 0.62 if big else 1.0
    for k, (x, y) in lay(main).items():
        out[k] = (x * left_w, y)
    if rest:
        total = sum(len(c) + 2 for c in rest)
        top = 0.0
        for c in rest:
            h = (len(c) + 2) / total
            gap = 0.06 * h
            for k, (x, y) in lay(c).items():
                out[k] = (0.70 + x * 0.30, top + gap + y * (h - 2 * gap))
            top += h
    return out


def analyse(edges: list[dict], profiles: dict[str, dict]) -> dict:
    """
    edges: [{from, to, amount, timestamp(datetime)}]   profiles: gstin -> {name, sector, turnover_annual, ...}
    """
    g = nx.DiGraph()
    times: dict[tuple[str, str], list[datetime]] = defaultdict(list)
    amounts: dict[tuple[str, str], list[float]] = defaultdict(list)
    for e in edges:
        key = (e["from"], e["to"])
        times[key].append(e["timestamp"])
        amounts[key].append(e["amount"])
        if g.has_edge(*key):
            g[key[0]][key[1]]["amount"] += e["amount"]
            g[key[0]][key[1]]["count"] += 1
        else:
            g.add_edge(*key, amount=e["amount"], count=1)
    for k in times:
        times[k].sort()
    span_days = max(1.0, (max(e["timestamp"] for e in edges) - min(e["timestamp"] for e in edges)).total_seconds() / 86400) if edges else 1.0

    # ---- 1. rings -------------------------------------------------------------------------------
    rings = []
    for scc in nx.strongly_connected_components(g):
        if len(scc) < 3:
            continue
        sub = g.subgraph(scc)
        seen, found = set(), 0
        for cyc in nx.simple_cycles(sub, length_bound=MAX_CYCLE_LEN):
            if len(cyc) < 3:
                continue
            found += 1
            if found > MAX_CYCLES:
                break
            canon = tuple(sorted(cyc))
            if canon in seen:  # the same firms in a different rotation
                continue
            chains = _loop_chains(cyc, times)
            if not chains:
                continue  # edges exist but the money never goes round in order -> not circular trading
            seen.add(canon)
            leg_amts = [mean(amounts[(cyc[i], cyc[(i + 1) % len(cyc)])]) for i in range(len(cyc))]
            cv = pstdev(leg_amts) / mean(leg_amts) if mean(leg_amts) else 1.0  # how constant the amount stays around the loop
            durations = [(b - a) for a, b in chains]
            fast = mean(d.total_seconds() for d in durations) <= LOOP_WINDOW.total_seconds()
            total_flow = sum(sum(amounts[(cyc[i], cyc[(i + 1) % len(cyc)])]) for i in range(len(cyc)))
            conf = 0.35 + 0.08 * min(len(chains), 5) + 0.2 * (1 - min(cv * 5, 1)) + (0.1 if fast else 0)
            rings.append({
                "members": cyc,
                "loops_completed": len(chains),
                "amount_similarity_cv": round(cv, 3),
                "avg_loop_hours": round(mean(d.total_seconds() for d in durations) / 3600, 1),
                "total_flow": round(total_flow),
                "confidence": round(min(conf, 0.99), 2),
                "evidence": [
                    f"Money went all the way round {len(chains)} time{'s' if len(chains) != 1 else ''}, each leg after the one before it",
                    f"Amounts stay nearly the same around the loop (spread {cv * 100:.0f}%), as if passed along",
                    f"A loop closes in about {mean(d.total_seconds() for d in durations) / 3600:.0f} hours",
                    f"₹{round(total_flow):,} moved through the loop in {span_days:.0f} days",
                ],
            })
    rings = [r for r in rings if r["loops_completed"] >= 2 and r["confidence"] >= 0.5]
    rings.sort(key=lambda r: -r["confidence"])

    # ---- 2. hubs --------------------------------------------------------------------------------
    pr = nx.pagerank(g, weight="amount") if g.number_of_nodes() else {}
    ranked = sorted(pr, key=lambda n: -pr[n])
    rank_of = {n: i + 1 for i, n in enumerate(ranked)}
    hubs = []
    for n in g.nodes:
        inflow = sum(d["amount"] for _, _, d in g.in_edges(n, data=True))
        outflow = sum(d["amount"] for _, _, d in g.out_edges(n, data=True))
        partners = set(g.predecessors(n)) | set(g.successors(n))
        both_ways = set(g.predecessors(n)) & set(g.successors(n))
        if len(partners) < 5 or inflow <= 0 or outflow <= 0:
            continue
        pass_through = min(inflow, outflow) / max(inflow, outflow)
        turnover = float((profiles.get(n) or {}).get("turnover_annual") or 0)
        annualised = inflow * (365 / span_days)
        ratio = annualised / turnover if turnover else None
        if pass_through >= 0.75 and len(both_ways) >= 3 and rank_of[n] <= max(3, g.number_of_nodes() // 8) and (ratio is None or ratio >= 2):
            hubs.append({
                "gstin": n, "partners": len(partners), "pass_through": round(pass_through, 2),
                "pagerank": round(pr[n], 4), "pagerank_rank": rank_of[n],
                "throughput_vs_turnover": round(ratio, 1) if ratio else None,
                "inflow": round(inflow), "outflow": round(outflow),
                "evidence": [
                    f"{len(partners)} different accounts pay it or get paid by it, {len(both_ways)} of them in both directions",
                    f"About {pass_through * 100:.0f}% of what comes in goes straight back out",
                    f"Ranks #{rank_of[n]} of {g.number_of_nodes()} for how much money concentrates on it (PageRank)",
                ] + ([f"Money through it, per year, is about {ratio:.1f}× its declared GST turnover"] if ratio else []),
            })

    # ---- per-firm summary -----------------------------------------------------------------------
    ring_nodes = {n for r in rings for n in r["members"]}
    hub_nodes = {h["gstin"] for h in hubs}
    spoke_nodes = {p for h in hubs for p in set(g.predecessors(h["gstin"])) & set(g.successors(h["gstin"]))} - hub_nodes - ring_nodes
    nodes = []
    for n in g.nodes:
        role = "RING_MEMBER" if n in ring_nodes else "SHELL_HUB" if n in hub_nodes else "HUB_SPOKE" if n in spoke_nodes else "NORMAL"
        p = profiles.get(n) or {}
        nodes.append({
            "gstin": n, "name": p.get("name"), "sector": p.get("sector"), "turnover_annual": p.get("turnover_annual"),
            "role": role, "pagerank": round(pr.get(n, 0), 4),
            "inflow": round(sum(d["amount"] for _, _, d in g.in_edges(n, data=True))),
            "outflow": round(sum(d["amount"] for _, _, d in g.out_edges(n, data=True))),
            "partners": len(set(g.predecessors(n)) | set(g.successors(n))),
        })

    ring_edges = {(r["members"][i], r["members"][(i + 1) % len(r["members"])]) for r in rings for i in range(len(r["members"]))}
    hub_edges = {(u, v) for u, v in g.edges if u in hub_nodes or v in hub_nodes}
    edge_list = [{"from": u, "to": v, "amount": round(d["amount"]), "count": d["count"],
                  "suspicious": (u, v) in ring_edges or (u, v) in hub_edges} for u, v, d in g.edges(data=True)]

    # ---- layout (server side, seeded, so it is stable between loads) ------------------------------
    # each connected group is laid out on its own and the groups are then placed side by side;
    # laying the whole graph out at once throws disconnected groups to far corners and squashes the big one.
    pos = _layout(g)
    for node in nodes:
        x, y = pos[node["gstin"]]
        node["x"], node["y"] = round(float(x), 4), round(float(y), 4)

    return {
        "window_days": round(span_days),
        "stats": {"firms": g.number_of_nodes(), "payment_links": g.number_of_edges(), "payments": len(edges),
                  "rings_found": len(rings), "hubs_found": len(hubs)},
        "rings": rings, "hubs": hubs, "nodes": nodes, "edges": edge_list,
    }
