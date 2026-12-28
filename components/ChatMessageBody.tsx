"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { OrderView } from "@/lib/commerce";
import type { SafeDishView, SafeRestaurantView } from "@/lib/types";

interface ToolInvocationView {
  toolCallId: string;
  toolName: string;
  state: string;
  args: unknown;
  result?: unknown;
}

const TRACK_STAGES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

function dietDotClass(diet: string): string {
  if (diet === "nonveg") return "diet-dot diet-dot-nonveg";
  if (diet === "egg") return "diet-dot diet-dot-egg";
  return "diet-dot diet-dot-veg";
}

function formatToolBadge(
  toolName: string,
  state: string,
  res: Record<string, unknown> | null,
  isErr: boolean
): string {
  if (state !== "result") return "Running...";
  if (isErr) return `Blocked (${String(res?.code ?? "error")})`;
  if (toolName === "search_restaurants" && Array.isArray(res?.restaurants)) {
    const n = res.restaurants.length;
    return n === 0 ? "0 found" : `${n} found`;
  }
  if (toolName === "get_menu" && Array.isArray(res?.menu)) {
    return `${res.menu.length} dishes`;
  }
  if (toolName === "preview_order" && typeof res?.totalAmount === "number") {
    return `Preview ₹${res.totalAmount}`;
  }
  if ((toolName === "place_order" || toolName === "track_order" || toolName === "cancel_order") && res?.order && typeof res.order === "object") {
    return String((res.order as { status?: string }).status ?? "Done");
  }
  return "Done";
}

export function ChatMessageBody({
  content,
  toolInvocations,
  onQuickPrompt,
  onQuickAddDish,
  disabled,
}: {
  content: string;
  toolInvocations?: ToolInvocationView[];
  onQuickPrompt: (prompt: string) => void;
  onQuickAddDish: (dishId: string) => void;
  disabled: boolean;
}) {
  return (
    <div>
      {content && (
        <div className="md-body">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
        </div>
      )}

      {toolInvocations && toolInvocations.length > 0 && (
        <div className="tool-cards">
          {toolInvocations.map((inv) => {
            const res =
              inv.state === "result" &&
              typeof inv.result === "object" &&
              inv.result !== null
                ? (inv.result as Record<string, unknown>)
                : null;
            const isErr = Boolean(res?.isError || res?.code);

            const restaurants = Array.isArray(res?.restaurants)
              ? (res.restaurants as SafeRestaurantView[])
              : null;
            const menu = Array.isArray(res?.menu)
              ? (res.menu as SafeDishView[])
              : null;
            const previewConfId =
              inv.toolName === "preview_order" &&
              typeof res?.confirmationId === "string"
                ? res
                : null;
            const orderObj =
              (inv.toolName === "place_order" || inv.toolName === "track_order") &&
              res?.order &&
              typeof res.order === "object"
                ? (res.order as OrderView)
                : null;

            return (
              <div key={inv.toolCallId}>
                {restaurants && restaurants.length > 0 && (
                  <div className="mini-grid" style={{ marginBottom: 6 }}>
                    {restaurants.slice(0, 4).map((r) => (
                      <div key={r.id} className="rest-card">
                        <div className="rest-card-head">
                          <span>{r.name}</span>
                          <span className="rating-pill">★ {r.rating}</span>
                        </div>
                        <div className="muted" style={{ fontSize: 12, margin: "4px 0" }}>
                          {r.cuisines.join(", ")} · {r.area}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginTop: 6,
                            fontSize: 12,
                          }}
                        >
                          <span>
                            {r.etaMinutes} min · ₹{r.priceForTwo} for 2
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={disabled || !r.isCurrentlyOpen}
                            onClick={() =>
                              onQuickPrompt(`Show me the menu of ${r.name}`)
                            }
                          >
                            {r.isCurrentlyOpen ? "Menu" : "Closed"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {menu && menu.length > 0 && (
                  <div className="mini-grid" style={{ marginBottom: 6 }}>
                    {menu.slice(0, 6).map((d) => (
                      <div key={d.id} className="dish-card">
                        <div style={{ fontWeight: 600 }}>
                          <span className={dietDotClass(d.diet)} />
                          {d.name}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginTop: 6,
                            fontSize: 12,
                          }}
                        >
                          <span>
                            ₹{d.price} · {d.diet}
                            {d.allergens.length > 0
                              ? ` (${d.allergens.join(", ")})`
                              : ""}
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={disabled}
                            onClick={() => onQuickAddDish(d.id)}
                          >
                            + Add
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {previewConfId && (
                  <div className="preview-card" style={{ marginBottom: 6 }}>
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>
                      Order Preview Ready · ₹{String(previewConfId.totalAmount)}
                    </div>
                    <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
                      {previewConfId.requiresHighValueConfirmation
                        ? "Above ₹2000: requires extra confirmation."
                        : "Reply 'yes' or click below to place this order."}
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={disabled}
                      onClick={() =>
                        onQuickPrompt(
                          previewConfId.requiresHighValueConfirmation
                            ? "yes, I confirm the high-value order"
                            : "yes"
                        )
                      }
                    >
                      {previewConfId.requiresHighValueConfirmation
                        ? "Confirm High-Value Order"
                        : "Yes, Place Order"}
                    </button>
                  </div>
                )}

                {orderObj && (
                  <div className="preview-card" style={{ marginBottom: 6 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <strong>
                        {orderObj.restaurantName} · ₹{orderObj.totalAmount}
                      </strong>
                      <span
                        className={`status-badge ${
                          orderObj.status === "CANCELLED" ? "status-cancelled" : ""
                        }`}
                      >
                        {orderObj.status}
                      </span>
                    </div>
                    {orderObj.status !== "CANCELLED" && (
                      <div className="step-track">
                        {TRACK_STAGES.map((stage, idx) => {
                          const currentIdx = TRACK_STAGES.indexOf(
                            orderObj.status as (typeof TRACK_STAGES)[number]
                          );
                          return (
                            <div
                              key={stage}
                              className={`step-seg ${
                                idx <= currentIdx ? "step-seg-on" : ""
                              }`}
                              title={stage}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <details
                  className={`tool-box ${isErr ? "tool-box-error" : ""}`}
                >
                  <summary>
                    <span>
                      MCP: <code>{inv.toolName}</code>
                    </span>
                    <span>
                      {formatToolBadge(inv.toolName, inv.state, res, isErr)}
                    </span>
                  </summary>
                  <pre>
                    args: {JSON.stringify(inv.args, null, 2)}
                    {inv.state === "result"
                      ? `\nresult: ${JSON.stringify(inv.result, null, 2)}`
                      : ""}
                  </pre>
                </details>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
