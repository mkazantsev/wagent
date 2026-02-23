"use client";

import { useEffect, useRef } from "react";
import { useUser } from "@clerk/nextjs";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useSession } from "./use-session";

/**
 * Hook to automatically adopt guest sessions when a user signs in.
 * This links any existing guest chat history to the authenticated user.
 */
export function useSessionAdoption() {
  const { user, isLoaded: userLoaded } = useUser();
  const { sessionId, isLoading: sessionLoading } = useSession();
  const adoptSession = useMutation(api.chats.adoptGuestSession);

  // Track if we've already adopted to prevent double-adoption
  const hasAdopted = useRef(false);

  useEffect(() => {
    // Wait for both user and session to be loaded
    if (!userLoaded || sessionLoading) return;

    // Only adopt once per component lifecycle
    if (hasAdopted.current) return;

    // Only adopt if user is signed in and we have a session
    if (user && sessionId) {
      hasAdopted.current = true;

      adoptSession({ sessionId })
        .then((result) => {
          if (result.adopted > 0) {
            console.log(`[Session Adoption] Linked ${result.adopted} guest chat(s) to user`);
          }
        })
        .catch((error) => {
          console.error("[Session Adoption] Error:", error);
          // Reset flag to allow retry on next render
          hasAdopted.current = false;
        });
    }
  }, [user, userLoaded, sessionId, sessionLoading, adoptSession]);
}
