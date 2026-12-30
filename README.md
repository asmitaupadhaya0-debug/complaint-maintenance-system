# Complaint & Maintenance Management System

A web-based application that simplifies property maintenance management by allowing residents to submit complaints, administrators to manage and assign tickets, and staff members to track and resolve maintenance issues.

## Live Demo

**Frontend:** https://complaint-maintenance-system-frontend.onrender.com

**Backend API:** https://complaint-maintenance-system.onrender.com

## Tech Stack

| Technology | Purpose |
|---|---|
| React.js | Frontend development |
| Python | Backend programming |
| FastAPI | REST API development |
| PostgreSQL | Database management |
| Ollama (Llama 3.2) | Local AI-based complaint categorization |
| HTML & CSS | User interface design |
| Render | Application deployment |

## Features

### Resident Module
- Resident login.
- Submit maintenance complaints.
- Upload complaint photos.
- View submitted complaints.
- Track complaint status.
- View complaint history.

### Admin Module
- Admin login and dashboard.
- View all complaints.
- Monitor complaint statistics.
- Assign complaints to staff members.
- Filter and search complaints.
- Track overdue complaints.
- View uploaded complaint photos.
- Manage staff approval.

### Staff Module
- Staff login.
- View assigned complaints.
- Update complaint status.
- Upload completion photos.
- Track assigned maintenance tasks.

### AI Integration
- AI-based complaint categorization using a local Llama 3.2 model through Ollama.
- Keyword-based fallback categorization when the local AI service is unavailable.

## Database Structure

The application uses PostgreSQL with five main tables:

1. **Properties** – Stores property information.
2. **Blocks** – Stores block details.
3. **Units** – Stores individual unit information.
4. **Users** – Stores resident, staff, and admin account information.
5. **Tickets** – Stores maintenance complaints and their details.

## Project Structure

```text
complaint-maintenance-system/
│
├── backend/
│   ├── main.py
│   ├── database.py
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   └── App.css
│   ├── package.json
│   └── index.html
│
└── README.md
```

## Local Installation

### 1. Clone the repository

```bash
git clone https://github.com/asmitaupadhaya0-debug/complaint-maintenance-system.git
```

```bash
cd complaint-maintenance-system
```

### 2. Backend setup

```bash
cd backend
```

Create and activate a Python virtual environment, then install dependencies:

```bash
python -m venv .venv
```

```bash
pip install -r requirements.txt
```

Configure your local PostgreSQL database credentials in a private `.env` file.

### 3. Start the backend

```bash
python -m uvicorn main:app --reload
```

Backend runs at:

http://127.0.0.1:8000

API documentation:

http://127.0.0.1:8000/docs

### 4. Frontend setup

Open another terminal:

```bash
cd frontend
```

Install dependencies:

```bash
npm install
```

Start the frontend:

```bash
npm run dev
```

Frontend runs at:

http://localhost:5173

## Deployment

The application is deployed using Render:

- Backend: Render Web Service.
- Frontend: Render Static Site.
- Database: Render PostgreSQL.

## Future Improvements

- Persistent cloud-based photo storage.
- Improved authentication and role-based authorization.
- Enhanced security and session management.
- Notification system for complaint updates.
- Additional reporting and analytics.

## Project Objective

The objective of this project is to provide a centralized platform for managing property maintenance requests, improving communication between residents, administrators, and staff, and making complaint tracking more efficient.

---

**Developed as a student project.**
