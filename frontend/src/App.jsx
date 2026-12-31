
import { useState, useEffect } from "react";
import "./App.css";

const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

// -------------------------------
// COMMON HELPERS
// -------------------------------

function getSavedUser() {
  try {
    const saved = localStorage.getItem("user");
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

function getImageUrl(path) {
  if (!path) return "";
  return path.startsWith("http") ? path : `${API}${path}`;
}

function formatDate(value) {
  if (!value) return "Date unavailable";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString();
}

function getDurationText(complaint) {
  if (!complaint.created_at) return "Duration unavailable";

  const startDate = new Date(complaint.created_at);

  if (Number.isNaN(startDate.getTime())) {
    return "Duration unavailable";
  }

  const isResolved = complaint.status === "resolved";

  if (isResolved && !complaint.resolved_at) {
    return "Resolution time unavailable";
  }

  const endDate = isResolved
    ? new Date(complaint.resolved_at)
    : new Date();

  if (Number.isNaN(endDate.getTime())) {
    return "Duration unavailable";
  }

  const difference = Math.max(
    0,
    endDate.getTime() - startDate.getTime()
  );

  const days = Math.floor(
    difference / (1000 * 60 * 60 * 24)
  );

  const duration =
    days === 0
      ? "less than 1 day"
      : `${days} ${days === 1 ? "day" : "days"}`;

  if (isResolved) return `Completed in ${duration}`;
  if (complaint.status === "in_progress") {
    return `In progress for ${duration}`;
  }

  return `Pending for ${duration}`;
}

// -------------------------------
// MAIN APP
// -------------------------------

function App() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [user, setUser] = useState(getSavedUser);
  const [loading, setLoading] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [registrationType, setRegistrationType] = useState("");

  // RESIDENT PROPERTY / BLOCK / FLAT DETAILS

  const [properties, setProperties] = useState([]);
  const [blocks, setBlocks] = useState([]);

  const [selectedProperty, setSelectedProperty] = useState("");
  const [selectedBlock, setSelectedBlock] = useState("");
  const [unitNumber, setUnitNumber] = useState("");

  const [loadingProperties, setLoadingProperties] = useState(false);
  const [loadingBlocks, setLoadingBlocks] = useState(false);

  // LOAD PROPERTIES WHEN RESIDENT REGISTRATION OPENS

  useEffect(() => {
    if (!isRegistering || registrationType !== "resident") {
      return;
    }

    async function fetchProperties() {
      setLoadingProperties(true);

      try {
        const response = await fetch(`${API}/properties`);
        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.detail || "Could not load properties."
          );
        }

        setProperties(data.properties || []);
      } catch (error) {
        setMessage(error.message);
      } finally {
        setLoadingProperties(false);
      }
    }

    fetchProperties();
  }, [isRegistering, registrationType]);

  // LOAD BLOCKS WHEN PROPERTY CHANGES

  useEffect(() => {
    if (!selectedProperty) {
      setBlocks([]);
      setSelectedBlock("");
      return;
    }

    async function fetchBlocks() {
      setLoadingBlocks(true);
      setBlocks([]);
      setSelectedBlock("");

      try {
        const response = await fetch(
          `${API}/properties/${selectedProperty}/blocks`
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.detail || "Could not load blocks."
          );
        }

        setBlocks(data.blocks || []);
      } catch (error) {
        setMessage(error.message);
      } finally {
        setLoadingBlocks(false);
      }
    }

    fetchBlocks();
  }, [selectedProperty]);

  // LOGIN

  async function handleLogin(e) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${API}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Login failed");
      }

      if (!data.user) {
        throw new Error("Invalid login response.");
      }

      localStorage.setItem("user", JSON.stringify(data.user));
      setUser(data.user);
    } catch (error) {
      setMessage(error.message || "Cannot connect to server.");
    } finally {
      setLoading(false);
    }
  }

  // RESIDENT REGISTRATION

  async function handleResidentRegister(e) {
    e.preventDefault();

    if (!selectedProperty) {
      setMessage("Please select a property.");
      return;
    }

    if (!selectedBlock) {
      setMessage("Please select a block.");
      return;
    }

    if (!unitNumber.trim()) {
      setMessage("Please enter your flat number.");
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${API}/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          role: "resident",
          property_id: Number(selectedProperty),
          block_id: Number(selectedBlock),
          unit_number: unitNumber.trim()
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Resident registration failed."
        );
      }

      setMessage(
        "Resident registration successful! You can now log in."
      );

      setName("");
      setEmail("");
      setPassword("");
      setSelectedProperty("");
      setSelectedBlock("");
      setUnitNumber("");
      setBlocks([]);
      setIsRegistering(false);
      setRegistrationType("");
    } catch (error) {
      setMessage(error.message || "Cannot connect to server.");
    } finally {
      setLoading(false);
    }
  }

  // STAFF REGISTRATION

  async function handleStaffRegister(e) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${API}/staff/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Registration failed");
      }

      setMessage(
        "Registration successful! Your account is waiting for admin approval."
      );

      setName("");
      setEmail("");
      setPassword("");
      setIsRegistering(false);
      setRegistrationType("");
    } catch (error) {
      setMessage(error.message || "Cannot connect to server.");
    } finally {
      setLoading(false);
    }
  }

  // LOGOUT

  function handleLogout() {
    localStorage.removeItem("user");
    setUser(null);
    setEmail("");
    setPassword("");
    setName("");
    setMessage("");
    setIsRegistering(false);
    setRegistrationType("");
    setSelectedProperty("");
    setSelectedBlock("");
    setUnitNumber("");
    setBlocks([]);
  }

  // DASHBOARD ROUTING

  if (user?.role === "staff") {
    return (
      <DashboardLayout user={user} onLogout={handleLogout}>
        <StaffDashboard user={user} />
      </DashboardLayout>
    );
  }

  if (user?.role === "admin") {
    return (
      <DashboardLayout user={user} onLogout={handleLogout}>
        <AdminDashboard user={user} />
      </DashboardLayout>
    );
  }

  if (user?.role === "resident") {
    return (
      <DashboardLayout user={user} onLogout={handleLogout}>
        <ResidentDashboard user={user} />
      </DashboardLayout>
    );
  }

  // LOGIN AND REGISTRATION SCREEN

  return (
    <div className="container">
      <div className="login-card">
        <h1>
          {isRegistering
            ? registrationType === "resident"
              ? "Resident Registration"
              : "Staff Registration"
            : "Welcome!"}
        </h1>

        <p>Complaint & Maintenance Management System</p>

        {isRegistering ? (
          <form
            onSubmit={
              registrationType === "resident"
                ? handleResidentRegister
                : handleStaffRegister
            }
          >
            <label htmlFor="name">Full Name</label>

            <input
              id="name"
              type="text"
              placeholder="Enter your full name"
              value={name}
              onChange={e => setName(e.target.value)}
              required
            />

            <label htmlFor="email">Email</label>

            <input
              id="email"
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
            />

            <label htmlFor="password">Password</label>

            <input
              id="password"
              type="password"
              placeholder="Create a password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              minLength={8}
              required
            />

            {registrationType === "resident" && (
              <>
                <label htmlFor="property">Property</label>

                <select
                  id="property"
                  value={selectedProperty}
                  onChange={e => {
                    setSelectedProperty(e.target.value);
                    setSelectedBlock("");
                    setBlocks([]);
                  }}
                  required
                  disabled={loadingProperties}
                >
                  <option value="">
                    {loadingProperties
                      ? "Loading properties..."
                      : "Select Property"}
                  </option>

                  {properties.map(property => (
                    <option
                      key={property.id}
                      value={property.id}
                    >
                      {property.name} (ID: {property.id})
                    </option>
                  ))}
                </select>

                <label htmlFor="block">Block</label>

                <select
                  id="block"
                  value={selectedBlock}
                  onChange={e => setSelectedBlock(e.target.value)}
                  required
                  disabled={!selectedProperty || loadingBlocks}
                >
                  <option value="">
                    {!selectedProperty
                      ? "Select a property first"
                      : loadingBlocks
                        ? "Loading blocks..."
                        : "Select Block"}
                  </option>

                  {blocks.map(block => (
                    <option
                      key={block.id}
                      value={block.id}
                    >
                      Block {block.name} (ID: {block.id})
                    </option>
                  ))}
                </select>

                <label htmlFor="unit-number">Flat Number</label>

                <input
                  id="unit-number"
                  type="text"
                  placeholder="Example: 101"
                  value={unitNumber}
                  onChange={e => setUnitNumber(e.target.value)}
                  maxLength={30}
                  required
                />
              </>
            )}

            <button type="submit" disabled={loading}>
              {loading
                ? "Registering..."
                : registrationType === "resident"
                  ? "Register as Resident"
                  : "Register as Staff"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin}>
            <label htmlFor="email">Email</label>

            <input
              id="email"
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
            />

            <label htmlFor="password">Password</label>

            <input
              id="password"
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
            />

            <button type="submit" disabled={loading}>
              {loading ? "Logging in..." : "Login"}
            </button>
          </form>
        )}

        {message && (
          <p className="message" role="status">
            {message}
          </p>
        )}

        <div className="registration-options">
          {isRegistering ? (
            <button
              type="button"
              className="register-option secondary-register"
              onClick={() => {
                setIsRegistering(false);
                setRegistrationType("");
                setMessage("");
                setName("");
                setEmail("");
                setPassword("");
                setSelectedProperty("");
                setSelectedBlock("");
                setUnitNumber("");
                setBlocks([]);
              }}
            >
              Back to Login
            </button>
          ) : (
            <>
              <p className="registration-heading">
                Don't have an account?
              </p>

              <div className="registration-buttons">
                <button
                  type="button"
                  className="register-option"
                  onClick={() => {
                    setIsRegistering(true);
                    setRegistrationType("resident");
                    setMessage("");
                  }}
                >
                  Register as Resident
                </button>

                <button
                  type="button"
                  className="register-option secondary-register"
                  onClick={() => {
                    setIsRegistering(true);
                    setRegistrationType("staff");
                    setMessage("");
                  }}
                >
                  Register as Staff
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// -------------------------------
// RESIDENT DASHBOARD
// -------------------------------

function ResidentDashboard({ user }) {
  const [complaints, setComplaints] = useState([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [selectedImage, setSelectedImage] = useState(null);

  const unitId = user.unit_id;

  async function fetchComplaints() {
    setLoading(true);

    try {
      const response = await fetch(
        `${API}/residents/${user.id}/complaints`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not load complaints.");
      }

      setComplaints(data.complaints || []);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchComplaints();
  }, [user.id]);

  async function submitComplaint(e) {
    e.preventDefault();

    if (!unitId) {
      setMessage("Your account does not have a unit assigned.");
      return;
    }

    if (!title.trim() || !description.trim()) {
      setMessage("Please enter the complaint title and description.");
      return;
    }

    setSubmitting(true);
    setMessage("");

    try {
      const response = await fetch(`${API}/complaints`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          unit_id: Number(unitId),
          user_id: Number(user.id),
          title: title.trim(),
          description: description.trim()
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Complaint submission failed.");
      }

      const ticketId = data.ticket_id || data.complaint?.ticket_id;

      if (photo && ticketId) {
        const formData = new FormData();
        formData.append("photo", photo);

        const uploadResponse = await fetch(
          `${API}/upload-photo/${ticketId}`,
          {
            method: "POST",
            body: formData
          }
        );

        const uploadData = await uploadResponse.json();

        if (!uploadResponse.ok) {
          throw new Error(
            uploadData.detail ||
            "Complaint submitted, but photo upload failed."
          );
        }
      }

      setTitle("");
      setDescription("");
      setPhoto(null);

      const fileInput = document.getElementById("resident-photo");
      if (fileInput) fileInput.value = "";

      setMessage("Complaint submitted successfully!");

      await fetchComplaints();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  const openCount = complaints.filter(
    c => c.status === "open"
  ).length;

  const progressCount = complaints.filter(
    c => c.status === "in_progress"
  ).length;

  const resolvedCount = complaints.filter(
    c => c.status === "resolved"
  ).length;

  return (
    <div className="dashboard resident-dashboard">
      <header className="dashboard-header" id="overview">
        <div>
          <p className="eyebrow">RESIDENT WORKSPACE</p>
          <h1>Welcome, {user.name}</h1>
          <p>Raise a maintenance request and track its progress.</p>
        </div>

        <div className="resident-unit-card">
          <span>YOUR UNIT</span>
          <strong>
            {user.unit_number
              ? `Unit ${user.unit_number}`
              : "Not assigned"}
          </strong>
        </div>
      </header>

      <section className="resident-stats">
        <div className="stat-card">
          <h3>{complaints.length}</h3>
          <p>Total Complaints</p>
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
      </section>

      <section className="resident-panel" id="submit-complaint">
        <div className="section-heading">
          <div>
            <h2>Submit a Complaint</h2>
            <p>Describe the maintenance issue in your unit.</p>
          </div>
        </div>

        {!unitId ? (
          <p className="message">
            Your account does not have a unit assigned yet.
            Please contact the administrator.
          </p>
        ) : (
          <form className="resident-form" onSubmit={submitComplaint}>
            <label htmlFor="resident-title">Complaint Title</label>

            <input
              id="resident-title"
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Example: Water leakage in bathroom"
              maxLength={120}
              required
            />

            <label htmlFor="resident-description">Description</label>

            <textarea
              id="resident-description"
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Explain the issue and where it is happening..."
              rows={5}
              maxLength={2000}
              required
            />

            <label htmlFor="resident-photo">
              Attach a photo (optional)
            </label>

            <input
              id="resident-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={e => setPhoto(e.target.files?.[0] || null)}
            />

            {photo && (
              <p className="file-hint">
                Selected: {photo.name}
              </p>
            )}

            <button type="submit" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit Complaint"}
            </button>
          </form>
        )}

        {message && (
          <p className="message" role="status">
            {message}
          </p>
        )}
      </section>

      <section className="resident-panel" id="complaints">
        <div className="section-heading">
          <div>
            <h2>My Complaints</h2>
            <p>Track the complaints submitted from your account.</p>
          </div>

          <button
            type="button"
            className="secondary-button"
            onClick={fetchComplaints}
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <p>Loading your complaints...</p>
        ) : complaints.length === 0 ? (
          <div className="empty-state">
            <h3>No complaints yet</h3>
            <p>
              Your submitted maintenance requests will appear here.
            </p>
          </div>
        ) : (
          <div className="complaint-list">
            {complaints.map(c => (
              <article
                className="complaint-card resident-complaint-card"
                key={c.ticket_id}
              >
                <div className="resident-complaint-top">
                  <div>
                    <span className="ticket-label">
                      TICKET #{c.ticket_id}
                    </span>
                    <h3>{c.title}</h3>
                  </div>

                  <span
                    className={`status-pill status-${String(
                      c.status || "open"
                    ).replace("_", "-")}`}
                  >
                    {String(c.status || "open").replace("_", " ")}
                  </span>
                </div>

                <p>{c.description}</p>

                <div className="complaint-meta">
                  <span>
                    <strong>Category:</strong>{" "}
                    {c.category || "Pending"}
                  </span>

                  <span>
                    <strong>Submitted:</strong>{" "}
                    {formatDate(c.created_at)}
                  </span>

                  <span>
                    <strong>Duration:</strong>{" "}
                    {getDurationText(c)}
                  </span>

                  <span>
                    <strong>Staff:</strong>{" "}
                    {c.assigned_to != null
                      ? "Assigned"
                      : "Not assigned yet"}
                  </span>
                </div>

                {c.photo_url && (
                  <div className="photo-section">
                    <p><strong>Before Photo</strong></p>
                    <img
                      src={getImageUrl(c.photo_url)}
                      alt="Before maintenance"
                      className="complaint-image clickable-image"
                      onClick={() =>
                        setSelectedImage(getImageUrl(c.photo_url))
                      }
                    />
                  </div>
                )}

                {c.completion_photo_url && (
                  <div className="photo-section">
                    <p><strong>Completion Photo</strong></p>
                    <img
                      src={getImageUrl(c.completion_photo_url)}
                      alt="Completed maintenance work"
                      className="complaint-image clickable-image"
                      onClick={() =>
                        setSelectedImage(
                          getImageUrl(c.completion_photo_url)
                        )
                      }
                    />
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {selectedImage && (
        <div
          className="image-modal"
          onClick={() => setSelectedImage(null)}
        >
          <button
            className="image-modal-close"
            onClick={() => setSelectedImage(null)}
            aria-label="Close image"
          >
            &times;
          </button>

          <img
            src={selectedImage}
            alt="Full complaint attachment"
            onClick={e => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

// -------------------------------
// STAFF DASHBOARD
// -------------------------------

function StaffDashboard({ user }) {
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [selectedImage, setSelectedImage] = useState(null);
  const [uploading, setUploading] = useState({});
  const [selectedPhotos, setSelectedPhotos] = useState({});

  async function fetchComplaints() {
    setLoading(true);

    try {
      const response = await fetch(
        `${API}/staff/${user.id}/complaints`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not load complaints");
      }

      setComplaints(data.complaints || []);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchComplaints();
  }, [user.id]);

  async function updateStatus(ticketId, status) {
    setMessage("");

    try {
      const response = await fetch(
        `${API}/complaints/${ticketId}`,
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

      setMessage(
        `Complaint #${ticketId} status updated successfully!`
      );
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function uploadCompletionPhoto(ticketId) {
    const selectedPhoto = selectedPhotos[ticketId];

    if (!selectedPhoto) {
      setMessage("Please select a completion photo first.");
      return;
    }

    setUploading(prev => ({ ...prev, [ticketId]: true }));
    setMessage("");

    try {
      const formData = new FormData();

      formData.append("photo", selectedPhoto);
      formData.append("staff_id", String(user.id));

      const response = await fetch(
        `${API}/upload-completion-photo/${ticketId}`,
        {
          method: "POST",
          body: formData
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Completion photo upload failed."
        );
      }

      setSelectedPhotos(prev => {
        const updated = { ...prev };
        delete updated[ticketId];
        return updated;
      });

      const input = document.getElementById(
        `completion-photo-${ticketId}`
      );

      if (input) input.value = "";

      await fetchComplaints();

      setMessage(
        `Completion photo for complaint #${ticketId} uploaded successfully!`
      );
    } catch (error) {
      setMessage(error.message);
    } finally {
      setUploading(prev => ({ ...prev, [ticketId]: false }));
    }
  }

  const activeComplaints = complaints.filter(
    c => c.status !== "resolved"
  );

  const completedComplaints = complaints.filter(
    c => c.status === "resolved"
  );

  const openCount = activeComplaints.filter(
    c => c.status === "open"
  ).length;

  const progressCount = activeComplaints.filter(
    c => c.status === "in_progress"
  ).length;

  const resolvedCount = completedComplaints.length;

  function ComplaintCard({ c, completed = false }) {
    return (
      <article className="complaint-card">
        <div className="resident-complaint-top">
          <div>
            <span className="ticket-label">
              TICKET #{c.ticket_id}
            </span>
            <h3>{c.title}</h3>
          </div>

          <span
            className={`status-pill status-${String(
              c.status || "open"
            ).replace("_", "-")}`}
          >
            {String(c.status || "open").replace("_", " ")}
          </span>
        </div>

        <p>{c.description}</p>

        <div className="complaint-meta">
          <span>
            <strong>Resident:</strong>{" "}
            {c.resident_name || "Not available"}
          </span>

          <span>
            <strong>Unit:</strong>{" "}
            {c.unit_number
              ? `Unit ${c.unit_number}`
              : "Not available"}
          </span>

          <span>
            <strong>Category:</strong>{" "}
            {c.category || "Not categorized"}
          </span>

          <span>
            <strong>Submitted:</strong>{" "}
            {formatDate(c.created_at)}
          </span>

          <span>
            <strong>Duration:</strong>{" "}
            {getDurationText(c)}
          </span>
        </div>

        {c.photo_url && (
          <div className="photo-section">
            <p><strong>Before Photo</strong></p>

            <img
              src={getImageUrl(c.photo_url)}
              alt="Resident complaint"
              className="complaint-image clickable-image"
              onClick={() =>
                setSelectedImage(getImageUrl(c.photo_url))
              }
            />
          </div>
        )}

        {c.completion_photo_url && (
          <div className="photo-section">
            <p><strong>Completion Photo</strong></p>

            <img
              src={getImageUrl(c.completion_photo_url)}
              alt="Completed maintenance"
              className="complaint-image clickable-image"
              onClick={() =>
                setSelectedImage(
                  getImageUrl(c.completion_photo_url)
                )
              }
            />
          </div>
        )}

        {completed ? (
          <>
            {!c.completion_photo_url && (
              <div className="staff-action-section completion-upload">
                <h4>Upload Completion Photo</h4>

                <p>
                  Upload a photo showing the completed maintenance work.
                </p>

                <input
                  id={`completion-photo-${c.ticket_id}`}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={e =>
                    setSelectedPhotos(prev => ({
                      ...prev,
                      [c.ticket_id]: e.target.files?.[0] || null
                    }))
                  }
                />

                {selectedPhotos[c.ticket_id] && (
                  <p className="file-hint">
                    Selected: {selectedPhotos[c.ticket_id].name}
                  </p>
                )}

                <button
                  type="button"
                  onClick={() =>
                    uploadCompletionPhoto(c.ticket_id)
                  }
                  disabled={uploading[c.ticket_id]}
                >
                  {uploading[c.ticket_id]
                    ? "Uploading..."
                    : "Upload Completion Photo"}
                </button>
              </div>
            )}

            {c.completion_photo_url && (
              <p className="success-text">
                Completion photo uploaded successfully.
              </p>
            )}

            <p className="success-text">
              This complaint has been completed.
            </p>
          </>
        ) : (
          <div className="staff-action-section">
            <label htmlFor={`status-${c.ticket_id}`}>
              Update Complaint Status
            </label>

            <select
              id={`status-${c.ticket_id}`}
              value={c.status}
              onChange={e =>
                updateStatus(c.ticket_id, e.target.value)
              }
            >
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>
        )}
      </article>
    );
  }

  return (
    <div className="dashboard">
      <header className="dashboard-header" id="overview">
        <div>
          <p className="eyebrow">STAFF WORKSPACE</p>
          <h1>Staff Dashboard</h1>
          <p>Welcome, {user.name}</p>
        </div>
      </header>

      <section>
        <h2>My Work Overview</h2>

        <div className="stats">
          <div className="stat-card">
            <h3>{complaints.length}</h3>
            <p>Total Assigned</p>
          </div>

          <div className="stat-card">
            <h3>{activeComplaints.length}</h3>
            <p>Active Complaints</p>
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
            <p>Completed</p>
          </div>
        </div>
      </section>

      <div className="dashboard-actions">
        <button type="button" onClick={fetchComplaints}>
          Refresh Complaints
        </button>
      </div>

      {message && (
        <p className="message" role="status">
          {message}
        </p>
      )}

      <section id="complaints">
        <h2>Active Complaints</h2>

        <p>
          Complaints that still require maintenance work.
        </p>

        {loading ? (
          <p>Loading complaints...</p>
        ) : activeComplaints.length === 0 ? (
          <div className="empty-state">
            <h3>No active complaints</h3>
            <p>
              You have no pending maintenance work right now.
            </p>
          </div>
        ) : (
          <div className="complaint-list">
            {activeComplaints.map(c => (
              <ComplaintCard key={c.ticket_id} c={c} />
            ))}
          </div>
        )}
      </section>

      <section id="completed-history">
        <h2>Completed History</h2>

        <p>
          View your previously resolved complaints and completion photos.
        </p>

        {loading ? (
          <p>Loading completed history...</p>
        ) : completedComplaints.length === 0 ? (
          <div className="empty-state">
            <h3>No completed complaints yet</h3>
            <p>
              Resolved complaints will appear here.
            </p>
          </div>
        ) : (
          <div className="complaint-list">
            {completedComplaints.map(c => (
              <ComplaintCard
                key={c.ticket_id}
                c={c}
                completed={true}
              />
            ))}
          </div>
        )}
      </section>

      {selectedImage && (
        <div
          className="image-modal"
          onClick={() => setSelectedImage(null)}
        >
          <button
            className="image-modal-close"
            onClick={() => setSelectedImage(null)}
            aria-label="Close image"
          >
            &times;
          </button>

          <img
            src={selectedImage}
            alt="Full complaint photo"
            onClick={e => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

// -------------------------------
// ADMIN DASHBOARD
// -------------------------------

function AdminDashboard({ user }) {
  const [complaints, setComplaints] = useState([]);
  const [staffMembers, setStaffMembers] = useState([]);

  const [selectedStaff, setSelectedStaff] = useState({});
  const [assigning, setAssigning] = useState({});
  const [approving, setApproving] = useState({});

  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [selectedImage, setSelectedImage] = useState(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [assignmentFilter, setAssignmentFilter] = useState("all");
  const [escalationFilter, setEscalationFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("newest");
  const [staffFilter, setStaffFilter] = useState("all");

  async function fetchComplaints() {
    setLoading(true);

    try {
      const response = await fetch(`${API}/complaints`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not load complaints");
      }

      setComplaints(data.complaints || []);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function fetchStaff() {
    try {
      const response = await fetch(`${API}/staff`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not load staff members");
      }

      setStaffMembers(data.staff || []);
    } catch (error) {
      setMessage(error.message);
    }
  }

  useEffect(() => {
    fetchComplaints();
    fetchStaff();
  }, []);

  async function updateStaffApproval(staffId, approvalStatus) {
    const action = approvalStatus === "approved" ? "approve" : "reject";

    if (
      !window.confirm(
        `Are you sure you want to ${action} this staff registration?`
      )
    ) {
      return;
    }

    setApproving(prev => ({ ...prev, [staffId]: true }));
    setMessage("");

    try {
      const response = await fetch(
        `${API}/staff/${staffId}/approval`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            approval_status: approvalStatus
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Could not update staff approval"
        );
      }

      await fetchStaff();

      setMessage(
        approvalStatus === "approved"
          ? "Staff member approved successfully!"
          : "Staff registration rejected."
      );
    } catch (error) {
      setMessage(error.message);
    } finally {
      setApproving(prev => ({ ...prev, [staffId]: false }));
    }
  }

  async function assignStaff(ticketId) {
    const staffId = selectedStaff[ticketId];

    if (!staffId) {
      setMessage("Please select a staff member first.");
      return;
    }

    setAssigning(prev => ({ ...prev, [ticketId]: true }));
    setMessage("");

    try {
      const response = await fetch(
        `${API}/complaints/${ticketId}/assign`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            staff_id: Number(staffId)
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Assignment failed");
      }

      await fetchComplaints();

      setMessage(`Complaint #${ticketId} assigned successfully!`);

      setSelectedStaff(prev => {
        const updated = { ...prev };
        delete updated[ticketId];
        return updated;
      });
    } catch (error) {
      setMessage(error.message);
    } finally {
      setAssigning(prev => ({ ...prev, [ticketId]: false }));
    }
  }

  const filteredStaff = staffMembers.filter(
    staff =>
      staffFilter === "all" ||
      staff.approval_status === staffFilter
  );

  const pendingStaff = staffMembers.filter(
    staff => staff.approval_status === "pending"
  ).length;

  const approvedStaff = staffMembers.filter(
    staff => staff.approval_status === "approved"
  ).length;

  const rejectedStaff = staffMembers.filter(
    staff => staff.approval_status === "rejected"
  ).length;

  const filteredComplaints = complaints
    .filter(c => {
      const search = searchTerm.trim().toLowerCase();

      return (
        String(c.title || "").toLowerCase().includes(search) ||
        String(c.description || "").toLowerCase().includes(search) ||
        String(c.ticket_id).includes(search)
      );
    })
    .filter(
      c => statusFilter === "all" || c.status === statusFilter
    )
    .filter(
      c => categoryFilter === "all" || c.category === categoryFilter
    )
    .filter(c => {
      if (assignmentFilter === "assigned") {
        return c.assigned_to != null;
      }

      if (assignmentFilter === "unassigned") {
        return c.assigned_to == null;
      }

      return true;
    })
    .filter(c => {
      if (escalationFilter === "overdue") {
        return c.is_overdue === true;
      }

      if (escalationFilter === "on_track") {
        return c.is_overdue === false && c.status !== "resolved";
      }

      return true;
    })
    .sort((a, b) => {
      const dateA = new Date(a.created_at).getTime();
      const dateB = new Date(b.created_at).getTime();

      return sortOrder === "newest"
        ? dateB - dateA
        : dateA - dateB;
    });

  const total = complaints.length;

  const open = complaints.filter(
    c => c.status === "open"
  ).length;

  const progress = complaints.filter(
    c => c.status === "in_progress"
  ).length;

  const resolved = complaints.filter(
    c => c.status === "resolved"
  ).length;

  const assigned = complaints.filter(
    c => c.assigned_to != null
  ).length;

  const unassigned = complaints.filter(
    c => c.assigned_to == null
  ).length;

  const overdue = complaints.filter(
    c => c.is_overdue === true
  ).length;

  return (
    <div className="dashboard">
      <header className="dashboard-header" id="overview">
        <div>
          <h1>Admin Dashboard</h1>
          <p>Welcome, {user.name}</p>
        </div>
      </header>

      <section>
        <h2>Complaint Overview</h2>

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

          <div className="stat-card">
            <h3>{assigned}</h3>
            <p>Assigned Complaints</p>
          </div>

          <div className="stat-card">
            <h3>{unassigned}</h3>
            <p>Unassigned Complaints</p>
          </div>

          <div className="stat-card">
            <h3 style={{ color: overdue > 0 ? "#dc2626" : "inherit" }}>
              {overdue}
            </h3>
            <p>Overdue Complaints</p>
          </div>
        </div>
      </section>

      <div className="dashboard-actions">
        <button
          onClick={() => {
            setMessage("");
            fetchComplaints();
            fetchStaff();
          }}
        >
          Refresh Dashboard
        </button>
      </div>

      {message && <p className="message">{message}</p>}

      <section>
        <h2>Complaint Escalation</h2>

        {overdue > 0 ? (
          <div
            style={{
              background: "#fff1f2",
              border: "1px solid #fecdd3",
              borderRadius: "10px",
              padding: "16px",
              color: "#9f1239"
            }}
          >
            <strong>
              {overdue} complaint{overdue === 1 ? "" : "s"} need
              administrative attention.
            </strong>
            <p style={{ marginBottom: 0 }}>
              Review the overdue complaints below and take the
              necessary action.
            </p>
          </div>
        ) : (
          <div
            style={{
              background: "#f0fdf4",
              border: "1px solid #bbf7d0",
              borderRadius: "10px",
              padding: "16px",
              color: "#166534"
            }}
          >
            <strong>No overdue complaints.</strong>
            <p style={{ marginBottom: 0 }}>
              There are currently no complaints requiring escalation.
            </p>
          </div>
        )}
      </section>

      <section id="staff-management">
        <h2>Staff Management</h2>
        <p>Review staff registrations and manage staff approval.</p>

        <div className="stats">
          <div className="stat-card">
            <h3>{staffMembers.length}</h3>
            <p>Total Staff</p>
          </div>

          <div className="stat-card">
            <h3>{pendingStaff}</h3>
            <p>Pending Approval</p>
          </div>

          <div className="stat-card">
            <h3>{approvedStaff}</h3>
            <p>Approved</p>
          </div>

          <div className="stat-card">
            <h3>{rejectedStaff}</h3>
            <p>Rejected</p>
          </div>
        </div>

        <div className="dashboard-actions">
          <select
            value={staffFilter}
            onChange={e => setStaffFilter(e.target.value)}
          >
            <option value="all">All Staff</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>

          <button onClick={fetchStaff}>Refresh Staff</button>
        </div>

        {filteredStaff.length === 0 ? (
          <p>No staff members found.</p>
        ) : (
          <div className="complaint-list">
            {filteredStaff.map(staff => (
              <div
                className="complaint-card"
                key={staff.staff_id}
              >
                <h3>{staff.name}</h3>

                <p>
                  <strong>Email:</strong> {staff.email}
                </p>

                <p>
                  <strong>Staff ID:</strong> {staff.staff_id}
                </p>

                <p>
                  <strong>Approval Status:</strong>{" "}
                  {staff.approval_status}
                </p>

                {staff.approval_status === "pending" && (
                  <div className="assign-controls">
                    <button
                      onClick={() =>
                        updateStaffApproval(
                          staff.staff_id,
                          "approved"
                        )
                      }
                      disabled={approving[staff.staff_id]}
                    >
                      {approving[staff.staff_id]
                        ? "Please wait..."
                        : "Approve"}
                    </button>

                    <button
                      onClick={() =>
                        updateStaffApproval(
                          staff.staff_id,
                          "rejected"
                        )
                      }
                      disabled={approving[staff.staff_id]}
                    >
                      Reject
                    </button>
                  </div>
                )}

                {staff.approval_status === "approved" && (
                  <p>Staff account is approved.</p>
                )}

                {staff.approval_status === "rejected" && (
                  <p>Staff registration was rejected.</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section id="complaints">
        <h2>All Complaints</h2>

        <div className="complaint-filters">
          <input
            type="text"
            placeholder="Search by title, description or ticket ID..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
          </select>

          <select
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
          >
            <option value="all">All Categories</option>
            <option value="Plumbing">Plumbing</option>
            <option value="Electrical">Electrical</option>
            <option value="Cleaning">Cleaning</option>
            <option value="Other">Other</option>
          </select>

          <select
            value={assignmentFilter}
            onChange={e => setAssignmentFilter(e.target.value)}
          >
            <option value="all">All Assignments</option>
            <option value="assigned">Assigned</option>
            <option value="unassigned">Unassigned</option>
          </select>

          <select
            value={escalationFilter}
            onChange={e => setEscalationFilter(e.target.value)}
          >
            <option value="all">All Escalation Statuses</option>
            <option value="overdue">Overdue Only</option>
            <option value="on_track">On Track Only</option>
          </select>

          <select
            value={sortOrder}
            onChange={e => setSortOrder(e.target.value)}
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
          </select>
        </div>

        {loading ? (
          <p>Loading complaints...</p>
        ) : complaints.length === 0 ? (
          <p>No complaints found.</p>
        ) : filteredComplaints.length === 0 ? (
          <p>No matching complaints found.</p>
        ) : (
          <div className="complaint-list">
            {filteredComplaints.map(c => (
              <div
                className="complaint-card"
                key={c.ticket_id}
              >
                <h3>{c.title}</h3>
                <p>{c.description}</p>

                <p>
                  <strong>Ticket ID:</strong> {c.ticket_id}
                </p>

                <p>
                  <strong>Category:</strong>{" "}
                  {c.category || "Not categorized"}
                </p>

                <p>
                  <strong>Status:</strong>{" "}
                  {String(c.status || "").replace("_", " ")}
                </p>

                <p>
                  <strong>Assignment:</strong>{" "}
                  {c.assigned_to != null
                    ? "Assigned"
                    : "Unassigned"}
                </p>

                {c.is_overdue === true ? (
                  <div
                    style={{
                      background: "#fff1f2",
                      border: "1px solid #fecdd3",
                      borderRadius: "8px",
                      padding: "12px",
                      margin: "14px 0",
                      color: "#9f1239"
                    }}
                  >
                    <strong>
                      Overdue – Admin Attention Required
                    </strong>

                    <p style={{ margin: "6px 0 0" }}>
                      {c.escalation_message ||
                        "This complaint has exceeded its expected response time."}
                    </p>
                  </div>
                ) : (
                  <div
                    style={{
                      background: c.status === "resolved"
                        ? "#f0fdf4"
                        : "#eff6ff",
                      borderRadius: "8px",
                      padding: "10px",
                      margin: "14px 0",
                      color: c.status === "resolved"
                        ? "#166534"
                        : "#1d4ed8"
                    }}
                  >
                    <strong>
                      {c.status === "resolved"
                        ? "Resolved"
                        : "On Track"}
                    </strong>

                    {c.escalation_message && (
                      <p style={{ margin: "5px 0 0" }}>
                        {c.escalation_message}
                      </p>
                    )}
                  </div>
                )}

                <p>
                  <strong>Submitted:</strong>{" "}
                  {formatDate(c.created_at)}
                </p>

                {c.photo_url && (
                  <div className="photo-section">
                    <p><strong>Before Photo</strong></p>
                    <img
                      src={getImageUrl(c.photo_url)}
                      alt="Complaint"
                      className="complaint-image clickable-image"
                      onClick={() =>
                        setSelectedImage(getImageUrl(c.photo_url))
                      }
                    />
                  </div>
                )}

                {c.completion_photo_url && (
                  <div className="photo-section">
                    <p><strong>Completion Photo</strong></p>
                    <img
                      src={getImageUrl(c.completion_photo_url)}
                      alt="Completed maintenance"
                      className="complaint-image clickable-image"
                      onClick={() =>
                        setSelectedImage(
                          getImageUrl(c.completion_photo_url)
                        )
                      }
                    />
                  </div>
                )}

                <label>Assign Staff</label>

                <div className="assign-controls">
                  <select
                    value={
                      selectedStaff[c.ticket_id] ??
                      c.assigned_to ??
                      ""
                    }
                    onChange={e =>
                      setSelectedStaff(prev => ({
                        ...prev,
                        [c.ticket_id]: e.target.value
                      }))
                    }
                  >
                    <option value="">Select Staff Member</option>

                    {staffMembers
                      .filter(
                        staff =>
                          staff.approval_status === "approved"
                      )
                      .map(staff => (
                        <option
                          key={staff.staff_id}
                          value={staff.staff_id}
                        >
                          {staff.name}
                        </option>
                      ))}
                  </select>

                  <button
                    onClick={() => assignStaff(c.ticket_id)}
                    disabled={assigning[c.ticket_id]}
                  >
                    {assigning[c.ticket_id]
                      ? "Assigning..."
                      : "Assign"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {selectedImage && (
        <div
          className="image-modal"
          onClick={() => setSelectedImage(null)}
        >
          <button
            className="image-modal-close"
            onClick={() => setSelectedImage(null)}
            aria-label="Close image"
          >
            &times;
          </button>

          <img
            src={selectedImage}
            alt="Full complaint"
            onClick={e => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

// -------------------------------
// DASHBOARD LAYOUT
// -------------------------------

function DashboardLayout({ user, onLogout, children }) {
  const [active, setActive] = useState("overview");

  function navigate(section) {
    setActive(section);

    document.getElementById(section)?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-logo">M</div>

          <div>
            <h2>Maintena</h2>
            <span>Maintenance System</span>
          </div>
        </div>

        <div className="sidebar-label">WORKSPACE</div>

        <nav className="sidebar-nav">
          <button
            className={active === "overview" ? "active" : ""}
            onClick={() => navigate("overview")}
          >
            ▦ Overview
          </button>

          {user.role === "admin" && (
            <button
              className={
                active === "staff-management" ? "active" : ""
              }
              onClick={() => navigate("staff-management")}
            >
              ▣ Staff Management
            </button>
          )}

          {user.role === "resident" && (
            <button
              className={
                active === "submit-complaint" ? "active" : ""
              }
              onClick={() => navigate("submit-complaint")}
            >
              + Submit Complaint
            </button>
          )}

          <button
            className={active === "complaints" ? "active" : ""}
            onClick={() => navigate("complaints")}
          >
            ▤ Complaints
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="user-avatar">
              {user.name?.charAt(0).toUpperCase()}
            </div>

            <div>
              <strong>{user.name}</strong>
              <span>{user.role}</span>
            </div>
          </div>

          <button
            className="sidebar-logout"
            onClick={onLogout}
          >
            ↪ Logout
          </button>
        </div>
      </aside>

      <main className="main-content">
        {children}
      </main>
    </div>
  );
}

export default App;
