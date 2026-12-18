
import os
import hmac
import hashlib
import shutil

from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv
import ollama
from database import get_connection

load_dotenv()


app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# -------------------------------
# PHOTO UPLOAD SETTINGS
# -------------------------------

UPLOAD_FOLDER = "uploads"
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
app.mount(
    "/uploads",
    StaticFiles(directory=UPLOAD_FOLDER),
    name="uploads"
)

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

        # Check the current and common legacy iteration counts.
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
# COMPLAINT CATEGORIZATION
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

    # Keyword fallback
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
    elif any(word in text for word in electrical_words):
        return "Electrical"
    elif any(word in text for word in cleaning_words):
        return "Cleaning"

    return "Other"

# -------------------------------
# REQUEST MODELS
# -------------------------------

class RegisterRequest(BaseModel):
    name: str
    email: str
    password: str
    role: str = "resident"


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
        raise HTTPException(
            status_code=500,
            detail=str(e)
        )


# -------------------------------
# REGISTER
# -------------------------------

@app.post("/register")
def register(data: RegisterRequest):
    try:
        if data.role != "resident":
            raise HTTPException(
                status_code=400,
                detail="Only resident registration is allowed"
            )

        password_hash = hash_password(data.password)

        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO users
                    (name, email, password_hash, role)
                    VALUES (%s, %s, %s, %s)
                    RETURNING id
                    """,
                    (
                        data.name,
                        data.email,
                        password_hash,
                        data.role
                    )
                )

                user_id = cur.fetchone()[0]

        return {
            "message": "Registration successful",
            "user_id": user_id
        }

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Registration failed. Check whether the email already exists."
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
                    SELECT id, name, email, password_hash, role
                    FROM users
                    WHERE email = %s
                    """,
                    (data.email,)
                )

                user = cur.fetchone()

        if not user or not verify_password(
            data.password,
            user[3]
        ):
            raise HTTPException(
                status_code=401,
                detail="Invalid email or password"
            )

        return {
            "message": "Login successful",
            "user": {
                "id": user[0],
                "name": user[1],
                "email": user[2],
                "role": user[4]
            }
        }

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Login failed"
        )


# -------------------------------
# CREATE COMPLAINT
# -------------------------------

@app.post("/complaints")
def create_complaint(complaint: ComplaintCreate):

    category = categorize_complaint(
        complaint.title,
        complaint.description
    )

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO tickets
                    (unit_id, user_id, title, description, category)
                    VALUES (%s, %s, %s, %s, %s)
                    RETURNING id
                    """,
                    (
                        complaint.unit_id,
                        complaint.user_id,
                        complaint.title,
                        complaint.description,
                        category
                    )
                )

                ticket_id = cur.fetchone()[0]

        return {
            "message": "Complaint submitted successfully",
            "ticket_id": ticket_id,
            "category": category
        }

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not submit complaint. Check the user and unit IDs."
        )


# -------------------------------
# GET ALL COMPLAINTS
# -------------------------------


@app.get("/complaints")
def get_complaints():
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, unit_id, user_id, title,
                           description, category, status, created_at
                    FROM tickets
                    ORDER BY created_at DESC
                    """
                )

                rows = cur.fetchall()

        complaints = []

        for row in rows:
            ticket_id = row[0]

            photo_url = None

            for extension in [".jpg", ".png", ".webp"]:
                file_name = f"ticket_{ticket_id}{extension}"
                file_path = os.path.join(UPLOAD_FOLDER, file_name)

                if os.path.exists(file_path):
                    photo_url = f"http://127.0.0.1:8000/uploads/{file_name}"
                    break

            complaints.append({
                "ticket_id": ticket_id,
                "unit_id": row[1],
                "user_id": row[2],
                "title": row[3],
                "description": row[4],
                "category": row[5],
                "status": row[6],
                "created_at": str(row[7]),
                "photo_url": photo_url
            })

        return {"complaints": complaints}

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve complaints"
        )



# -------------------------------
# UPDATE COMPLAINT STATUS
# -------------------------------

@app.put("/complaints/{ticket_id}")
def update_complaint(
    ticket_id: int,
    data: ComplaintUpdate
):
    allowed_statuses = [
        "open",
        "in_progress",
        "resolved"
    ]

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
                    SET status = %s
                    WHERE id = %s
                    RETURNING id
                    """,
                    (data.status, ticket_id)
                )

                updated = cur.fetchone()

        if not updated:
            raise HTTPException(
                status_code=404,
                detail="Complaint not found"
            )

        return {
            "message": "Complaint status updated successfully",
            "ticket_id": ticket_id,
            "status": data.status
        }

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not update complaint"
        )


# -------------------------------
# ASSIGN COMPLAINT TO STAFF
# -------------------------------

@app.put("/complaints/{ticket_id}/assign")
def assign_complaint(
    ticket_id: int,
    data: ComplaintAssign
):
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:

                cur.execute(
                    """
                    SELECT id
                    FROM users
                    WHERE id = %s AND role = 'staff'
                    """,
                    (data.staff_id,)
                )

                staff = cur.fetchone()

                if not staff:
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

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not assign complaint"
        )


# -------------------------------
# GET STAFF COMPLAINTS
# -------------------------------

@app.get("/staff/{staff_id}/complaints")
def get_staff_complaints(staff_id: int):
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, title, description,
                           status, created_at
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


# -------------------------------
# UPLOAD COMPLAINT PHOTO
# -------------------------------

@app.post("/upload-photo/{ticket_id}")
async def upload_complaint_photo(
    ticket_id: int,
    photo: UploadFile = File(...)
):
    allowed_types = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp"
    }

    if photo.content_type not in allowed_types:
        raise HTTPException(
            status_code=400,
            detail="Only JPG, PNG and WEBP images are allowed"
        )

    file_extension = allowed_types[photo.content_type]

    file_name = f"ticket_{ticket_id}{file_extension}"

    file_path = os.path.join(
        UPLOAD_FOLDER,
        file_name
    )

    try:
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(photo.file, buffer)

        return {
            "message": "Photo uploaded successfully",
            "ticket_id": ticket_id,
            "file_name": file_name
        }

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Photo upload failed"
        )

    finally:
        await photo.close()
