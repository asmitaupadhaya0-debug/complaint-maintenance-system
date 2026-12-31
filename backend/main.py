
import os
import hmac
import hashlib
from datetime import datetime

from fastapi import FastAPI, HTTPException, UploadFile, File, Form
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv
import ollama

from database import get_connection

load_dotenv()

app = FastAPI()

# -------------------------------
# CORS SETTINGS
# -------------------------------

FRONTEND_URL = os.getenv("FRONTEND_URL")

allowed_origins = ["http://localhost:5173"]

if FRONTEND_URL:
    allowed_origins.append(FRONTEND_URL.rstrip("/"))

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# -------------------------------
# PHOTO SETTINGS
# -------------------------------

UPLOAD_FOLDER = "uploads"
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

BASE_URL = os.getenv(
    "BACKEND_URL",
    "http://127.0.0.1:8000"
).rstrip("/")

app.mount(
    "/uploads",
    StaticFiles(directory=UPLOAD_FOLDER),
    name="uploads"
)


def get_photo_url(ticket_id, prefix="ticket"):
    for extension in [".jpg", ".png", ".webp"]:
        filename = f"{prefix}_{ticket_id}{extension}"
        path = os.path.join(UPLOAD_FOLDER, filename)

        if os.path.exists(path):
            return f"{BASE_URL}/uploads/{filename}"

    return None


def get_complaint_photos(ticket_id):
    return {
        "photo_url": get_photo_url(ticket_id, "ticket"),
        "completion_photo_url": get_photo_url(
            ticket_id, "completion_ticket"
        )
    }


# -------------------------------
# COMPLAINT ESCALATION SYSTEM
# -------------------------------

def get_escalation_info(
    status,
    created_at,
    assigned_to,
    assigned_at,
    status_updated_at
):
    now = datetime.now()

    def hours_since(timestamp):
        if not timestamp:
            return 0

        current_time = (
            datetime.now(timestamp.tzinfo)
            if timestamp.tzinfo
            else now
        )

        return max(
            0,
            (current_time - timestamp).total_seconds() / 3600
        )

    if status == "resolved":
        return {
            "is_overdue": False,
            "escalation_status": "resolved",
            "escalation_message": "Complaint resolved.",
            "hours_elapsed": 0
        }

    if not assigned_to:
        elapsed = hours_since(created_at)

        if elapsed >= 24:
            return {
                "is_overdue": True,
                "escalation_status": "overdue_unassigned",
                "escalation_message":
                    "Admin attention required: complaint has not been assigned.",
                "hours_elapsed": round(elapsed, 1)
            }

    elif status == "open":
        elapsed = hours_since(assigned_at or created_at)

        if elapsed >= 24:
            return {
                "is_overdue": True,
                "escalation_status": "overdue_not_started",
                "escalation_message":
                    "Staff attention required: assigned complaint has not been started.",
                "hours_elapsed": round(elapsed, 1)
            }

    elif status == "in_progress":
        elapsed = hours_since(
            status_updated_at or assigned_at or created_at
        )

        if elapsed >= 48:
            return {
                "is_overdue": True,
                "escalation_status": "overdue_no_progress",
                "escalation_message":
                    "Admin attention required: no status update for 48 hours.",
                "hours_elapsed": round(elapsed, 1)
            }

    return {
        "is_overdue": False,
        "escalation_status": "on_track",
        "escalation_message": "Complaint is within the response period.",
        "hours_elapsed": 0
    }


# -------------------------------
# PASSWORD FUNCTIONS
# -------------------------------

def hash_password(password):
    salt = os.urandom(16)

    password_hash = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode(),
        salt,
        600000
    )

    return salt.hex() + ":" + password_hash.hex()


