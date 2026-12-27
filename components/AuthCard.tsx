"use client";

import { useState, type FormEvent } from "react";
import type { PublicUserProfile, UserDiet } from "@/lib/types";

export function AuthCard({
  onAuthenticated,
}: {
  onAuthenticated: (user: PublicUserProfile) => void;
}) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [address, setAddress] = useState("Indiranagar 100ft Rd");
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState<UserDiet>("veg");
  const [allergens, setAllergens] = useState("");
  const [budget, setBudget] = useState("600");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const endpoint =
        mode === "login" ? "/api/auth/login" : "/api/auth/signup";
      const payload =
        mode === "login"
          ? { email, password }
          : {
              name,
              email,
              password,
              address,
              city,
              diet,
              allergens: allergens
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
              budget: Number(budget),
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        return;
      }
      onAuthenticated(data.user);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-grid">
        <div className="auth-hero">
          <div className="brand">
            <span className="brand-dot">TG</span>
            Twiggy Genie
          </div>
          <h1>AI food ordering with real safety guardrails.</h1>
          <p className="muted" style={{ fontSize: 15, lineHeight: 1.6 }}>
            Chat naturally to discover restaurants, customize your cart, preview
            totals, and track deliveries — powered by the official Model Context
            Protocol (MCP).
          </p>

          <div className="auth-feature">
            <span className="auth-check">1</span>
            <span>
              <strong>Strict diet &amp; allergen protection</strong> — Jain,
              Veg, Eggetarian, and allergen blocks enforced in server code.
            </span>
          </div>
          <div className="auth-feature">
            <span className="auth-check">2</span>
            <span>
              <strong>Single-use order confirmations</strong> — previews expire,
              invalidate on cart edits, and require an explicit &quot;yes&quot;.
            </span>
          </div>
          <div className="auth-feature">
            <span className="auth-check">3</span>
            <span>
              <strong>Prompt-injection hardened</strong> — untrusted restaurant
              descriptions never reach the AI model.
            </span>
          </div>
        </div>

        <div className="card" style={{ padding: 24 }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
            <button
              type="button"
              className={`btn ${mode === "login" ? "btn-primary" : ""}`}
              style={{ flex: 1 }}
              onClick={() => {
                setMode("login");
                setError("");
              }}
            >
              Log in
            </button>
            <button
              type="button"
              className={`btn ${mode === "signup" ? "btn-primary" : ""}`}
              style={{ flex: 1 }}
              onClick={() => {
                setMode("signup");
                setError("");
              }}
            >
              Sign up
            </button>
          </div>

          {error && <div className="error-box">{error}</div>}

          <form onSubmit={handleSubmit}>
            {mode === "signup" && (
              <div className="field">
                <label htmlFor="name">Full Name</label>
                <input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="Asha Verma"
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="asha@example.com"
              />
            </div>

            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                placeholder="At least 6 characters"
              />
            </div>

            {mode === "signup" && (
              <>
                <div className="row-2">
                  <div className="field">
                    <label htmlFor="city">City</label>
                    <select
                      id="city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    >
                      <option value="Bengaluru">Bengaluru</option>
                      <option value="Mumbai">Mumbai</option>
                      <option value="Delhi">Delhi</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="diet">Diet Preference</label>
                    <select
                      id="diet"
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as UserDiet)}
                    >
                      <option value="veg">Veg</option>
                      <option value="nonveg">Non-Veg</option>
                      <option value="jain">Jain</option>
                      <option value="eggetarian">Eggetarian</option>
                    </select>
                  </div>
                </div>

                <div className="row-2">
                  <div className="field">
                    <label htmlFor="budget">Budget (₹)</label>
                    <input
                      id="budget"
                      type="number"
                      min={50}
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="allergens">Allergens</label>
                    <input
                      id="allergens"
                      value={allergens}
                      onChange={(e) => setAllergens(e.target.value)}
                      placeholder="peanut, dairy"
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="address">Delivery Address</label>
                  <input
                    id="address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    required
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%", marginTop: 6, padding: "10px 14px" }}
              disabled={busy}
            >
              {busy
                ? "Please wait..."
                : mode === "login"
                  ? "Log in to Twiggy Genie"
                  : "Create account & start ordering"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
