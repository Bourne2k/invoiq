import os
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATABASE_URL = os.environ.get("INVOIQ_DATABASE_URL", f"sqlite:///{os.path.join(BASE_DIR, 'invoiq.db')}")
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql+psycopg2://", 1)
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg2://", 1)

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, pool_pre_ping=True, future=True)

if DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()


def ensure_schema_upgrades():
    """Safely add new columns to existing SQLite or PostgreSQL databases without losing user data."""
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    is_sqlite = DATABASE_URL.startswith("sqlite")
    upgrades = {
        "business_profiles": [
            ("upi_id", "VARCHAR(120) DEFAULT ''"),
            ("upi_qr_lock_amount", "BOOLEAN DEFAULT 1 NOT NULL" if is_sqlite else "BOOLEAN DEFAULT TRUE NOT NULL"),
            ("lut_arn", "VARCHAR(80) DEFAULT ''"),
            ("bank_details", "TEXT DEFAULT ''"),
        ],
        "clients": [
            ("country", "VARCHAR(80) DEFAULT 'India' NOT NULL"),
            ("default_currency", "VARCHAR(10) DEFAULT ''"),
        ],
        "invoices": [
            ("supply_type", "VARCHAR(30) DEFAULT 'domestic' NOT NULL"),
            ("exchange_rate", "FLOAT DEFAULT 1.0 NOT NULL"),
            ("parent_invoice_id", "INTEGER"),
            ("credit_reason", "VARCHAR(200) DEFAULT ''"),
            ("cart_discount_pct", "FLOAT DEFAULT 0.0 NOT NULL"),
        ],
    }
    with engine.begin() as conn:
        for table, cols in upgrades.items():
            if table not in tables:
                continue
            existing = {c["name"] for c in inspector.get_columns(table)}
            for col_name, col_def in cols:
                if col_name not in existing:
                    if is_sqlite:
                        conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def}"))
                    else:
                        conn.execute(text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {col_name} {col_def}"))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
