"""Pantalla Ofertas: el administrador crea, pausa y termina ofertas propias."""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.dependencies import require_admin
from app.models.product import Product
from app.models.promotion import Promotion, SaleDiscount
from app.models.sale import Sale, SaleStatus
from app.schemas.promotion import PromotionProduct, PromotionRead, PromotionWrite
from app.services import pos, promotions
from app.services.users import CurrentUser

router = APIRouter(prefix="/promotions", tags=["promotions"])


def _usage(db: Session, ids: list[UUID]) -> dict[UUID, tuple[int, int]]:
    if not ids:
        return {}
    rows = db.execute(
        select(SaleDiscount.promotion_id, func.count(SaleDiscount.id), func.coalesce(func.sum(SaleDiscount.amount_clp), 0))
        .join(Sale, Sale.id == SaleDiscount.sale_id)
        .where(SaleDiscount.promotion_id.in_(ids), Sale.status != SaleStatus.VOIDED)
        .group_by(SaleDiscount.promotion_id)
    ).all()
    return {promotion_id: (int(count), int(total)) for promotion_id, count, total in rows}


def _read(promotion: Promotion, usage: dict[UUID, tuple[int, int]]) -> PromotionRead:
    used, total = usage.get(promotion.id, (0, 0))
    return PromotionRead(
        id=promotion.id,
        name=promotion.name,
        kind=promotion.kind,
        percent=promotion.percent,
        price_clp=promotion.price_clp,
        take_quantity=promotion.take_quantity,
        pay_quantity=promotion.pay_quantity,
        starts_on=promotion.starts_on,
        ends_on=promotion.ends_on,
        active=promotion.active,
        members_only=promotion.members_only,
        status=promotions.status_of(promotion, pos.today()),
        created_by_name=promotion.created_by_name,
        created_at=promotion.created_at,
        products=[
            PromotionProduct(id=product.id, name=pos.product_label(product), sale_price_clp=product.sale_price_clp)
            for product in promotion.products
        ],
        times_used=used,
        discount_total_clp=total,
    )


def _get(db: Session, promotion_id: UUID) -> Promotion:
    promotion = db.scalar(
        select(Promotion).options(selectinload(Promotion.products)).where(Promotion.id == promotion_id)
    )
    if promotion is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Oferta no encontrada")
    return promotion


def _apply(db: Session, promotion: Promotion, payload: PromotionWrite) -> None:
    products = db.scalars(select(Product).where(Product.id.in_(payload.product_ids))).all()
    if len(products) != len(payload.product_ids):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uno de los productos ya no existe")
    promotion.name = payload.name
    promotion.kind = payload.kind
    promotion.percent = payload.percent
    promotion.price_clp = payload.price_clp
    promotion.take_quantity = payload.take_quantity
    promotion.pay_quantity = payload.pay_quantity
    promotion.starts_on = payload.starts_on
    promotion.ends_on = payload.ends_on
    promotion.active = payload.active
    promotion.members_only = payload.members_only
    promotion.products = list(products)


@router.get("", response_model=list[PromotionRead])
def list_promotions(db: Session = Depends(get_db)) -> list[PromotionRead]:
    rows = db.scalars(
        select(Promotion).options(selectinload(Promotion.products)).order_by(Promotion.created_at.desc())
    ).all()
    usage = _usage(db, [row.id for row in rows])
    order = {"ACTIVE": 0, "SCHEDULED": 1, "PAUSED": 2, "ENDED": 3}
    result = [_read(row, usage) for row in rows]
    return sorted(result, key=lambda item: order[item.status])


@router.post("", response_model=PromotionRead, status_code=status.HTTP_201_CREATED)
def create_promotion(
    payload: PromotionWrite,
    db: Session = Depends(get_db),
    admin: CurrentUser = Depends(require_admin),
) -> PromotionRead:
    promotion = Promotion(created_by_name=admin.name)
    _apply(db, promotion, payload)
    db.add(promotion)
    db.commit()
    return _read(_get(db, promotion.id), {})


@router.put("/{promotion_id}", response_model=PromotionRead)
def update_promotion(
    promotion_id: UUID,
    payload: PromotionWrite,
    db: Session = Depends(get_db),
    _: CurrentUser = Depends(require_admin),
) -> PromotionRead:
    promotion = _get(db, promotion_id)
    _apply(db, promotion, payload)
    db.commit()
    return _read(_get(db, promotion_id), _usage(db, [promotion_id]))


@router.delete("/{promotion_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_promotion(
    promotion_id: UUID,
    db: Session = Depends(get_db),
    _: CurrentUser = Depends(require_admin),
) -> None:
    promotion = _get(db, promotion_id)
    used = db.scalar(select(func.count(SaleDiscount.id)).where(SaleDiscount.promotion_id == promotion_id))
    if used:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Esta oferta ya se usó en ventas: no se puede borrar, pero puedes pausarla.",
        )
    promotion.products = []
    db.delete(promotion)
    db.commit()
