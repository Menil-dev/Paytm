"""
routers/fraud.py -- fraud-network analysis for the MSME staff view.

Reads the UPI transaction graph from <data dir>/upi_edges.parquet (the demo data set, see
scripts/make_clean_demo_data.py) joined to the GST table for firm names, runs the detection in
src/fraud/graph_analysis.py once, and caches it. If the demo data also ships a ground-truth file
(the patterns we planted), the response reports how well detection recovered them -- useful for a
demonstration, and clearly labelled as planted synthetic patterns, not real fraud.
"""

from __future__ import annotations

import glob
import os
from pathlib import Path

import polars as pl
from fastapi import APIRouter, HTTPException

from src.fraud.graph_analysis import analyse

router = APIRouter(prefix="/fraud", tags=["fraud"])
_cache: dict = {}


def _data_dir() -> Path:
    return Path(os.environ.get("CREDITGATE_DATA_DIR", "data/raw"))


def _load() -> dict:
    d = _data_dir()
    edges_path = d / "upi_edges.parquet"
    if not edges_path.exists():
        raise HTTPException(status_code=404, detail="no UPI transaction graph is loaded for this dataset")
    key = (str(edges_path), edges_path.stat().st_mtime)
    if _cache.get("key") == key:
        return _cache["value"]

    edges_df = pl.read_parquet(edges_path)
    edges = [{"from": r["from_gstin"], "to": r["to_gstin"], "amount": r["amount"], "timestamp": r["timestamp"]} for r in edges_df.iter_rows(named=True)]

    profiles: dict[str, dict] = {}
    gst_files = sorted(glob.glob(str(d / "gst_chunk_*.parquet")))
    master_files = sorted(glob.glob(str(d / "master_data_chunk_*.parquet")))
    if gst_files:
        gst = pl.concat([pl.read_parquet(f) for f in gst_files])
        names = {}
        if master_files:
            m = pl.concat([pl.read_parquet(f) for f in master_files])
            names = dict(zip(m["applicant_id"], m["full_name"]))
        for r in gst.iter_rows(named=True):
            owner = names.get(r["applicant_id"])
            sector = str(r["business_sector"]).title()
            profiles[r["gstin"]] = {
                "name": f"{owner}’s {sector.lower()} business" if owner else r["gstin"],
                "sector": sector, "turnover_annual": r["turnover_annual"],
            }

    result = analyse(edges, profiles)
    _cache["firm_by_applicant"] = {r["applicant_id"]: {"gstin": r["gstin"], "sector": str(r["business_sector"]).title()} for r in gst.iter_rows(named=True)} if gst_files else {}

    truth_path = d / "upi_ground_truth.parquet"
    if truth_path.exists():
        t = pl.read_parquet(truth_path)
        planted_ring = set(t.filter(pl.col("role") == "fraud_ring")["gstin"])
        planted_hub = set(t.filter(pl.col("role") == "shell_mule_hub")["gstin"])
        found_ring = {n["gstin"] for n in result["nodes"] if n["role"] == "RING_MEMBER"}
        found_hub = {n["gstin"] for n in result["nodes"] if n["role"] == "SHELL_HUB"}
        planted, found = planted_ring | planted_hub, found_ring | found_hub
        result["validation"] = {
            "planted_ring_members": len(planted_ring), "ring_members_found": len(planted_ring & found_ring),
            "planted_hubs": len(planted_hub), "hubs_found": len(planted_hub & found_hub),
            "false_flags": len(found - planted),
            "note": "These patterns were planted in synthetic demo data, so this checks the detector, not real-world performance.",
        }
    _cache["key"], _cache["value"] = key, result
    return result


@router.get("/graph")
def fraud_graph() -> dict:
    return _load()


def screen_firm(applicant_id: str, gstin: str | None = None) -> dict:
    """
    the circular-trading screen used before an MSME can be listed on the marketplace.
      FLAGGED      -> the firm is part of a detected ring or is a shell hub: it cannot be listed
      CLEAR        -> the firm is in the payment network and shows no such pattern
      NOT_SCREENED -> there is no payment history for this firm, so the check could not run (stated, not hidden)
    """
    try:
        g = _load()
    except HTTPException:
        return {"status": "NOT_SCREENED", "message": "No payment network is loaded, so the circular-trading check could not run."}
    gstin = gstin or _cache.get("firm_by_applicant", {}).get(applicant_id, {}).get("gstin")
    node = next((n for n in g["nodes"] if n["gstin"] == gstin), None) if gstin else None
    if node is None:
        return {"status": "NOT_SCREENED", "message": "No UPI payment history on file for this firm, so the circular-trading check could not run."}
    if node["role"] == "RING_MEMBER":
        ring = next((r for r in g["rings"] if gstin in r["members"]), None)
        return {"status": "FLAGGED", "message": f"Part of a circular-trading ring of {len(ring['members']) if ring else 'several'} firms: money goes round the loop in time order.",
                "evidence": ring["evidence"] if ring else []}
    if node["role"] == "SHELL_HUB":
        hub = next((h for h in g["hubs"] if h["gstin"] == gstin), None)
        return {"status": "FLAGGED", "message": "A shell hub: money from many firms passes straight through this account.", "evidence": hub["evidence"] if hub else []}
    if node["role"] == "HUB_SPOKE":
        return {"status": "FLAGGED", "message": "Pays and is paid by a shell hub, so it is part of the same suspicious structure.", "evidence": []}
    return {"status": "CLEAR", "message": "In the payment network with no circular-trading or shell-hub pattern."}


def firm_info(applicant_id: str) -> dict:
    """gstin and sector for a demo MSME (empty if it is not in the loaded dataset)"""
    try:
        _load()
    except HTTPException:
        return {}
    return _cache.get("firm_by_applicant", {}).get(applicant_id, {})
