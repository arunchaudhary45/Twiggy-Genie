"use client";

import { useState, type FormEvent } from "react";
import type { PublicUserProfile, UserDiet } from "@/lib/types";

const COMMON_ALLERGENS = [
  "peanut",
  "dairy",
  "gluten",
  "egg",
  "soy",
  "shellfish",
  "tree_nut",
  "sesame",
];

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
  const [selectedAllergens, setSelectedAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState("600");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function toggleAllergen(item: string) {
    setSelectedAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  }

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
              allergens: selectedAllergens,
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

  async function handleQuickDemo() {
    setError("");
    setBusy(true);
    try {
      const demoEmail = `demo-${Date.now()}@twiggygenie.local`;
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Demo Foodie",
          email: demoEmail,
          password: "demopassword123",
          address: "Indiranagar 100ft Rd",
          city: "Bengaluru",
          diet: "veg",
          allergens: ["peanut"],
          budget: 600,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not start demo session");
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
          <div className="hero-badge">
            <span className="live-dot" />
            MCP Streamable HTTP · 12 Kitchens · 3 Cities
          </div>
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

        <div className="auth-card">
          <div className="seg-tabs">
            <button
              type="button"
              className={`seg-tab ${mode === "login" ? "seg-tab-active" : ""}`}
              onClick={() => {
                setMode("login");
                setError("");
              }}
            >
              Log in
            </button>
            <button
              type="button"
              className={`seg-tab ${mode === "signup" ? "seg-tab-active" : ""}`}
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

                <div className="field">
                  <label htmlFor="budget">Default Budget (₹)</label>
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
                  <label>Allergens to block</label>
                  <div className="allergen-chips">
                    {COMMON_ALLERGENS.map((item) => {
                      const active = selectedAllergens.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          className={`allergen-chip ${
                            active ? "allergen-chip-on" : ""
                          }`}
                          onClick={() => toggleAllergen(item)}
                        >
                          {active ? `✓ ${item}` : item}
                        </button>
                      );
                    })}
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
              style={{ width: "100%", marginTop: 6, padding: "11px 14px" }}
              disabled={busy}
            >
              {busy
                ? "Please wait..."
                : mode === "login"
                  ? "Log in to Twiggy Genie"
                  : "Create account & start ordering"}
            </button>
          </form>

          <div className="divider-row">or</div>

          <button
            type="button"
            className="btn"
            style={{ width: "100%", padding: "10px 14px" }}
            disabled={busy}
            onClick={() => void handleQuickDemo()}
          >
            Instant Demo Login (Bengaluru · Veg · No Peanut · ₹600)
          </button>
        </div>
      </div>
    </div>
  );
}
