"""Club de clientes: la caja inscribe y busca socios; el administrador ve sus compras."""

from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.dependencies import current_user, require_admin
from app.models.customer import Customer
from app.models.sale import Sale
from app.schemas.customer import (
    ClubSummary,
    CustomerBrief,
    CustomerCreate,
    CustomerDetail,
    CustomerRead,
    CustomerSale,
    CustomerUpdate,
    TopProduct,
)
from app.services import customers as club
from app.services.pos import utc_now
from app.services.users import CurrentUser

pos_router = APIRouter(prefix="/pos/customers", tags=["club"])
router = APIRouter(prefix="/customers", tags=["club"])


def _phone(raw: str) -> str:
    try:
        return club.normalize_phone(raw)
    except club.CustomerError as error:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(error)) from error


def _brief(customer: Customer) -> CustomerBrief:
    return CustomerBrief(id=customer.id, name=customer.name, phone=customer.phone, active=customer.active)


def _read(customer: Customer, stats: club.Stats | None) -> CustomerRead:
    stats = stats or club.Stats()
    return CustomerRead(
        id=customer.id,
        name=customer.name,
        phone=customer.phone,
        active=customer.active,
        marketing_consent=customer.marketing_consent,
        consent_at=customer.consent_at,
        created_at=customer.created_at,
        created_by_name=customer.created_by_name,
        visits=stats.visits,
        total_clp=stats.total_clp,
        discount_clp=stats.discount_clp,
        average_ticket_clp=round(stats.total_clp / stats.visits) if stats.visits else 0,
        last_purchase_at=stats.last_purchase_at,
    )


def _get(db: Session, customer_id: UUID) -> Customer:
    customer = db.get(Customer, customer_id)
    if customer is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Socio no encontrado")
    return customer


# --- Caja ---------------------------------------------------------------------


@pos_router.get("", response_model=CustomerBrief | None)
def lookup(phone: str = Query(min_length=8, max_length=20), db: Session = Depends(get_db)) -> CustomerBrief | None:
    """Busca un socio por celular; null si no está inscrito."""
    customer = db.scalar(select(Customer).where(Customer.phone == _phone(phone)))
    if customer is None or not customer.active:
        return None
    return _brief(customer)


@pos_router.post("", response_model=CustomerBrief, status_code=status.HTTP_201_CREATED)
def enroll(
    payload: CustomerCreate,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(current_user),
) -> CustomerBrief:
    phone = _phone(payload.phone)
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Escribe el nombre del socio")
    existing = db.scalar(select(Customer).where(Customer.phone == phone))
    if existing is not None:
        if existing.active:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail=f"Ese celular ya es socio: {existing.name}"
            )
        existing.active = True
        existing.name = name
        customer = existing
    else:
        customer = Customer(phone=phone, name=name, created_by_name=user.name)
        db.add(customer)
    customer.marketing_consent = payload.marketing_consent
    customer.consent_at = utc_now() if payload.marketing_consent else None
    db.commit()
    db.refresh(customer)
    return _brief(customer)


# --- Administración -----------------------------------------------------------


@router.get("", response_model=ClubSummary)
def list_customers(
    q: str | None = Query(default=None, max_length=80),
    db: Session = Depends(get_db),
    _: CurrentUser = Depends(require_admin),
) -> ClubSummary:
    customers = db.scalars(select(Customer).order_by(Customer.name)).all()
    stats = club.stats_by_customer(db)
    rows = [_read(customer, stats.get(customer.id)) for customer in customers]
    since = utc_now() - timedelta(days=30)
    summary = ClubSummary(
        members=sum(1 for row in rows if row.active),
        active_last_30_days=sum(
            1
            for row in rows
            if row.active and row.last_purchase_at is not None and _aware(row.last_purchase_at) >= since
        ),
        with_consent=sum(1 for row in rows if row.active and row.marketing_consent),
        customers=[],
    )
    if q:
        text = q.strip().lower()
        digits = "".join(ch for ch in text if ch.isdigit())
        rows = [row for row in rows if text in row.name.lower() or (digits and digits in row.phone)]
    # Primero los que compraron hace menos.
    rows.sort(key=lambda row: (not row.active, -(_aware(row.last_purchase_at).timestamp() if row.last_purchase_at else 0)))
    summary.customers = rows
    return summary


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


@router.get("/{customer_id}", response_model=CustomerDetail)
def customer_detail(
    customer_id: UUID,
    db: Session = Depends(get_db),
    _: CurrentUser = Depends(require_admin),
) -> CustomerDetail:
    customer = _get(db, customer_id)
    base = _read(customer, club.stats_by_customer(db, [customer.id]).get(customer.id))
    sales = club.recent_sales(db, customer.id)
    items = {
        sale.id: len(sale.items)
        for sale in db.scalars(
            select(Sale).options(selectinload(Sale.items)).where(Sale.id.in_([sale.id for sale in sales]))
        ).all()
    } if sales else {}
    return CustomerDetail(
        **base.model_dump(),
        top_products=[
            TopProduct(name=name, quantity=quantity, times=times, total_clp=total)
            for name, quantity, times, total in club.top_products(db, customer.id)
        ],
        recent_sales=[
            CustomerSale(
                id=sale.id,
                completed_at=sale.completed_at,
                total_clp=sale.total_clp,
                discount_clp=sale.discount_clp or 0,
                items=items.get(sale.id, 0),
                voided=sale.voided_at is not None,
            )
            for sale in sales
        ],
    )


@router.patch("/{customer_id}", response_model=CustomerRead)
def update_customer(
    customer_id: UUID,
    payload: CustomerUpdate,
    db: Session = Depends(get_db),
    _: CurrentUser = Depends(require_admin),
) -> CustomerRead:
    customer = _get(db, customer_id)
    if payload.name is not None:
        if not payload.name.strip():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Escribe el nombre del socio")
        customer.name = payload.name.strip()
    if payload.phone is not None:
        phone = _phone(payload.phone)
        other = db.scalar(select(Customer).where(Customer.phone == phone, Customer.id != customer.id))
        if other is not None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Ese celular ya es de {other.name}")
        customer.phone = phone
    if payload.marketing_consent is not None and payload.marketing_consent != customer.marketing_consent:
        customer.marketing_consent = payload.marketing_consent
        customer.consent_at = utc_now() if payload.marketing_consent else None
    if payload.active is not None:
        customer.active = payload.active
    db.commit()
    db.refresh(customer)
    return _read(customer, club.stats_by_customer(db, [customer.id]).get(customer.id))


@router.delete("/{customer_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_customer(
    customer_id: UUID,
    db: Session = Depends(get_db),
    _: CurrentUser = Depends(require_admin),
) -> None:
    """Borra los datos del socio (si lo pide). Sus ventas quedan, pero sin nombre."""
    customer = _get(db, customer_id)
    db.execute(update(Sale).where(Sale.customer_id == customer.id).values(customer_id=None))
    db.delete(customer)
    db.commit()