def verify_password(password, stored_password):
    try:
        if ":" in stored_password:
            salt_hex, hash_hex = stored_password.split(":")
        elif "$" in stored_password:
            salt_hex, hash_hex = stored_password.split("$")
        else:
            return False

        salt = bytes.fromhex(salt_hex)

        for iterations in (600000, 100000):
            password_hash = hashlib.pbkdf2_hmac(
                "sha256",
                password.encode(),
                salt,
                iterations
            )

            if hmac.compare_digest(
                password_hash.hex(),
                hash_hex
            ):
                return True

        return False

    except Exception:
        return False


# -------------------------------
# AI COMPLAINT CATEGORIZATION
# -------------------------------

def categorize_complaint(title, description):
    try:
        response = ollama.chat(
            model="llama3.2:1b",
            messages=[
                {
                    "role": "system",
                    "content": (
                        "Classify the complaint into exactly one category: "
                        "Plumbing, Electrical, Cleaning, Other. "
                        "Return only the category name."
                    )
                },
                {
                    "role": "user",
                    "content": f"Title: {title}\nDescription: {description}"
                }
            ]
        )

        result = response["message"]["content"].strip().lower()

        categories = {
            "plumbing": "Plumbing",
            "electrical": "Electrical",
            "cleaning": "Cleaning",
            "other": "Other"
        }

        if result in categories:
            return categories[result]

    except Exception as e:
        print("AI unavailable:", e)

    text = (title + " " + description).lower()

    plumbing_words = [
        "leak", "leaking", "pipe", "water", "tap",
        "plumbing", "drain", "drainage", "toilet",
        "faucet", "bathroom", "clog", "overflow"
    ]

    electrical_words = [
        "light", "bulb", "electric", "electricity",
        "switch", "power", "wiring", "fan",
        "socket", "plug", "voltage", "short circuit",
        "current", "electrician"
    ]

    cleaning_words = [
        "clean", "cleaning", "garbage", "dust",
        "waste", "trash", "dirty", "smell",
        "rubbish", "sanitation", "sweeping",
        "mosquito", "pest"
    ]

    if any(word in text for word in plumbing_words):
        return "Plumbing"

    if any(word in text for word in electrical_words):
        return "Electrical"

    if any(word in text for word in cleaning_words):
        return "Cleaning"

    return "Other"


# -------------------------------
# PHOTO VALIDATION AND STORAGE
# -------------------------------

ALLOWED_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp"
}

MAX_PHOTO_SIZE = 5 * 1024 * 1024


async def save_ticket_photo(ticket_id, photo, prefix):
    if photo.content_type not in ALLOWED_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Only JPG, PNG and WEBP images are allowed."
        )

    contents = await photo.read()

    if not contents:
        raise HTTPException(
            status_code=400,
            detail="The uploaded image is empty."
        )

    if len(contents) > MAX_PHOTO_SIZE:
        raise HTTPException(
            status_code=400,
            detail="Image size must be 5 MB or less."
        )

    for extension in ALLOWED_TYPES.values():
        old_path = os.path.join(
            UPLOAD_FOLDER,
            f"{prefix}_{ticket_id}{extension}"
        )

        if os.path.exists(old_path):
            os.remove(old_path)

    extension = ALLOWED_TYPES[photo.content_type]
    filename = f"{prefix}_{ticket_id}{extension}"
    filepath = os.path.join(UPLOAD_FOLDER, filename)

    with open(filepath, "wb") as file:
        file.write(contents)

    return filename


# -------------------------------
# REQUEST MODELS
# -------------------------------

class RegisterRequest(BaseModel):
    name: str
    email: str
    password: str
    role: str = "resident"
    property_id: int
    block_id: int
    unit_number: str


class StaffRegisterRequest(BaseModel):
    name: str
    email: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class ComplaintCreate(BaseModel):
    unit_id: int
    user_id: int
    title: str
    description: str


class ComplaintUpdate(BaseModel):
    status: str


class ComplaintAssign(BaseModel):
    staff_id: int


class StaffApprovalUpdate(BaseModel):
    approval_status: str


# -------------------------------
# BASIC ROUTES
# -------------------------------

