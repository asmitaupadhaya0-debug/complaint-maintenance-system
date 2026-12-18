
import { useState, useEffect } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend
} from "recharts";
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
        localStorage.setItem("user", JSON.stringify(data.user));
        setUser(data.user);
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

  if (user?.role === "admin") {
    return <AdminDashboard user={user} onLogout={handleLogout} />;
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

function AdminDashboard({ user, onLogout }) {
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  async function fetchComplaints() {
    setLoading(true);

    try {
      const response = await fetch("http://127.0.0.1:8000/complaints");
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not load complaints");
      }

      setComplaints(data.complaints || []);
      setMessage("");
    } catch (error) {
      setMessage(error.message);
    }

    setLoading(false);
  }

  useEffect(() => {
    fetchComplaints();
  }, []);

  const total = complaints.length;
  const open = complaints.filter(c => c.status === "open").length;
  const progress = complaints.filter(c => c.status === "in_progress").length;
  const resolved = complaints.filter(c => c.status === "resolved").length;

  const categories = ["Plumbing", "Electrical", "Cleaning", "Other"];
  const statusData = [
  { name: "Open", count: open },
  { name: "In Progress", count: progress },
  { name: "Resolved", count: resolved }
];

const categoryData = categories.map(category => ({
  name: category,
  count: complaints.filter(c => c.category === category).length
}));

const COLORS = ["#0088FE", "#00C49F", "#FFBB28", "#FF8042"];

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <div>
          <h1>Admin Dashboard</h1>
          <p>Welcome, {user.name}</p>
        </div>
        <button onClick={onLogout}>Logout</button>
      </header>

      <h2>Complaint Overview</h2>

      {loading ? (
        <p>Loading dashboard...</p>
      ) : (
        <>
          <div className="stats">
            <div className="stat-card">
              <h3>{total}</h3>
              <p>Total Complaints</p>
            </div>

            <div className="stat-card">
              <h3>{open}</h3>
              <p>Open</p>
            </div>

            <div className="stat-card">
              <h3>{progress}</h3>
              <p>In Progress</p>
            </div>

            <div className="stat-card">
              <h3>{resolved}</h3>
              <p>Resolved</p>
            </div>
          </div>

          <h2>Complaints by Category</h2>
          <div className="chart-card" style={{ width: "100%", height: 300 }}>
  <ResponsiveContainer width="100%" height="100%">
    <PieChart>
      <Pie
        data={categoryData}
        dataKey="count"
        nameKey="name"
        cx="50%"
        cy="50%"
        outerRadius={100}
        label
      >
        {categoryData.map((entry, index) => (
          <Cell
            key={`cell-${index}`}
            fill={COLORS[index % COLORS.length]}
          />
        ))}
      </Pie>
      <Tooltip />
      <Legend />
    </PieChart>
  </ResponsiveContainer>
</div>
          <h2>Complaint Status Chart</h2>

<div className="chart-card" style={{ width: "100%", height: 300 }}>
  <ResponsiveContainer width="100%" height="100%">
    <BarChart data={statusData}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey="name" />
      <YAxis allowDecimals={false} />
      <Tooltip />
      <Bar dataKey="count" fill="#8884d8" />
    </BarChart>
  </ResponsiveContainer>
</div>

          <div className="stats">
            {categories.map(category => {
              const count = complaints.filter(
                c => c.category === category
              ).length;

              return (
                <div className="stat-card" key={category}>
                  <h3>{count}</h3>
                  <p>{category}</p>
                </div>
              );
            })}
          </div>

          <h2>All Complaints</h2>

          <div className="complaint-list">
            {complaints.map(complaint => (
              <div className="complaint-card" key={complaint.ticket_id}>
                <h3>{complaint.title}</h3>
                <p>{complaint.description}</p>
                <p>Ticket ID: {complaint.ticket_id}</p>
                <p>Category: {complaint.category}</p>
                <p>Status: {complaint.status.replace("_", " ")}</p>

                {complaint.photo_url && (
                  <img
                    src={complaint.photo_url}
                    alt="Complaint"
                    width="200"
                  />
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {message && <p className="message">{message}</p>}

      <button onClick={fetchComplaints}>Refresh Dashboard</button>
    </div>
  );
}

export default App;
