"""Ofertas propias del minimarket y descuentos aplicados en cada venta."""

from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from enum import Enum as PythonEnum
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Table,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.product import Product


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class PromotionKind(str, PythonEnum):
    # 20 % de descuento en los productos de la oferta.
    PERCENT = "PERCENT"
    # Precio oferta por unidad (o por kilo): Coca-Cola 3 L a $2.990.
    PRICE = "PRICE"
    # N unidades por $X, mezclando los productos de la oferta: 2 por $3.000.
    BUNDLE_PRICE = "BUNDLE_PRICE"
    # Lleva N y paga M (2x1, 3x2): las más baratas de cada grupo salen gratis.
    TAKE_PAY = "TAKE_PAY"


promotion_products = Table(
    "promotion_products",
    Base.metadata,
    Column("promotion_id", Uuid(as_uuid=True), ForeignKey("promotions.id"), primary_key=True),
    Column("product_id", Uuid(as_uuid=True), ForeignKey("products.id"), primary_key=True, index=True),
)


class Promotion(Base):
    __tablename__ = "promotions"
    __table_args__ = (
        CheckConstraint("length(trim(name)) > 0", name="ck_promotions_name_not_blank"),
        CheckConstraint("percent IS NULL OR (percent > 0 AND percent < 100)", name="ck_promotions_percent_range"),
        CheckConstraint("price_clp IS NULL OR price_clp > 0", name="ck_promotions_price_positive"),
        CheckConstraint("take_quantity IS NULL OR take_quantity >= 2", name="ck_promotions_take_quantity"),
        CheckConstraint(
            "pay_quantity IS NULL OR (pay_quantity >= 1 AND pay_quantity < take_quantity)",
            name="ck_promotions_pay_quantity",
        ),
        CheckConstraint("ends_on IS NULL OR ends_on >= starts_on", name="ck_promotions_dates"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    kind: Mapped[PromotionKind] = mapped_column(
        Enum(PromotionKind, native_enum=False, create_constraint=True, name="promotion_kind", length=16),
        nullable=False,
    )
    percent: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)
    price_clp: Mapped[int | None] = mapped_column(Integer, nullable=True)
    take_quantity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    pay_quantity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Días en hora de Chile, ambos incluidos. Sin término: hasta que se pause.
    starts_on: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    ends_on: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    # Solo vale si en la caja se indicó un socio del club.
    members_only: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="0")
    created_by_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    products: Mapped[list[Product]] = relationship(
        "Product", secondary=promotion_products, order_by="Product.name"
    )


class SaleDiscount(Base):
    """Descuento de una oferta en una venta (se guarda el nombre tal como estaba)."""

    __tablename__ = "sale_discounts"
    __table_args__ = (CheckConstraint("amount_clp > 0", name="ck_sale_discounts_amount_positive"),)

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    sale_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("sales.id"), nullable=False, index=True)
    promotion_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("promotions.id"), nullable=True, index=True
    )
    description: Mapped[str] = mapped_column(String(200), nullable=False)
    amount_clp: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
