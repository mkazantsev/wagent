"use client";

import { useState, useEffect, useCallback } from "react";

const SESSION_KEY = "wagent_session_id";

/**
 * Generate a UUID v4
 */
function generateUUID(): string {
  return crypto.randomUUID();
}

/**
 * Hook to manage session ID in localStorage.
 * Creates a new session ID if one doesn't exist.
 */
export function useSession() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Get or create session ID from localStorage
    let stored = localStorage.getItem(SESSION_KEY);
    
    if (!stored) {
      stored = generateUUID();
      localStorage.setItem(SESSION_KEY, stored);
    }
    
    setSessionId(stored);
    setIsLoading(false);
  }, []);

  /**
   * Regenerate the session ID.
   * Useful when user logs out and you want to start fresh.
   */
  const regenerateSession = useCallback(() => {
    const newId = generateUUID();
    localStorage.setItem(SESSION_KEY, newId);
    setSessionId(newId);
    return newId;
  }, []);

  /**
   * Clear the session entirely.
   */
  const clearSession = useCallback(() => {
    localStorage.removeItem(SESSION_KEY);
    setSessionId(null);
  }, []);

  return {
    sessionId,
    isLoading,
    regenerateSession,
    clearSession,
  };
}
