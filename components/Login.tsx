"use client";

import { useState } from "react";

export default function Login() {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode: code }),
    });
    if (res.ok) {
      window.location.reload();
      return;
    }
    const data = await res.json().catch(() => ({}));
    setError(data.error || "Wrong passcode.");
    setBusy(false);
  }

  return (
    <main className="screen center">
      <form className="card narrow" onSubmit={submit}>
        <Logo />
        <p className="muted">Enter the passcode to play.</p>
        <input
          className="input big"
          type="password"
          placeholder="Passcode"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoCapitalize="characters"
          autoComplete="off"
          autoFocus
        />
        {error && <p className="error">{error}</p>}
        <button className="btn primary full" disabled={busy || !code}>
          {busy ? "Checking…" : "Enter"}
        </button>
      </form>
    </main>
  );
}

export function Logo() {
  return (
    <div className="logo">
      <div className="logo-dice">
        <span style={{ background: "#ef4444" }} />
        <span style={{ background: "#22c55e" }} />
        <span style={{ background: "#3b82f6" }} />
        <span style={{ background: "#facc15" }} />
      </div>
      <h1>Lunch Ludo</h1>
    </div>
  );
}
