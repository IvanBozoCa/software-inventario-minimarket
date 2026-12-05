from decimal import Decimal

from app.models import Product
from app.models.product import ContentUnit
from app.services.pos import product_label


def test_label_does_not_repeat_brand_or_content_already_in_name():
    product = Product(name="Coca-Cola Original 1,5 L", brand="Coca-Cola", content_amount=Decimal("1.5"), content_unit=ContentUnit.L)
    assert product_label(product) == "Coca-Cola Original 1,5 L"


def test_label_adds_brand_missing_from_name():
    product = Product(name="Leche entera", brand="Colún", content_amount=Decimal("1"), content_unit=ContentUnit.L)
    assert product_label(product) == "Leche entera Colún 1 L"
