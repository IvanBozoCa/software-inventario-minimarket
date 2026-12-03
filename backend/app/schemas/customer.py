from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class CustomerCreate(BaseModel):
    phone: str = Field(min_length=8, max_length=20)
    name: str = Field(min_length=1, max_length=80)
    marketing_consent: bool = False


class CustomerUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    phone: str | None = Field(default=None, min_length=8, max_length=20)
    marketing_consent: bool | None = None
    active: bool | None = None


class CustomerBrief(BaseModel):
    """Lo que ve la caja al buscar un celular."""

    id: UUID
    name: str
    phone: str
    active: bool


class CustomerRead(CustomerBrief):
    marketing_consent: bool
    consent_at: datetime | None
    created_at: datetime
    created_by_name: str | None
    visits: int = 0
    total_clp: int = 0
    discount_clp: int = 0
    average_ticket_clp: int = 0
    last_purchase_at: datetime | None = None


class TopProduct(BaseModel):
    name: str
    quantity: float
    times: int
    total_clp: int


class CustomerSale(BaseModel):
    id: UUID
    completed_at: datetime | None
    total_clp: int
    discount_clp: int
    items: int
    voided: bool


class CustomerDetail(CustomerRead):
    top_products: list[TopProduct]
    recent_sales: list[CustomerSale]


class ClubSummary(BaseModel):
    members: int
    active_last_30_days: int
    with_consent: int
    customers: list[CustomerRead]
