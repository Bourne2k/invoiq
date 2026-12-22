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


@router.post("/import-csv")
async def import_clients_csv(
    business_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    raw = (await file.read()).decode("utf-8", errors="ignore")
    reader = csv.DictReader(io.StringIO(raw))
    created = 0
    for row in reader:
        name = (row.get("name") or "").strip()
        if not name:
            continue
        db.add(Client(
            business_id=business_id,
            name=name,
            company_name=(row.get("company_name") or "").strip(),
            email=(row.get("email") or "").strip(),
            phone=(row.get("phone") or "").strip(),
            country=(row.get("country") or "India").strip(),
            state_code=(row.get("state_code") or "24").strip(),
            default_currency=(row.get("default_currency") or "").strip(),
            tax_id=(row.get("tax_id") or "").strip(),
            billing_address=(row.get("billing_address") or "").strip(),
            credit_limit=float(row.get("credit_limit") or 0),
        ))
        created += 1
    db.commit()
    bump_business_cache(business_id)
    return {"imported": created}
