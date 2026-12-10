from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from database import get_connection
import hashlib
import secrets
import hmac

app = FastAPI(
    title="Complaint & Maintenance System",
    description="API for resident complaints and maintenance management",
    version="1.0.0"
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
# Request models
class UserRegister(BaseModel):
    name: str
    email: str
    password: str

class UserLogin(BaseModel):
    email: str
    password: str

class ComplaintCreate(BaseModel):
    title: str
    description: str
    unit_id: int
    user_id: int


# Password security
def hash_password(password):
    salt = secrets.token_bytes(16)
    hashed = hashlib.pbkdf2_hmac(
        "sha256", password.encode(), salt, 600000
    )
    return salt.hex() + "$" + hashed.hex()


def verify_password(password, stored_hash):
    salt_hex, hash_hex = stored_hash.split("$")
    salt = bytes.fromhex(salt_hex)

    new_hash = hashlib.pbkdf2_hmac(
        "sha256", password.encode(), salt, 600000
    )

    return hmac.compare_digest(new_hash.hex(), hash_hex)


# Home
@app.get("/")
def home():
    return {"message": "Complaint Maintenance System is running!"}


# Health check
@app.get("/health")
def health_check():
    return {"status": "healthy"}


# Database test
@app.get("/test-db")
def test_database():
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
        return {"message": "PostgreSQL connected successfully!"}
    except Exception:
        raise HTTPException(status_code=500, detail="Database connection failed")


# User registration
@app.post("/register")
def register_user(user: UserRegister):
    if len(user.password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Password must contain at least 8 characters"
        )

    password_hash = hash_password(user.password)

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT id FROM users WHERE email = %s",
                    (user.email,)
                )

                if cur.fetchone():
                    raise HTTPException(
                        status_code=400,
                        detail="Email already registered"
                    )

                cur.execute(
                    """
                    INSERT INTO users (name, email, password_hash, role)
                    VALUES (%s, %s, %s, %s)
                    RETURNING id
                    """,
                    (user.name, user.email, password_hash, "resident")
                )

                user_id = cur.fetchone()[0]

        return {
            "message": "Registration successful",
            "user_id": user_id
        }

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=500, detail="Registration failed")


# User login
@app.post("/login")
def login_user(user: UserLogin):
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT id, name, password_hash, role FROM users WHERE email = %s",
                    (user.email,)
                )
                result = cur.fetchone()

        if not result or not verify_password(user.password, result[2]):
            raise HTTPException(
                status_code=401,
                detail="Invalid email or password"
            )

        return {
            "message": "Login successful",
            "user_id": result[0],
            "name": result[1],
            "role": result[3]
        }

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=500, detail="Login failed")
@app.post("/complaints")
def create_complaint(complaint: ComplaintCreate):
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO tickets
                    (unit_id, user_id, title, description)
                    VALUES (%s, %s, %s, %s)
                    RETURNING id
                    """,
                    (
                        complaint.unit_id,
                        complaint.user_id,
                        complaint.title,
                        complaint.description
                    )
                )
                ticket_id = cur.fetchone()[0]

        return {
            "message": "Complaint submitted successfully",
            "ticket_id": ticket_id
        }

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not submit complaint. Check the user and unit IDs."
        )
@app.get("/complaints")
def get_complaints():
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT id, unit_id, user_id, title,
                           description, status, created_at
                    FROM tickets
                    ORDER BY created_at DESC
                """)
                rows = cur.fetchall()

        complaints = []
        for row in rows:
            complaints.append({
                "ticket_id": row[0],
                "unit_id": row[1],
                "user_id": row[2],
                "title": row[3],
                "description": row[4],
                "status": row[5],
                "created_at": str(row[6])
            })

        return {"complaints": complaints}

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve complaints"
        )
class ComplaintUpdate(BaseModel):
    status: str


@app.put("/complaints/{ticket_id}")
def update_complaint(ticket_id: int, update: ComplaintUpdate):
    if update.status not in ["open", "in_progress", "resolved"]:
        raise HTTPException(
            status_code=400,
            detail="Invalid complaint status"
        )

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE tickets
                    SET status = %s
                    WHERE id = %s
                    RETURNING id
                    """,
                    (update.status, ticket_id)
                )
                result = cur.fetchone()

        if not result:
            raise HTTPException(
                status_code=404,
                detail="Complaint not found"
            )

        return {
            "message": "Complaint status updated successfully",
            "ticket_id": ticket_id,
            "status": update.status
        }

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not update complaint status"
        )
    
class ComplaintAssign(BaseModel):
    staff_id: int


@app.put("/complaints/{ticket_id}/assign")
def assign_complaint(ticket_id: int, assignment: ComplaintAssign):
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT id FROM users WHERE id = %s AND role = %s",
                    (assignment.staff_id, "staff")
                )

                if not cur.fetchone():
                    raise HTTPException(
                        status_code=404,
                        detail="Staff member not found"
                    )

                cur.execute(
                    """
                    UPDATE tickets
                    SET assigned_to = %s
                    WHERE id = %s
                    RETURNING id
                    """,
                    (assignment.staff_id, ticket_id)
                )

                result = cur.fetchone()

                if not result:
                    raise HTTPException(
                        status_code=404,
                        detail="Complaint not found"
                    )

        return {
            "message": "Complaint assigned successfully",
            "ticket_id": ticket_id,
            "assigned_to": assignment.staff_id
        }

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not assign complaint"
        )
@app.get("/staff/{staff_id}/complaints")
def get_staff_complaints(staff_id: int):
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, title, description, status, created_at
                    FROM tickets
                    WHERE assigned_to = %s
                    ORDER BY created_at DESC
                    """,
                    (staff_id,)
                )

                rows = cur.fetchall()

        complaints = []

        for row in rows:
            complaints.append({
                "ticket_id": row[0],
                "title": row[1],
                "description": row[2],
                "status": row[3],
                "created_at": str(row[4])
            })

        return {"complaints": complaints}

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve staff complaints"
        )