"use client";

import { useChat } from "@ai-sdk/react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ChatMessageBody } from "@/components/ChatMessageBody";
import type { CartView, OrderView } from "@/lib/commerce";
import type { PublicUserProfile, UserDiet } from "@/lib/types";

const STARTER_PROMPTS = [
  "Top rated open restaurants near me",
  "Find Jain food under ₹200",
  "Order me dinner",
  "Preview my order",
];

const ORDER_STAGES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export function GenieWorkspace({
  user: initialUser,
  onLoggedOut,
}: {
  user: PublicUserProfile;
  onLoggedOut: () => void;
}) {
  const [user, setUser] = useState<PublicUserProfile>(initialUser);
  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [actionError, setActionError] = useState("");
  const [editingProfile, setEditingProfile] = useState(false);

  const [city, setCity] = useState(initialUser.city);
  const [diet, setDiet] = useState<UserDiet>(initialUser.diet);
  const [allergens, setAllergens] = useState(initialUser.allergens.join(", "));
  const [budget, setBudget] = useState(String(initialUser.budget));

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const refreshData = useCallback(async () => {
    const [cartRes, ordersRes] = await Promise.all([
      fetch("/api/cart"),
      fetch("/api/orders"),
    ]);
    if (cartRes.ok) {
      const c = await cartRes.json();
      setCart(c.cart);
    }
    if (ordersRes.ok) {
      const o = await ordersRes.json();
      setOrders(o.orders);
    }
  }, []);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  const {
    messages,
    setMessages,
    input,
    handleInputChange,
    handleSubmit,
    isLoading,
    error,
    append,
  } = useChat({
    api: "/api/chat",
    onFinish: () => {
      void refreshData();
    },
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const completedToolCount = messages.reduce((sum, m) => {
    const invs = m.toolInvocations ?? [];
    return sum + invs.filter((t) => t.state === "result").length;
  }, 0);

  useEffect(() => {
    if (completedToolCount > 0) {
      void refreshData();
    }
  }, [completedToolCount, refreshData]);

  async function updateQty(dishId: string, quantity: number) {
    setActionError("");
    const res = await fetch("/api/cart/items", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dishId, quantity, mode: "set" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionError(data.error || "Could not update cart");
      return;
    }
    setCart(data.cart);
  }

  async function quickAddDish(dishId: string) {
    setActionError("");
    const res = await fetch("/api/cart/items", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dishId, quantity: 1, mode: "add" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionError(data.error || "Blocked by guardrail");
      return;
    }
    setCart(data.cart);
  }

  async function clearCartNow() {
    setActionError("");
    const res = await fetch("/api/cart", { method: "DELETE" });
    if (res.ok) {
      const data = await res.json();
      setCart(data.cart);
    }
  }

  async function cancelOrderNow(orderId: string) {
    setActionError("");
    const res = await fetch(`/api/orders/${orderId}/cancel`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      setActionError(data.error || "Could not cancel order");
      return;
    }
    await refreshData();
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setActionError("");
    const res = await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        city,
        diet,
        allergens: allergens
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        budget: Number(budget),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionError(data.error || "Could not update profile");
      return;
    }
    setUser(data.user);
    setEditingProfile(false);
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    onLoggedOut();
  }

  const cartTotal = cart?.totalAmount ?? 0;
  const budgetPct = Math.min(100, Math.round((cartTotal / user.budget) * 100));

  return (
    <div className="page-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-dot">TG</span>
          <div>
            <div>Twiggy Genie</div>
          </div>
        </div>
        <div className="profile-pills">
          <span className="pill">{user.city}</span>
          <span className="pill pill-brand">{user.diet}</span>
          <span className="pill">Budget ₹{user.budget}</span>
          {user.allergens.length > 0 && (
            <span className="pill pill-warn">
              No: {user.allergens.join(", ")}
            </span>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setEditingProfile((v) => !v)}
          >
            {editingProfile ? "Close" : "Edit Profile"}
          </button>
          <button type="button" className="btn btn-sm" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </header>

      {editingProfile && (
        <div
          style={{
            maxWidth: 1420,
            width: "100%",
            margin: "12px auto 0",
            padding: "0 24px",
          }}
        >
          <form className="card" onSubmit={saveProfile}>
            <div className="row-2">
              <div className="field">
                <label>City</label>
                <select value={city} onChange={(e) => setCity(e.target.value)}>
                  <option value="Bengaluru">Bengaluru</option>
                  <option value="Mumbai">Mumbai</option>
                  <option value="Delhi">Delhi</option>
                </select>
              </div>
              <div className="field">
                <label>Diet</label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as UserDiet)}
                >
                  <option value="veg">Veg</option>
                  <option value="nonveg">Non-Veg</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                </select>
              </div>
              <div className="field">
                <label>Budget (₹)</label>
                <input
                  type="number"
                  min={50}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Allergens (comma-separated)</label>
                <input
                  value={allergens}
                  onChange={(e) => setAllergens(e.target.value)}
                  placeholder="peanut, dairy"
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-sm">
              Save profile
            </button>
          </form>
        </div>
      )}

      <main className="workspace">
        <section className="card chat-card">
          <div className="chat-header">
            <div className="chat-header-title">
              <span className="live-dot" />
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  Genie Food Concierge
                </div>
                <div className="muted" style={{ fontSize: 12 }}>
                  MCP tools active · Diet, allergen &amp; budget guardrails on
                </div>
              </div>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={isLoading}
                onClick={() => setMessages([])}
              >
                New Chat
              </button>
            )}
          </div>

          <div className="chat-messages">
            {messages.length === 0 && (
              <div className="welcome-box">
                <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>
                  What are you craving in {user.city}?
                </div>
                <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
                  Ask Genie to search restaurants, browse menus, add items,
                  adjust quantities (&quot;make it two&quot;), or preview and
                  place orders. Every action runs through MCP.
                </p>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`msg-row ${m.role === "user" ? "msg-row-user" : ""}`}
              >
                {m.role !== "user" && <span className="avatar">AI</span>}
                <div
                  className={`msg ${m.role === "user" ? "msg-user" : "msg-assistant"}`}
                >
                  {m.role === "user" ? (
                    <div>{m.content}</div>
                  ) : (
                    <ChatMessageBody
                      content={m.content}
                      toolInvocations={m.toolInvocations}
                      disabled={isLoading}
                      onQuickPrompt={(p) =>
                        void append({ role: "user", content: p })
                      }
                      onQuickAddDish={(id) => void quickAddDish(id)}
                    />
                  )}
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="msg-row">
                <span className="avatar">AI</span>
                <div className="msg msg-assistant" style={{ width: "auto" }}>
                  <div className="typing-dots">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              </div>
            )}
            {error && <div className="error-box">{error.message}</div>}
            <div ref={messagesEndRef} />
          </div>

          <div className="starter-row">
            {STARTER_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                className="chip-btn"
                disabled={isLoading}
                onClick={() => void append({ role: "user", content: p })}
              >
                {p}
              </button>
            ))}
          </div>

          <form className="chat-form" onSubmit={handleSubmit}>
            <input
              value={input}
              onChange={handleInputChange}
              placeholder='Ask Genie... e.g. "Show South Indian restaurants" or "make it two"'
              disabled={isLoading}
            />
            <button type="submit" className="btn btn-primary" disabled={isLoading}>
              Send
            </button>
          </form>
        </section>

        <aside className="side-stack">
          <section className="card">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <h2 style={{ margin: 0, fontSize: 16 }}>Live Cart</h2>
              {cart && cart.items.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => void clearCartNow()}
                >
                  Clear
                </button>
              )}
            </div>

            {actionError && (
              <div className="error-box" style={{ marginTop: 10 }}>
                {actionError}
              </div>
            )}

            {!cart || cart.items.length === 0 ? (
              <p className="muted" style={{ marginBottom: 0, marginTop: 10 }}>
                Your cart is empty. Add a dish from chat or menu cards.
              </p>
            ) : (
              <>
                <p className="muted" style={{ margin: "6px 0 8px" }}>
                  From <strong>{cart.restaurantName}</strong>
                </p>
                {cart.items.map((item) => (
                  <div key={item.dishId} className="cart-item">
                    <div>
                      <div style={{ fontWeight: 600 }}>{item.name}</div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        ₹{item.unitPrice} · {item.diet}
                      </div>
                    </div>
                    <div className="qty-controls">
                      <button
                        type="button"
                        className="qty-btn"
                        onClick={() => void updateQty(item.dishId, item.quantity - 1)}
                      >
                        -
                      </button>
                      <span style={{ minWidth: 16, textAlign: "center", fontWeight: 600 }}>
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        className="qty-btn"
                        onClick={() => void updateQty(item.dishId, item.quantity + 1)}
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}

                <div className="budget-bar">
                  <div
                    className="budget-fill"
                    style={{ width: `${budgetPct}%` }}
                  />
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontWeight: 700,
                    fontSize: 14,
                  }}
                >
                  <span>Total</span>
                  <span>
                    ₹{cartTotal} / ₹{user.budget}
                  </span>
                </div>
                {cart.requiresHighValueConfirmation && (
                  <p className="pill pill-warn" style={{ marginTop: 10, display: "inline-block" }}>
                    Above ₹2000: extra confirmation required.
                  </p>
                )}
              </>
            )}
          </section>

          <section className="card">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <h2 style={{ margin: 0, fontSize: 16 }}>Live Orders</h2>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void refreshData()}
              >
                Refresh
              </button>
            </div>

            {orders.length === 0 ? (
              <p className="muted" style={{ marginBottom: 0, marginTop: 10 }}>
                No orders placed yet.
              </p>
            ) : (
              orders.slice(0, 5).map((order) => {
                const stageIdx = ORDER_STAGES.indexOf(
                  order.status as (typeof ORDER_STAGES)[number]
                );
                return (
                  <div key={order.id} className="order-row">
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <strong>{order.restaurantName}</strong>
                      <span
                        className={`status-badge ${
                          order.status === "CANCELLED" ? "status-cancelled" : ""
                        }`}
                      >
                        {order.status}
                      </span>
                    </div>
                    {order.status !== "CANCELLED" && (
                      <div className="step-track">
                        {ORDER_STAGES.map((stage, i) => (
                          <div
                            key={stage}
                            className={`step-seg ${i <= stageIdx ? "step-seg-on" : ""}`}
                            title={stage}
                          />
                        ))}
                      </div>
                    )}
                    <div className="muted" style={{ margin: "4px 0 8px", fontSize: 12 }}>
                      ₹{order.totalAmount} · {order.items.length} item(s)
                    </div>
                    {["PLACED", "ACCEPTED", "PREPARING"].includes(order.status) && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => void cancelOrderNow(order.id)}
                      >
                        Cancel order
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </section>
        </aside>
      </main>
    </div>
  );
}
