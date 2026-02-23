'use client';

import { SignInButton, UserButton } from "@clerk/nextjs";
import { Authenticated, Unauthenticated } from "convex/react";
import { ChatPanel } from "@/components/chat/chat-panel";

export default function Home() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 backdrop-blur-sm bg-slate-950/80 border-b border-slate-800">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-lg font-semibold bg-gradient-to-r from-sky-400 to-violet-400 bg-clip-text text-transparent">
              Weather Agent
            </span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/20">
              beta
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Authenticated>
              <UserButton
                appearance={{
                  elements: {
                    avatarBox: "w-8 h-8",
                  },
                }}
              />
            </Authenticated>
            <Unauthenticated>
              <SignInButton mode="modal">
                <button className="text-sm text-slate-400 hover:text-slate-200 transition-colors">
                  Sign In
                </button>
              </SignInButton>
            </Unauthenticated>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="pt-14 min-h-screen flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-2xl">
          {/* Hero text - only visible when chat is empty */}
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold text-slate-100 mb-2">
              Ask about the weather
            </h1>
            <p className="text-slate-400">
              Get real-time weather data for any location worldwide
            </p>
          </div>

          {/* Chat Panel */}
          <ChatPanel />

          {/* Footer */}
          <p className="text-center text-xs text-slate-600 mt-4">
            Powered by Groq • Weather data from Open-Meteo
          </p>
        </div>
      </main>
    </div>
  );
}