@app.get("/")
def home():
    return {"message": "Complaint Management System API"}


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.get("/test-db")
def test_db():
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
                result = cur.fetchone()

        return {
            "message": "Database connected successfully",
            "result": result[0]
        }

    except Exception as e:
        print("Database error:", e)
        raise HTTPException(
            status_code=500,
            detail="Database connection failed"
        )


# -------------------------------
# GET PROPERTIES
# -------------------------------

@app.get("/properties")
def get_properties():
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT id, name, address
                    FROM properties
                    ORDER BY id
                """)

                rows = cur.fetchall()

        return {
            "properties": [
                {
                    "id": row[0],
                    "name": row[1],
                    "address": row[2]
                }
                for row in rows
            ]
        }

    except Exception as e:
        print("Get properties error:", e)
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve properties"
        )


# -------------------------------
# GET BLOCKS FOR A PROPERTY
# -------------------------------

@app.get("/properties/{property_id}/blocks")
def get_property_blocks(property_id: int):
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT id, name
                    FROM blocks
                    WHERE property_id = %s
                    ORDER BY id
                """, (property_id,))

                rows = cur.fetchall()

        return {
            "blocks": [
                {
                    "id": row[0],
                    "name": row[1]
                }
                for row in rows
            ]
        }

    except Exception as e:
        print("Get blocks error:", e)
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve blocks"
        )


# -------------------------------
# RESIDENT REGISTRATION
# -------------------------------

@app.post("/register")
def register(data: RegisterRequest):

    if data.role != "resident":
        raise HTTPException(
            status_code=400,
            detail="Only resident registration is allowed here"
        )

    if (
        not data.name.strip()
        or not data.email.strip()
        or not data.password
        or not data.unit_number.strip()
    ):
        raise HTTPException(
            status_code=400,
            detail="Name, email, password and flat number are required"
        )

    if len(data.password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Password must contain at least 8 characters"
        )

    unit_number = data.unit_number.strip().upper()
    password_hash = hash_password(data.password)

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:

                # Verify property
                cur.execute(
                    """
                    SELECT id
                    FROM properties
                    WHERE id = %s
                    """,
                    (data.property_id,)
                )

                if not cur.fetchone():
                    raise HTTPException(
                        status_code=404,
                        detail="Selected property not found"
                    )

                # Verify block belongs to selected property
                cur.execute(
                    """
                    SELECT id
                    FROM blocks
                    WHERE id = %s
                    AND property_id = %s
                    """,
                    (data.block_id, data.property_id)
                )

                if not cur.fetchone():
                    raise HTTPException(
                        status_code=400,
                        detail="Selected block does not belong to this property"
                    )

                # Check whether flat already exists
                cur.execute(
                    """
                    SELECT id
                    FROM units
                    WHERE block_id = %s
                    AND UPPER(TRIM(unit_number)) = %s
                    FOR UPDATE
                    """,
                    (data.block_id, unit_number)
                )

                existing_unit = cur.fetchone()

                if existing_unit:
                    unit_id = existing_unit[0]

                    # Check whether another resident occupies this flat
                    cur.execute(
                        """
                        SELECT id
                        FROM users
                        WHERE unit_id = %s
                        AND role = 'resident'
                        """,
                        (unit_id,)
                    )

                    if cur.fetchone():
                        raise HTTPException(
                            status_code=409,
                            detail="This flat is already registered."
                        )

                else:
                    # Create new flat
                    cur.execute(
                        """
                        INSERT INTO units (block_id, unit_number)
                        VALUES (%s, %s)
                        RETURNING id
                        """,
                        (data.block_id, unit_number)
                    )

                    unit_id = cur.fetchone()[0]

                # Create resident account linked to flat
                cur.execute(
                    """
                    INSERT INTO users
                    (name, email, password_hash, role, unit_id)
                    VALUES (%s, %s, %s, 'resident', %s)
                    RETURNING id
                    """,
                    (
                        data.name.strip(),
                        data.email.strip().lower(),
                        password_hash,
                        unit_id
                    )
                )

                user_id = cur.fetchone()[0]

        return {
            "message": "Resident registration successful",
            "user_id": user_id,
            "unit_id": unit_id,
            "unit_number": unit_number
        }

    except HTTPException:
        raise

    except Exception as e:
        print("Resident registration error:", e)
        raise HTTPException(
            status_code=400,
            detail="Registration failed. Check whether the email already exists or the flat is already registered."
        )


