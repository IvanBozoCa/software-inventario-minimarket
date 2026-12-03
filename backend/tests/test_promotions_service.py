"""Cálculo de ofertas. Los mismos casos se prueban en la caja (frontend/src/offers.test.ts)."""

import json
from decimal import Decimal
from pathlib import Path

import pytest

from app.models.promotion import PromotionKind
from app.services.promotions import PoolItem, Rule, compute_discounts

CASES = json.loads((Path(__file__).parent / "data" / "offer_cases.json").read_text(encoding="utf-8"))


def _rule(raw: dict) -> Rule:
    return Rule(
        id=raw["id"],
        name=raw["name"],
        kind=PromotionKind(raw["kind"]),
        product_ids=frozenset(raw["product_ids"]),
        percent=Decimal(raw["percent"]) if raw.get("percent") is not None else None,
        price_clp=raw.get("price_clp"),
        take_quantity=raw.get("take_quantity"),
        pay_quantity=raw.get("pay_quantity"),
    )


@pytest.mark.parametrize("case", CASES, ids=[case["name"] for case in CASES])
def test_offer_cases(case):
    lines = [
        PoolItem(line["product_id"], line["unit_price"], Decimal(line["quantity"]), line["whole"])
        for line in case["lines"]
    ]
    applied = compute_discounts(lines, [_rule(rule) for rule in case["rules"]])
    assert [{"promotion_id": item.promotion_id, "amount_clp": item.amount_clp} for item in applied] == case["expected"]
