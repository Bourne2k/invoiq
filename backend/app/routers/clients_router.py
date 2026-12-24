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
from ..models import AuditLog, BusinessProfile, Client, User
from ..schemas import ClientCreate, ClientOut, ClientUpdate

router = APIRouter(prefix="/api/businesses/{business_id}/clients", tags=["Clients"])


def _verify_biz(db: Session, business_id: int, user_id: int) -> BusinessProfile:
    biz = db.query(BusinessProfile).filter(
        BusinessProfile.id == business_id, BusinessProfile.user_id == user_id
    ).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business workspace not found")
    return biz


@router.get("", response_model=List[ClientOut])
def list_clients(
    business_id: int,
    q: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    query = db.query(Client).filter(Client.business_id == business_id)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter((Client.name.ilike(like)) | (Client.company_name.ilike(like)) | (Client.email.ilike(like)))
    return query.order_by(Client.name.asc()).all()


@router.post("", response_model=ClientOut)
def create_client(
    business_id: int,
    payload: ClientCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    client = Client(business_id=business_id, **payload.model_dump())
    db.add(client)
    db.flush()
    db.add(AuditLog(
        business_id=business_id,
        user_id=current_user.id,
        action="CREATE_CLIENT",
        entity_type="client",
        entity_id=client.id,
        details_json=json.dumps({"name": client.name, "country": client.country}),
    ))
    db.commit()
    db.refresh(client)
    bump_business_cache(business_id)
    return client


@router.put("/{client_id}", response_model=ClientOut)
def update_client(
    business_id: int,
    client_id: int,
    payload: ClientUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    client = db.query(Client).filter(Client.id == client_id, Client.business_id == business_id).first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(client, k, v)
    db.commit()
    db.refresh(client)
    bump_business_cache(business_id)
    return client


@router.delete("/{client_id}")
def delete_client(
    business_id: int,
    client_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    client = db.query(Client).filter(Client.id == client_id, Client.business_id == business_id).first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")
    try:
        db.delete(client)
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(status_code=400, detail="Cannot delete client with existing invoices")
    bump_business_cache(business_id)
    return {"status": "deleted"}


@router.get("/export.csv")
def export_clients_csv(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    clients = db.query(Client).filter(Client.business_id == business_id).order_by(Client.name.asc()).all()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["name", "company_name", "email", "phone", "country", "state_code", "default_currency", "tax_id", "billing_address", "credit_limit"])
    for c in clients:
        w.writerow([sanitize_csv_cell(x) for x in [c.name, c.company_name, c.email, c.phone, c.country, c.state_code, c.default_currency, c.tax_id, c.billing_address, c.credit_limit]])
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=invoiq_clients.csv"},
    )


_MAX_CSV_BYTES = 2 * 1024 * 1024


def _clean_import_text(val: Optional[str]) -> str:
    s = (val or "").strip()
    if len(s) >= 2 and s[0] == "'" and s[1] in ("=", "+", "-", "@"):
        return s[1:]
    return s


def _safe_float(val: Optional[str], default: float = 0.0) -> float:
    if val is None or str(val).strip() == "":
        return default
    cleaned = str(val).replace(",", "").strip()
    try:
        num = float(cleaned)
        return num if num >= 0 and num == num else default
    except ValueError:
        return default


@router.post("/import-csv")
async def import_clients_csv(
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
        db.add(Client(
            business_id=business_id,
            name=name[:140],
            company_name=_clean_import_text(row.get("company_name"))[:180],
            email=_clean_import_text(row.get("email"))[:180],
            phone=_clean_import_text(row.get("phone"))[:40],
            country=(_clean_import_text(row.get("country")) or "India")[:80],
            state_code=(_clean_import_text(row.get("state_code")) or "24")[:10],
            default_currency=_clean_import_text(row.get("default_currency")).upper()[:10],
            tax_id=_clean_import_text(row.get("tax_id")).upper()[:60],
            billing_address=_clean_import_text(row.get("billing_address")),
            credit_limit=_safe_float(row.get("credit_limit"), 0.0),
        ))
        created += 1
    db.add(AuditLog(
        business_id=business_id,
        user_id=current_user.id,
        action="IMPORT_CLIENTS_CSV",
        entity_type="client",
        details_json=json.dumps({"imported": created, "skipped": skipped}),
    ))
    db.commit()
    bump_business_cache(business_id)
    return {"imported": created, "skipped": skipped}