# -------------------------------
# STAFF REGISTRATION
# -------------------------------

@app.post("/staff/register")
def register_staff(data: StaffRegisterRequest):

    if not data.name.strip() or not data.email.strip() or not data.password:
        raise HTTPException(
            status_code=400,
            detail="Name, email and password are required"
        )

    if len(data.password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Password must contain at least 8 characters"
        )

    password_hash = hash_password(data.password)

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO users
                    (name, email, password_hash, role, approval_status)
                    VALUES (%s, %s, %s, 'staff', 'pending')
                    RETURNING id
                    """,
                    (
                        data.name.strip(),
                        data.email.strip().lower(),
                        password_hash
                    )
                )

                staff_id = cur.fetchone()[0]

        return {
            "message": "Staff registration submitted. Waiting for admin approval.",
            "staff_id": staff_id,
            "approval_status": "pending"
        }

    except Exception as e:
        print("Staff registration error:", e)
        raise HTTPException(
            status_code=400,
            detail="Staff registration failed. Check whether the email already exists."
        )


# -------------------------------
# LOGIN
# -------------------------------

@app.post("/login")
def login(data: LoginRequest):

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT
                        u.id,
                        u.name,
                        u.email,
                        u.password_hash,
                        u.role,
                        u.approval_status,
                        u.unit_id,
                        un.unit_number
                    FROM users u
                    LEFT JOIN units un ON u.unit_id = un.id
                    WHERE u.email = %s
                    """,
                    (data.email.strip().lower(),)
                )

                user = cur.fetchone()

        if not user or not verify_password(data.password, user[3]):
            raise HTTPException(
                status_code=401,
                detail="Invalid email or password"
            )

        if user[4] == "staff" and user[5] != "approved":
            if user[5] == "pending":
                detail = "Your staff account is waiting for admin approval."
            elif user[5] == "rejected":
                detail = "Your staff registration was rejected."
            else:
                detail = "Your staff account is not approved."

            raise HTTPException(status_code=403, detail=detail)

        return {
            "message": "Login successful",
            "user": {
                "id": user[0],
                "name": user[1],
                "email": user[2],
                "role": user[4],
                "unit_id": user[6],
                "unit_number": user[7]
            }
        }

    except HTTPException:
        raise

    except Exception as e:
        print("Login error:", e)
        raise HTTPException(
            status_code=500,
            detail="Login failed"
        )


# -------------------------------
# CREATE COMPLAINT
# -------------------------------

