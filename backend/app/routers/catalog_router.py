import csv
import io
import json
from typing import List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from ..analytics.cache import bump_business_cache
from ..auth import get_current_user
from ..business_configs import sanitize_csv_cell
from ..database import get_db
from ..models import AuditLog, BusinessProfile, CatalogItem, User
from ..schemas import CatalogItemCreate, CatalogItemOut, CatalogItemUpdate

router = APIRouter(prefix="/api/businesses/{business_id}/catalog", tags=["Catalog & Inventory"])


def _verify_biz(db: Session, business_id: int, user_id: int) -> BusinessProfile:
    biz = db.query(BusinessProfile).filter(
        BusinessProfile.id == business_id, BusinessProfile.user_id == user_id
    ).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business workspace not found")
    return biz


@router.get("", response_model=List[CatalogItemOut])
def list_catalog(
    business_id: int,
    q: Optional[str] = None,
    low_stock_only: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    query = db.query(CatalogItem).filter(CatalogItem.business_id == business_id)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(
            (CatalogItem.name.ilike(like)) | (CatalogItem.sku_or_code.ilike(like)) | (CatalogItem.category.ilike(like))
        )
    if low_stock_only:
        query = query.filter(CatalogItem.stock_qty <= CatalogItem.reorder_level)
    return query.order_by(CatalogItem.name.asc()).all()


@router.post("", response_model=CatalogItemOut)
def create_catalog_item(
    business_id: int,
    payload: CatalogItemCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    item = CatalogItem(business_id=business_id, **payload.model_dump())
    db.add(item)
    db.flush()
    db.add(AuditLog(
        business_id=business_id,
        user_id=current_user.id,
        action="CREATE_CATALOG_ITEM",
        entity_type="catalog_item",
        entity_id=item.id,
        details_json=json.dumps({"name": item.name, "sku": item.sku_or_code}),
    ))
    db.commit()
    db.refresh(item)
    bump_business_cache(business_id)
    return item


@router.put("/{item_id}", response_model=CatalogItemOut)
def update_catalog_item(
    business_id: int,
    item_id: int,
    payload: CatalogItemUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    item = db.query(CatalogItem).filter(CatalogItem.id == item_id, CatalogItem.business_id == business_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Catalog item not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(item, k, v)
    db.commit()
    db.refresh(item)
    bump_business_cache(business_id)
    return item


@router.delete("/{item_id}")
def delete_catalog_item(
    business_id: int,
    item_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    item = db.query(CatalogItem).filter(CatalogItem.id == item_id, CatalogItem.business_id == business_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Catalog item not found")
    db.delete(item)
    db.commit()
    bump_business_cache(business_id)
    return {"status": "deleted"}


@router.get("/export.csv")
def export_catalog_csv(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    items = db.query(CatalogItem).filter(CatalogItem.business_id == business_id).order_by(CatalogItem.name.asc()).all()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["sku_or_code", "hsn_sac_code", "name", "category", "item_type", "unit_price", "unit_cost_cogs", "default_tax_rate", "stock_qty", "reorder_level"])
    for it in items:
        w.writerow([sanitize_csv_cell(x) for x in [it.sku_or_code, it.hsn_sac_code, it.name, it.category, it.item_type, it.unit_price, it.unit_cost_cogs, it.default_tax_rate, it.stock_qty, it.reorder_level]])
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=invoiq_catalog.csv"},
    )


_MAX_CSV_BYTES = 2 * 1024 * 1024


def _clean_import_text(val: Optional[str]) -> str:
    s = (val or "").strip()
    if len(s) >= 2 and s[0] == "'" and s[1] in ("=", "+", "-", "@"):
        return s[1:]
    return s


def _safe_float(val: Optional[str], default: float = 0.0, allow_neg: bool = False) -> float:
    if val is None or str(val).strip() == "":
        return default
    cleaned = str(val).replace(",", "").strip()
    try:
        num = float(cleaned)
        if num != num:
            return default
        if not allow_neg and num < 0:
            return default
        return num
    except ValueError:
        return default


@router.post("/import-csv")
async def import_catalog_csv(
    business_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    raw_bytes = await file.read(_MAX_CSV_BYTES + 1)
    if len(raw_bytes) > _MAX_CSV_BYTES:
        raise HTTPException(status_code=400, detail="CSV file exceeds 2 MB limit.")
    raw = raw_bytes.decode("utf-8-sig", errors="ignore")
    reader = csv.DictReader(io.StringIO(raw))
    created = 0
    skipped = 0
    for row in reader:
        name = _clean_import_text(row.get("name"))
        if not name:
            skipped += 1
            continue
        db.add(CatalogItem(
            business_id=business_id,
            sku_or_code=_clean_import_text(row.get("sku_or_code"))[:60],
            hsn_sac_code=_clean_import_text(row.get("hsn_sac_code"))[:30],
            name=name[:180],
            description=_clean_import_text(row.get("description")),
            category=(_clean_import_text(row.get("category")) or "General")[:100],
            item_type=(_clean_import_text(row.get("item_type")) or "product")[:30],
            unit_price=_safe_float(row.get("unit_price"), 0.0),
            unit_cost_cogs=_safe_float(row.get("unit_cost_cogs"), 0.0),
            default_tax_rate=min(100.0, _safe_float(row.get("default_tax_rate"), 18.0)),
            stock_qty=_safe_float(row.get("stock_qty"), 0.0, allow_neg=True),
            reorder_level=_safe_float(row.get("reorder_level"), 5.0),
        ))
        created += 1
    db.add(AuditLog(
        business_id=business_id,
        user_id=current_user.id,
        action="IMPORT_CATALOG_CSV",
        entity_type="catalog_item",
        details_json=json.dumps({"imported": created, "skipped": skipped}),
    ))
    db.commit()
    bump_business_cache(business_id)
    return {"imported": created, "skipped": skipped}
