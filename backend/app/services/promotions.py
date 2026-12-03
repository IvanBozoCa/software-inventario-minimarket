"""Ofertas propias: cuáles están vigentes y cuánto descuentan en un carro.

El cálculo es el mismo que hace la caja en el celular (frontend/src/offers.ts):
si se cambia aquí, hay que cambiarlo allá. Las pruebas de ambos lados usan los
mismos ejemplos.

Reglas:
- Una unidad recibe como máximo una oferta (las ofertas no se suman).
- Si varias ofertas calzan, se aplica primero la que más descuenta, luego la
  que más descuenta con lo que queda, y así (lo más conveniente para el cliente).
- En "N por $X" y "lleva N paga M" solo cuentan productos por unidad; las
  unidades se ordenan de la más cara a la más barata antes de armar grupos.
- Los productos sin precio en SIM (precio escrito en la caja) no entran en ofertas.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.promotion import Promotion, PromotionKind


@dataclass(frozen=True)
class Rule:
    id: str
    name: str
    kind: PromotionKind
    product_ids: frozenset[str]
    percent: Decimal | None = None
    price_clp: int | None = None
    take_quantity: int | None = None
    pay_quantity: int | None = None


@dataclass
class PoolItem:
    product_id: str
    unit_price: int
    quantity: Decimal
    whole: bool


@dataclass
class Applied:
    promotion_id: str
    name: str
    amount_clp: int
    product_ids: list[str] = field(default_factory=list)


def _money(value: Decimal) -> int:
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def _evaluate(rule: Rule, pool: dict[str, PoolItem]) -> tuple[int, dict[str, Decimal]]:
    """Descuento de la oferta con lo que queda del carro y qué cantidades usa."""
    eligible = [item for pid, item in pool.items() if pid in rule.product_ids and item.quantity > 0]
    used: dict[str, Decimal] = {}
    discount = 0

    if rule.kind == PromotionKind.PERCENT and rule.percent is not None:
        base = sum((_money(item.quantity * item.unit_price) for item in eligible), 0)
        discount = _money(Decimal(base) * rule.percent / 100)
        used = {item.product_id: item.quantity for item in eligible}
    elif rule.kind == PromotionKind.PRICE and rule.price_clp is not None:
        for item in eligible:
            if item.unit_price <= rule.price_clp:
                continue
            discount += _money(item.quantity * item.unit_price) - _money(item.quantity * rule.price_clp)
            used[item.product_id] = item.quantity
    elif rule.kind in (PromotionKind.BUNDLE_PRICE, PromotionKind.TAKE_PAY) and rule.take_quantity:
        size = rule.take_quantity
        units: list[tuple[int, str]] = []
        for item in eligible:
            if item.whole:
                units.extend([(item.unit_price, item.product_id)] * int(item.quantity))
        # De la más cara a la más barata; empate por producto para que el orden sea estable.
        units.sort(key=lambda unit: (-unit[0], unit[1]))
        for start in range(0, len(units) - size + 1, size):
            group = units[start : start + size]
            regular = sum(price for price, _ in group)
            if rule.kind == PromotionKind.BUNDLE_PRICE:
                saving = regular - (rule.price_clp or regular)
            else:
                free = size - (rule.pay_quantity or size)
                saving = sum(price for price, _ in group[size - free :]) if free > 0 else 0
            if saving <= 0:
                continue
            discount += saving
            for _, pid in group:
                used[pid] = used.get(pid, Decimal(0)) + 1
    return max(discount, 0), used


def compute_discounts(lines: list[PoolItem], rules: list[Rule]) -> list[Applied]:
    pool: dict[str, PoolItem] = {}
    for line in lines:
        if line.product_id in pool:
            pool[line.product_id].quantity += line.quantity
        else:
            pool[line.product_id] = PoolItem(line.product_id, line.unit_price, line.quantity, line.whole)

    applied: list[Applied] = []
    pending = list(rules)
    while pending:
        best: tuple[int, int, dict[str, Decimal]] | None = None
        for index, rule in enumerate(pending):
            amount, used = _evaluate(rule, pool)
            if amount > 0 and (best is None or amount > best[0]):
                best = (amount, index, used)
        if best is None:
            break
        amount, index, used = best
        rule = pending.pop(index)
        for pid, quantity in used.items():
            pool[pid].quantity -= quantity
        applied.append(Applied(rule.id, rule.name, amount, sorted(used)))
    return applied


# --- Base de datos ------------------------------------------------------------


def to_rule(promotion: Promotion) -> Rule:
    return Rule(
        id=str(promotion.id),
        name=promotion.name,
        kind=promotion.kind,
        product_ids=frozenset(str(product.id) for product in promotion.products),
        percent=Decimal(promotion.percent) if promotion.percent is not None else None,
        price_clp=promotion.price_clp,
        take_quantity=promotion.take_quantity,
        pay_quantity=promotion.pay_quantity,
    )


def active_promotions(db: Session, day: date) -> list[Promotion]:
    """Ofertas que valen el día indicado (hora de Chile), en orden estable."""
    return list(
        db.scalars(
            select(Promotion)
            .options(selectinload(Promotion.products))
            .where(
                Promotion.active.is_(True),
                Promotion.starts_on <= day,
                or_(Promotion.ends_on.is_(None), Promotion.ends_on >= day),
            )
            .order_by(Promotion.created_at, Promotion.id)
        ).all()
    )


def status_of(promotion: Promotion, day: date) -> str:
    if not promotion.active:
        return "PAUSED"
    if promotion.ends_on is not None and promotion.ends_on < day:
        return "ENDED"
    if promotion.starts_on > day:
        return "SCHEDULED"
    return "ACTIVE"


def product_ids(promotion: Promotion) -> list[UUID]:
    return [product.id for product in promotion.products]