@app.post("/complaints")
def create_complaint(complaint: ComplaintCreate):

    if not complaint.title.strip() or not complaint.description.strip():
        raise HTTPException(
            status_code=400,
            detail="Title and description are required"
        )

    category = categorize_complaint(
        complaint.title,
        complaint.description
    )

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id
                    FROM users
                    WHERE id = %s
                    AND role = 'resident'
                    AND unit_id = %s
                    """,
                    (complaint.user_id, complaint.unit_id)
                )

                if not cur.fetchone():
                    raise HTTPException(
                        status_code=400,
                        detail="Resident or unit information is invalid."
                    )

                cur.execute(
                    """
                    INSERT INTO tickets
                    (
                        unit_id, user_id, title, description,
                        category, status_updated_at
                    )
                    VALUES (
                        %s, %s, %s, %s, %s, CURRENT_TIMESTAMP
                    )
                    RETURNING id
                    """,
                    (
                        complaint.unit_id,
                        complaint.user_id,
                        complaint.title.strip(),
                        complaint.description.strip(),
                        category
                    )
                )

                ticket_id = cur.fetchone()[0]

        return {
            "message": "Complaint submitted successfully",
            "ticket_id": ticket_id,
            "category": category
        }

    except HTTPException:
        raise

    except Exception as e:
        print("Complaint creation error:", e)
        raise HTTPException(
            status_code=500,
            detail="Could not submit complaint. Check the user and unit IDs."
        )


# -------------------------------
# GET ALL COMPLAINTS - ADMIN
# -------------------------------

@app.get("/complaints")
def get_complaints():

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT
                        t.id, t.unit_id, t.user_id, t.title,
                        t.description, t.category, t.status,
                        t.created_at, t.assigned_to, t.resolved_at,
                        t.assigned_at, t.status_updated_at
                    FROM tickets t
                    ORDER BY t.created_at DESC
                    """
                )

                rows = cur.fetchall()

        complaints = []

        for row in rows:
            escalation = get_escalation_info(
                row[6], row[7], row[8], row[10], row[11]
            )

            complaints.append({
                "ticket_id": row[0],
                "unit_id": row[1],
                "user_id": row[2],
                "title": row[3],
                "description": row[4],
                "category": row[5],
                "status": row[6],
                "created_at": str(row[7]),
                "assigned_to": row[8],
                "resolved_at": str(row[9]) if row[9] else None,
                "assigned_at": str(row[10]) if row[10] else None,
                "status_updated_at": str(row[11]) if row[11] else None,
                **escalation,
                **get_complaint_photos(row[0])
            })

        return {"complaints": complaints}

    except Exception as e:
        print("Get complaints error:", e)
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve complaints"
        )


# -------------------------------
# GET RESIDENT COMPLAINTS
# -------------------------------

@app.get("/residents/{resident_id}/complaints")
def get_resident_complaints(resident_id: int):

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT
                        id, unit_id, user_id, title,
                        description, category, status,
                        created_at, assigned_to, resolved_at,
                        assigned_at, status_updated_at
                    FROM tickets
                    WHERE user_id = %s
                    ORDER BY created_at DESC
                    """,
                    (resident_id,)
                )

                rows = cur.fetchall()

        complaints = []

        for row in rows:
            escalation = get_escalation_info(
                row[6], row[7], row[8], row[10], row[11]
            )

            complaints.append({
                "ticket_id": row[0],
                "unit_id": row[1],
                "user_id": row[2],
                "title": row[3],
                "description": row[4],
                "category": row[5],
                "status": row[6],
                "created_at": str(row[7]),
                "assigned_to": row[8],
                "resolved_at": str(row[9]) if row[9] else None,
                "assigned_at": str(row[10]) if row[10] else None,
                "status_updated_at": str(row[11]) if row[11] else None,
                **escalation,
                **get_complaint_photos(row[0])
            })

        return {"complaints": complaints}

    except Exception as e:
        print("Resident complaints error:", e)
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve resident complaints"
        )


# -------------------------------
# UPDATE COMPLAINT STATUS
# -------------------------------

@app.put("/complaints/{ticket_id}")
def update_complaint(ticket_id: int, data: ComplaintUpdate):

    allowed_statuses = ["open", "in_progress", "resolved"]

    if data.status not in allowed_statuses:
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
                    SET
                        status = %s,
                        status_updated_at = CURRENT_TIMESTAMP,
                        resolved_at = CASE
                            WHEN %s = 'resolved'
                                THEN COALESCE(resolved_at, CURRENT_TIMESTAMP)
                            ELSE NULL
                        END
                    WHERE id = %s
                    RETURNING id, status, resolved_at
                    """,
                    (data.status, data.status, ticket_id)
                )

                updated = cur.fetchone()

        if not updated:
            raise HTTPException(
                status_code=404,
                detail="Complaint not found"
            )

        return {
            "message": "Complaint status updated successfully",
            "ticket_id": updated[0],
            "status": updated[1],
            "resolved_at": str(updated[2]) if updated[2] else None
        }

    except HTTPException:
        raise

    except Exception as e:
        print("Complaint update error:", e)
        raise HTTPException(
            status_code=500,
            detail="Could not update complaint"
        )


