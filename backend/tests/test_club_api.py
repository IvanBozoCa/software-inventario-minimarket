"""Club de clientes: inscribir por celular en la caja, ofertas solo socios y compras por socio."""

import pytest

from app.services import pos
from app.services.customers import CustomerError, normalize_phone
from tests.test_pos_api import DAD, OWNER, client, login, make_product, ref, shop  # noqa: F401


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("9 1234 5678", "+56912345678"),
        ("+56 9 1234 5678", "+56912345678"),
        ("56912345678", "+56912345678"),
        ("1234 5678", "+56912345678"),
        ("(2) 2345 6789", "+56223456789"),
    ],
)
def test_normalize_phone(raw, expected):
    assert normalize_phone(raw) == expected


@pytest.mark.parametrize("raw", ["123", "0 1234 5678", "9123456789012", "abc"])
def test_invalid_phone(raw):
    with pytest.raises(CustomerError):
        normalize_phone(raw)


def enroll(client, headers, phone="9 1234 5678", name="Sra. Juanita", consent=True):
    return client.post(
        "/pos/customers", json={"phone": phone, "name": name, "marketing_consent": consent}, headers=headers
    )


def sell(client, headers, lines, expected=None, customer_id=None):
    body = {"client_ref": ref(), "lines": lines, "payment_method": "CASH"}
    if expected is not None:
        body["expected_total_clp"] = expected
    if customer_id:
        body["customer_id"] = customer_id
    return client.post("/pos/sales", json=body, headers=headers)


def test_seller_enrolls_and_finds_member_but_cannot_see_club(client, shop):
    created = enroll(client, shop["dad"])
    assert created.status_code == 201, created.text
    assert created.json()["phone"] == "+56912345678"

    found = client.get("/pos/customers", params={"phone": "+56 9 1234 5678"}, headers=shop["dad"])
    assert found.json()["name"] == "Sra. Juanita"
    missing = client.get("/pos/customers", params={"phone": "987654321"}, headers=shop["dad"])
    assert missing.status_code == 200 and missing.json() is None

    again = enroll(client, shop["dad"], phone="912345678", name="Otra")
    assert again.status_code == 409
    assert "Sra. Juanita" in again.json()["detail"]

    assert client.get("/customers", headers=shop["dad"]).status_code == 403
    bad = enroll(client, shop["dad"], phone="0 1234 5678")
    assert bad.status_code == 400


def test_members_only_offer_needs_member_and_club_shows_purchases(client, shop):
    member = enroll(client, shop["dad"]).json()
    client.post(
        "/promotions",
        json={
            "name": "Socios: arroz a $1.200",
            "kind": "PRICE",
            "price_clp": 1200,
            "members_only": True,
            "starts_on": pos.today().isoformat(),
            "product_ids": [shop["rice"]],
        },
        headers=shop["owner"],
    )
    active = client.get("/pos/promotions", headers=shop["dad"]).json()
    assert active[0]["members_only"] is True

    without = sell(client, shop["dad"], [{"product_id": shop["rice"], "quantity": "2"}], 3000)
    assert without.status_code == 201, without.text
    assert without.json()["discount_clp"] == 0
    assert without.json()["customer_name"] is None

    with_member = sell(client, shop["dad"], [{"product_id": shop["rice"], "quantity": "2"}], 2400, member["id"])
    assert with_member.status_code == 201, with_member.text
    assert with_member.json()["discount_clp"] == 600
    assert with_member.json()["customer_name"] == "Sra. Juanita"

    sell(client, shop["dad"], [{"product_id": shop["cheese"], "quantity": "0.5"}], None, member["id"])

    club = client.get("/customers", headers=shop["owner"]).json()
    assert club["members"] == 1
    assert club["active_last_30_days"] == 1
    assert club["with_consent"] == 1
    row = club["customers"][0]
    assert row["visits"] == 2
    assert row["total_clp"] == 2400 + 4995
    assert row["discount_clp"] == 600

    detail = client.get(f"/customers/{member['id']}", headers=shop["owner"]).json()
    # Ambos se compraron una vez: primero el de mayor gasto.
    assert [item["name"] for item in detail["top_products"]] == ["Queso", "Arroz"]
    assert len(detail["recent_sales"]) == 2
    assert detail["average_ticket_clp"] == round((2400 + 4995) / 2)


def test_inactive_member_blocks_sale_and_delete_unlinks_sales(client, shop):
    member = enroll(client, shop["dad"]).json()
    sale = sell(client, shop["dad"], [{"product_id": shop["rice"], "quantity": "1"}], 1500, member["id"]).json()

    client.patch(f"/customers/{member['id']}", json={"active": False}, headers=shop["owner"])
    blocked = sell(client, shop["dad"], [{"product_id": shop["rice"], "quantity": "1"}], 1500, member["id"])
    assert blocked.status_code == 400
    assert client.get("/pos/customers", params={"phone": "912345678"}, headers=shop["dad"]).json() is None

    assert client.delete(f"/customers/{member['id']}", headers=shop["owner"]).status_code == 204
    day = client.get("/pos/sales", headers=shop["owner"]).json()
    kept = next(item for item in day["sales"] if item["id"] == sale["id"])
    assert kept["customer_id"] is None
    assert client.get("/customers", headers=shop["owner"]).json()["members"] == 0


def test_admin_edits_member_and_consent(client, shop):
    member = enroll(client, shop["dad"], consent=False).json()
    other = enroll(client, shop["dad"], phone="987654321", name="Don Pedro").json()
    updated = client.patch(
        f"/customers/{member['id']}", json={"name": "Juanita Pérez", "marketing_consent": True}, headers=shop["owner"]
    )
    assert updated.json()["name"] == "Juanita Pérez"
    assert updated.json()["consent_at"] is not None
    clash = client.patch(f"/customers/{member['id']}", json={"phone": "987654321"}, headers=shop["owner"])
    assert clash.status_code == 409
    assert other["name"] in clash.json()["detail"]
    search = client.get("/customers", params={"q": "5678"}, headers=shop["owner"]).json()
    assert [row["name"] for row in search["customers"]] == ["Juanita Pérez"]
