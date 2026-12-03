"""Club de clientes: celular, compras y lo que más lleva cada socio."""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.customer import Customer
from app.models.sale import Sale, SaleItem, SaleStatus


class CustomerError(ValueError):
    """Error con mensaje para mostrar."""


def normalize_phone(raw: str) -> str:
    """Celular chileno a +56XXXXXXXXX. Acepta 9 1234 5678, +56 9 1234 5678, 56912345678…"""
    digits = re.sub(r"\D", "", raw or "")
    if digits.startswith("56") and len(digits) == 11:
        digits = digits[2:]
    if len(digits) == 8:
        # Muchos lo dictan sin el 9 inicial.
        digits = "9" + digits
    if len(digits) != 9 or digits[0] not in "23456789":
        raise CustomerError("Escribe el celular con 9 dígitos, por ejemplo 9 1234 5678")
    return f"+56{digits}"


def find_by_phone(db: Session, raw: str) -> Customer | None:
    return db.scalar(select(Customer).where(Customer.phone == normalize_phone(raw)))


@dataclass
class Stats:
    visits: int = 0
    total_clp: int = 0
    discount_clp: int = 0
    last_purchase_at: datetime | None = None


def stats_by_customer(db: Session, ids: list[UUID] | None = None) -> dict[UUID, Stats]:
    query = (
        select(
            Sale.customer_id,
            func.count(Sale.id),
            func.coalesce(func.sum(Sale.total_clp), 0),
            func.coalesce(func.sum(Sale.discount_clp), 0),
            func.max(Sale.completed_at),
        )
        .where(Sale.customer_id.is_not(None), Sale.status == SaleStatus.COMPLETED)
        .group_by(Sale.customer_id)
    )
    if ids is not None:
        query = query.where(Sale.customer_id.in_(ids))
    return {
        customer_id: Stats(int(visits), int(total), int(discount), last)
        for customer_id, visits, total, discount, last in db.execute(query).all()
    }


def top_products(db: Session, customer_id: UUID, limit: int = 8) -> list[tuple[str, float, int, int]]:
    """(producto, cantidad, veces, total) de lo que más compra el socio."""
    rows = db.execute(
        select(
            SaleItem.description_snapshot,
            func.sum(SaleItem.quantity),
            func.count(func.distinct(SaleItem.sale_id)),
            func.sum(SaleItem.line_total_clp),
        )
        .join(Sale, Sale.id == SaleItem.sale_id)
        .where(Sale.customer_id == customer_id, Sale.status == SaleStatus.COMPLETED)
        .group_by(SaleItem.description_snapshot)
        .order_by(func.count(func.distinct(SaleItem.sale_id)).desc(), func.sum(SaleItem.line_total_clp).desc())
        .limit(limit)
    ).all()
    return [(name, float(quantity), int(times), int(total)) for name, quantity, times, total in rows]


def recent_sales(db: Session, customer_id: UUID, limit: int = 10) -> list[Sale]:
    return list(
        db.scalars(
            select(Sale)
            .where(Sale.customer_id == customer_id, Sale.completed_at.is_not(None))
            .order_by(Sale.completed_at.desc())
            .limit(limit)
        ).all()
    )