# -------------------------------
# ASSIGN COMPLAINT TO STAFF
# -------------------------------

@app.put("/complaints/{ticket_id}/assign")
def assign_complaint(ticket_id: int, data: ComplaintAssign):

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id
                    FROM users
                    WHERE id = %s
                    AND role = 'staff'
                    AND approval_status = 'approved'
                    """,
                    (data.staff_id,)
                )

                if not cur.fetchone():
                    raise HTTPException(
                        status_code=404,
                        detail="Approved staff member not found"
                    )

                cur.execute(
                    """
                    UPDATE tickets
                    SET
                        assigned_to = %s,
                        assigned_at = CURRENT_TIMESTAMP
                    WHERE id = %s
                    RETURNING id
                    """,
                    (data.staff_id, ticket_id)
                )

                updated = cur.fetchone()

        if not updated:
            raise HTTPException(
                status_code=404,
                detail="Complaint not found"
            )

        return {
            "message": "Complaint assigned successfully",
            "ticket_id": ticket_id,
            "staff_id": data.staff_id
        }

    except HTTPException:
        raise

    except Exception as e:
        print("Assignment error:", e)
        raise HTTPException(
            status_code=500,
            detail="Could not assign complaint"
        )


# -------------------------------
# GET ALL STAFF
# -------------------------------

@app.get("/staff")
def get_all_staff():

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, name, email, approval_status
                    FROM users
                    WHERE role = 'staff'
                    ORDER BY
                        CASE approval_status
                            WHEN 'pending' THEN 1
                            WHEN 'approved' THEN 2
                            WHEN 'rejected' THEN 3
                            ELSE 4
                        END,
                        name
                    """
                )

                rows = cur.fetchall()

        return {
            "staff": [
                {
                    "staff_id": row[0],
                    "name": row[1],
                    "email": row[2],
                    "approval_status": row[3]
                }
                for row in rows
            ]
        }

    except Exception as e:
        print("Get staff error:", e)
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve staff members"
        )


# -------------------------------
# STAFF APPROVAL
# -------------------------------

