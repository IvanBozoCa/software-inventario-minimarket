from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.models.promotion import PromotionKind
from app.schemas.limits import MAX_PRICE_CLP


class PromotionWrite(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    kind: PromotionKind
    percent: Decimal | None = Field(default=None, gt=0, lt=100, max_digits=5, decimal_places=2)
    price_clp: int | None = Field(default=None, gt=0, le=MAX_PRICE_CLP)
    take_quantity: int | None = Field(default=None, ge=2, le=50)
    pay_quantity: int | None = Field(default=None, ge=1, le=49)
    starts_on: date
    ends_on: date | None = None
    active: bool = True
    members_only: bool = False
    product_ids: list[UUID] = Field(min_length=1, max_length=300)

    @model_validator(mode="after")
    def check_kind(self) -> "PromotionWrite":
        self.name = self.name.strip()
        if not self.name:
            raise ValueError("Escribe el nombre de la oferta")
        if self.ends_on is not None and self.ends_on < self.starts_on:
            raise ValueError("La fecha de término no puede ser anterior a la de inicio")
        kind = self.kind
        if kind == PromotionKind.PERCENT:
            if self.percent is None:
                raise ValueError("Escribe el porcentaje de descuento")
            self.price_clp = self.take_quantity = self.pay_quantity = None
        elif kind == PromotionKind.PRICE:
            if self.price_clp is None:
                raise ValueError("Escribe el precio oferta")
            self.percent = self.take_quantity = self.pay_quantity = None
        elif kind == PromotionKind.BUNDLE_PRICE:
            if self.take_quantity is None or self.price_clp is None:
                raise ValueError("Escribe cuántas unidades y el precio del pack")
            self.percent = self.pay_quantity = None
        elif kind == PromotionKind.TAKE_PAY:
            if self.take_quantity is None or self.pay_quantity is None:
                raise ValueError("Escribe cuántas lleva y cuántas paga")
            if self.pay_quantity >= self.take_quantity:
                raise ValueError("Debe pagar menos unidades de las que lleva (ej.: lleva 2, paga 1)")
            self.percent = self.price_clp = None
        self.product_ids = list(dict.fromkeys(self.product_ids))
        return self


class PromotionProduct(BaseModel):
    id: UUID
    name: str
    sale_price_clp: int | None


class PromotionRead(BaseModel):
    id: UUID
    name: str
    kind: PromotionKind
    percent: Decimal | None
    price_clp: int | None
    take_quantity: int | None
    pay_quantity: int | None
    starts_on: date
    ends_on: date | None
    active: bool
    members_only: bool = False
    status: str
    created_by_name: str | None
    created_at: datetime
    products: list[PromotionProduct]
    times_used: int = 0
    discount_total_clp: int = 0


class ActivePromotion(BaseModel):
    """Lo mínimo para que la caja calcule los descuentos sin preguntar al servidor."""

    id: UUID
    name: str
    kind: PromotionKind
    percent: Decimal | None
    price_clp: int | None
    take_quantity: int | None
    pay_quantity: int | None
    members_only: bool = False
    product_ids: list[UUID]
