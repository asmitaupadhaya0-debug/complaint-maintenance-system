
import { useState, useEffect } from "react";
import "./App.css";

function App() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [user, setUser] = useState(() => {
    const savedUser = localStorage.getItem("user");
    return savedUser ? JSON.parse(savedUser) : null;
  });
  const [loading, setLoading] = useState(false);

  async function handleLogin(e) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch("http://127.0.0.1:8000/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });

      const data = await response.json();

      if (!response.ok) {
        setMessage(data.detail || "Login failed");
      } else {
        localStorage.setItem("user", JSON.stringify(data));
        setUser(data);
      }
    } catch {
      setMessage("Cannot connect to server. Please try again.");
    }

    setLoading(false);
  }

  function handleLogout() {
    localStorage.removeItem("user");
    setUser(null);
  }

  if (user?.role === "staff") {
    return <StaffDashboard user={user} onLogout={handleLogout} />;
  }

  if (user) {
    return (
      <div className="container">
        <div className="login-card">
          <h1>Welcome, {user.name}!</h1>
          <p>Login successful.</p>
          <h3>Role: {user.role}</h3>
          <button onClick={handleLogout}>Logout</button>
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="login-card">
        <h1>Welcome!</h1>
        <p>Complaint & Maintenance Management System</p>

        <form onSubmit={handleLogin}>
          <label>Email</label>
          <input
            type="email"
            placeholder="Enter your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <label>Password</label>
          <input
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <button type="submit" disabled={loading}>
            {loading ? "Logging in..." : "Login"}
          </button>
        </form>

        {message && <p className="message">{message}</p>}
      </div>
    </div>
  );
}

function StaffDashboard({ user, onLogout }) {
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  async function fetchComplaints() {
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(
        `http://127.0.0.1:8000/staff/${user.user_id}/complaints`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not load complaints");
      }

      setComplaints(data.complaints || []);
    } catch (error) {
      setMessage(error.message);
    }

    setLoading(false);
  }

  useEffect(() => {
    fetchComplaints();
  }, [user.user_id]);

  async function updateStatus(ticketId, status) {
    try {
      const response = await fetch(
        `http://127.0.0.1:8000/complaints/${ticketId}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Status update failed");
      }

      await fetchComplaints();
      setMessage("Complaint status updated successfully!");
    } catch (error) {
      setMessage(error.message);
    }
  }

  const openCount = complaints.filter(c => c.status === "open").length;
  const progressCount = complaints.filter(c => c.status === "in_progress").length;
  const resolvedCount = complaints.filter(c => c.status === "resolved").length;

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <div>
          <h1>Staff Dashboard</h1>
          <p>Welcome, {user.name}</p>
        </div>
        <button onClick={onLogout}>Logout</button>
      </header>

      <h2>My Assigned Complaints</h2>

      <div className="stats">
        <div className="stat-card">
          <h3>{complaints.length}</h3>
          <p>Total Assigned</p>
        </div>
        <div className="stat-card">
          <h3>{openCount}</h3>
          <p>Open</p>
        </div>
        <div className="stat-card">
          <h3>{progressCount}</h3>
          <p>In Progress</p>
        </div>
        <div className="stat-card">
          <h3>{resolvedCount}</h3>
          <p>Resolved</p>
        </div>
      </div>

      <button onClick={fetchComplaints}>Refresh Complaints</button>

      {message && <p className="message">{message}</p>}

      {loading ? (
        <p>Loading complaints...</p>
      ) : complaints.length === 0 ? (
        <p>No complaints assigned to you yet.</p>
      ) : (
        <div className="complaint-list">
          {complaints.map(complaint => (
            <div className="complaint-card" key={complaint.ticket_id}>
              <h3>{complaint.title}</h3>
              <p>{complaint.description}</p>
              <p><strong>Ticket ID:</strong> {complaint.ticket_id}</p>
              <p><strong>Status:</strong> {complaint.status.replace("_", " ")}</p>

              <label>Update Status</label>
              <select
                value={complaint.status}
                onChange={(e) =>
                  updateStatus(complaint.ticket_id, e.target.value)
                }
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;
