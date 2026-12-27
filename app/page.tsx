"use client";

import { useEffect, useState } from "react";
import { AuthCard } from "@/components/AuthCard";
import { GenieWorkspace } from "@/components/GenieWorkspace";
import type { PublicUserProfile } from "@/lib/types";

export default function HomePage() {
  const [user, setUser] = useState<PublicUserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (res) => {
        if (res.ok) {
          const data = await res.json();
          setUser(data.user);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <main style={{ padding: 48, textAlign: "center" }} className="muted">
        Loading Twiggy Genie...
      </main>
    );
  }

  if (!user) {
    return <AuthCard onAuthenticated={setUser} />;
  }

  return <GenieWorkspace user={user} onLoggedOut={() => setUser(null)} />;
}