@app.put("/staff/{staff_id}/approval")
def update_staff_approval(staff_id: int, data: StaffApprovalUpdate):

    if data.approval_status not in ["approved", "rejected"]:
        raise HTTPException(
            status_code=400,
            detail="Approval status must be approved or rejected"
        )

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE users
                    SET approval_status = %s
                    WHERE id = %s AND role = 'staff'
                    RETURNING id, name, email, approval_status
                    """,
                    (data.approval_status, staff_id)
                )

                updated = cur.fetchone()

        if not updated:
            raise HTTPException(
                status_code=404,
                detail="Staff member not found"
            )

        return {
            "message": (
                "Staff member approved successfully"
                if data.approval_status == "approved"
                else "Staff member rejected"
            ),
            "staff": {
                "staff_id": updated[0],
                "name": updated[1],
                "email": updated[2],
                "approval_status": updated[3]
            }
        }

    except HTTPException:
        raise

    except Exception as e:
        print("Staff approval error:", e)
        raise HTTPException(
            status_code=500,
            detail="Could not update staff approval"
        )


# -------------------------------
# GET STAFF COMPLAINTS
# WITH RESIDENT, PHOTO AND ESCALATION DETAILS
# -------------------------------

@app.get("/staff/{staff_id}/complaints")
def get_staff_complaints(staff_id: int):

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id
                    FROM users
                    WHERE id = %s
                    AND role = 'staff'
                    AND approval_status = 'approved'
                    """,
                    (staff_id,)
                )

                if not cur.fetchone():
                    raise HTTPException(
                        status_code=404,
                        detail="Approved staff member not found"
                    )

                cur.execute(
                    """
                    SELECT
                        t.id,
                        t.title,
                        t.description,
                        t.status,
                        t.created_at,
                        t.category,
                        t.resolved_at,
                        resident.name,
                        un.unit_number,
                        t.assigned_to,
                        t.assigned_at,
                        t.status_updated_at
                    FROM tickets t
                    LEFT JOIN users resident
                        ON t.user_id = resident.id
                    LEFT JOIN units un
                        ON t.unit_id = un.id
                    WHERE t.assigned_to = %s
                    ORDER BY t.created_at DESC
                    """,
                    (staff_id,)
                )

                rows = cur.fetchall()

        complaints = []

        for row in rows:
            escalation = get_escalation_info(
                row[3], row[4], row[9], row[10], row[11]
            )

            complaints.append({
                "ticket_id": row[0],
                "title": row[1],
                "description": row[2],
                "status": row[3],
                "created_at": str(row[4]),
                "category": row[5],
                "resolved_at": str(row[6]) if row[6] else None,
                "resident_name": row[7] or "Unknown Resident",
                "unit_number": row[8],
                "assigned_to": row[9],
                "assigned_at": str(row[10]) if row[10] else None,
                "status_updated_at": str(row[11]) if row[11] else None,
                **escalation,
                **get_complaint_photos(row[0])
            })

        return {"complaints": complaints}

    except HTTPException:
        raise

    except Exception as e:
        print("Staff complaints error:", e)
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve staff complaints"
        )


# -------------------------------
# RESIDENT BEFORE PHOTO UPLOAD
# -------------------------------

@app.post("/upload-photo/{ticket_id}")
async def upload_complaint_photo(
    ticket_id: int,
    photo: UploadFile = File(...)
):

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT id FROM tickets WHERE id = %s",
                    (ticket_id,)
                )

                if not cur.fetchone():
                    raise HTTPException(
                        status_code=404,
                        detail="Complaint not found"
                    )

        filename = await save_ticket_photo(
            ticket_id,
            photo,
            "ticket"
        )

        return {
            "message": "Complaint photo uploaded successfully",
            "ticket_id": ticket_id,
            "file_name": filename,
            "photo_url": f"{BASE_URL}/uploads/{filename}"
        }

    except HTTPException:
        raise

    except Exception as e:
        print("Complaint photo upload error:", e)
        raise HTTPException(
            status_code=500,
            detail="Photo upload failed"
        )

    finally:
        await photo.close()


# -------------------------------
# STAFF COMPLETION PHOTO UPLOAD
# -------------------------------

@app.post("/upload-completion-photo/{ticket_id}")
async def upload_completion_photo(
    ticket_id: int,
    staff_id: int = Form(...),
    photo: UploadFile = File(...)
):

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, assigned_to, status
                    FROM tickets
                    WHERE id = %s
                    """,
                    (ticket_id,)
                )

                ticket = cur.fetchone()

        if not ticket:
            raise HTTPException(
                status_code=404,
                detail="Complaint not found"
            )

        if ticket[1] != staff_id:
            raise HTTPException(
                status_code=403,
                detail="This complaint is not assigned to this staff member."
            )

        if ticket[2] != "resolved":
            raise HTTPException(
                status_code=400,
                detail="Mark the complaint as resolved before uploading the completion photo."
            )

        filename = await save_ticket_photo(
            ticket_id,
            photo,
            "completion_ticket"
        )

        return {
            "message": "Completion photo uploaded successfully",
            "ticket_id": ticket_id,
            "file_name": filename,
            "completion_photo_url": f"{BASE_URL}/uploads/{filename}"
        }

    except HTTPException:
        raise

    except Exception as e:
        print("Completion photo upload error:", e)
        raise HTTPException(
            status_code=500,
            detail="Completion photo upload failed"
        )

    finally:
        await photo.close()
