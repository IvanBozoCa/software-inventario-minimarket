"""Ofertas propias: administración, vigencia y descuento al cobrar en la caja."""

from datetime import timedelta

import pytest

from app.services import pos
from tests.test_pos_api import DAD, OWNER, client, login, make_product, ref, shop  # noqa: F401


def offer(client, headers, product_ids, **fields):
    body = {
        "name": "2x1 arroz",
        "kind": "TAKE_PAY",
        "take_quantity": 2,
        "pay_quantity": 1,
        "starts_on": pos.today().isoformat(),
        "product_ids": product_ids,
        **fields,
    }
    return client.post("/promotions", json=body, headers=headers)


def sell(client, headers, lines, expected=None, payment="CASH"):
    body = {"client_ref": ref(), "lines": lines, "payment_method": payment}
    if expected is not None:
        body["expected_total_clp"] = expected
    return client.post("/pos/sales", json=body, headers=headers)


def test_admin_creates_offer_and_cash_register_applies_it(client, shop):
    created = offer(client, shop["owner"], [shop["rice"]])
    assert created.status_code == 201, created.text
    assert created.json()["status"] == "ACTIVE"
    assert created.json()["created_by_name"]

    active = client.get("/pos/promotions", headers=shop["dad"]).json()
    assert [item["name"] for item in active] == ["2x1 arroz"]
    assert active[0]["product_ids"] == [shop["rice"]]

    response = sell(client, shop["dad"], [{"product_id": shop["rice"], "quantity": "3", "unit_price_clp": 1500}], 3000)
    assert response.status_code == 201, response.text
    sale = response.json()
    assert sale["subtotal_clp"] == 4500
    assert sale["discount_clp"] == 1500
    assert sale["total_clp"] == 3000
    assert sale["discounts"] == [{"promotion_id": created.json()["id"], "description": "2x1 arroz", "amount_clp": 1500}]

    day = client.get("/pos/sales", headers=shop["owner"]).json()
    assert day["total_clp"] == 3000
    assert day["discount_clp"] == 1500

    listed = client.get("/promotions", headers=shop["owner"]).json()
    assert listed[0]["times_used"] == 1
    assert listed[0]["discount_total_clp"] == 1500


def test_total_without_the_offer_is_rejected_so_the_cash_register_refreshes(client, shop):
    offer(client, shop["owner"], [shop["rice"]])
    response = sell(client, shop["dad"], [{"product_id": shop["rice"], "quantity": "2", "unit_price_clp": 1500}], 3000)
    assert response.status_code == 409
    assert "oferta" in response.json()["detail"]


def test_scheduled_paused_and_ended_offers_do_not_apply(client, shop):
    today = pos.today()
    offer(client, shop["owner"], [shop["rice"]], name="Futura", starts_on=(today + timedelta(days=1)).isoformat())
    offer(client, shop["owner"], [shop["rice"]], name="Pausada", active=False)
    offer(
        client,
        shop["owner"],
        [shop["rice"]],
        name="Pasada",
        starts_on=(today - timedelta(days=5)).isoformat(),
        ends_on=(today - timedelta(days=1)).isoformat(),
    )
    assert client.get("/pos/promotions", headers=shop["dad"]).json() == []
    statuses = {item["name"]: item["status"] for item in client.get("/promotions", headers=shop["owner"]).json()}
    assert statuses == {"Futura": "SCHEDULED", "Pausada": "PAUSED", "Pasada": "ENDED"}

    response = sell(client, shop["dad"], [{"product_id": shop["rice"], "quantity": "2"}], 3000)
    assert response.status_code == 201
    assert response.json()["discount_clp"] == 0


def test_offer_on_weight_product_and_typed_price_product(client, shop):
    offer(client, shop["owner"], [shop["cheese"], shop["loose"]], name="15% quesos", kind="PERCENT", percent="15")
    response = sell(
        client,
        shop["dad"],
        [
            {"product_id": shop["cheese"], "quantity": "0.25"},
            # Sin precio en SIM: no entra en la oferta.
            {"product_id": shop["loose"], "quantity": "1", "unit_price_clp": 1200},
        ],
        2498 - 375 + 1200,
    )
    assert response.status_code == 201, response.text
    assert response.json()["discount_clp"] == 375


def test_seller_cannot_manage_offers(client, shop):
    response = offer(client, shop["dad"], [shop["rice"]])
    assert response.status_code == 403


@pytest.mark.parametrize(
    "fields, message",
    [
        ({"kind": "PERCENT", "percent": None}, "porcentaje"),
        ({"kind": "PERCENT", "percent": "100"}, ""),
        ({"kind": "PRICE"}, "precio oferta"),
        ({"kind": "TAKE_PAY", "take_quantity": 2, "pay_quantity": 2}, "menos unidades"),
        ({"kind": "BUNDLE_PRICE", "take_quantity": 2}, "pack"),
        ({"name": "   "}, "nombre"),
        ({"ends_on": "2020-01-01"}, "término"),
        ({"product_ids": []}, ""),
    ],
)
def test_invalid_offers(client, shop, fields, message):
    response = offer(client, shop["owner"], **{"product_ids": [shop["rice"]], **fields})
    assert response.status_code == 422
    assert message in response.text


def test_edit_pause_and_delete(client, shop):
    created = offer(client, shop["owner"], [shop["rice"]]).json()
    body = {
        "name": "Arroz a $1.200",
        "kind": "PRICE",
        "price_clp": 1200,
        "starts_on": created["starts_on"],
        "product_ids": [shop["rice"]],
    }
    updated = client.put(f"/promotions/{created['id']}", json=body, headers=shop["owner"])
    assert updated.status_code == 200, updated.text
    assert updated.json()["kind"] == "PRICE"
    assert updated.json()["take_quantity"] is None

    sell(client, shop["dad"], [{"product_id": shop["rice"], "quantity": "1"}], 1200)
    blocked = client.delete(f"/promotions/{created['id']}", headers=shop["owner"])
    assert blocked.status_code == 409

    paused = client.put(f"/promotions/{created['id']}", json={**body, "active": False}, headers=shop["owner"])
    assert paused.json()["status"] == "PAUSED"

    unused = offer(client, shop["owner"], [shop["rice"]], name="Borrar").json()
    assert client.delete(f"/promotions/{unused['id']}", headers=shop["owner"]).status_code == 204


def test_voided_sale_keeps_discount_but_not_in_offer_usage(client, shop):
    created = offer(client, shop["owner"], [shop["rice"]]).json()
    sale = sell(client, shop["dad"], [{"product_id": shop["rice"], "quantity": "2"}], 1500).json()
    client.post(f"/pos/sales/{sale['id']}/void", json={"reason": "error"}, headers=shop["owner"])
    listed = client.get("/promotions", headers=shop["owner"]).json()
    assert listed[0]["id"] == created["id"]
    assert listed[0]["times_used"] == 0
