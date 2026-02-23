# Weather Agent

A conversational weather assistant powered by AI. Ask questions about the weather in natural language and get real-time data for any location worldwide.

## Features

- Natural language weather queries (e.g., "What's the weather like in Tokyo this week?")
- Real-time weather data from [Open-Meteo](https://open-meteo.com) (free, no API key required)
- AI responses powered by Groq's Llama 3.3 70B model
- Guest mode — up to 5 queries without signing in
- Full chat history for authenticated users
- Session adoption — guest chat history is preserved when you sign in
- Weather results cached (30 min TTL for weather data, 7 days for geocoding)

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16, React 19, TypeScript |
| Backend | [Convex](https://convex.dev) (real-time database + serverless functions) |
| AI | [Groq](https://groq.com) (Llama 3.3 70B) |
| Auth | [Clerk](https://clerk.com) |
| Weather data | [Open-Meteo](https://open-meteo.com) (free, no API key needed) |
| UI | Tailwind CSS, shadcn/ui, Radix UI |

## Getting Started

### Prerequisites

- Node.js 18+
- A [Convex](https://convex.dev) account (free)
- A [Clerk](https://clerk.com) account (free)
- A [Groq](https://console.groq.com) API key (free)

### 1. Clone and install

```bash
git clone https://github.com/mkazantsev/wagent.git
cd wagent
npm install
```

### 2. Set up Convex

```bash
npx convex dev
```

This will create a new Convex project and start the dev server. Copy the `NEXT_PUBLIC_CONVEX_URL` printed in the output.

### 3. Set up Clerk

1. Create a new application at [clerk.com](https://clerk.com).
2. Go to **Configure → Webhooks** and add a webhook endpoint at `<your-domain>/clerk-users-webhook`.
   - Select the `user.created` and `user.updated` events.
   - Copy the **Signing Secret** — this is your `CLERK_WEBHOOK_SECRET`.
3. Go to **Configure → JWT Templates**. Your Clerk issuer domain is shown there — this is your `CLERK_JWT_ISSUER_DOMAIN` (e.g. `https://xxx.clerk.accounts.dev`).

### 4. Configure environment variables

```bash
cp .env.example .env.local
```

Fill in all values. See [Environment Variables](#environment-variables) for details.

### 5. Start the development server

Run both servers concurrently (in separate terminals):

```bash
# Terminal 1 — Convex backend
npx convex dev

# Terminal 2 — Next.js frontend
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment Variables

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_CONVEX_URL` | Your Convex deployment URL (from `npx convex dev`) |
| `CLERK_WEBHOOK_SECRET` | Clerk webhook signing secret (for syncing users to Convex) |
| `CLERK_JWT_ISSUER_DOMAIN` | Your Clerk issuer domain (e.g. `https://xxx.clerk.accounts.dev`) |
| `GROQ_API_KEY` | Your Groq API key from [console.groq.com](https://console.groq.com) |

## Project Structure

```
├── app/
│   ├── api/chat/route.ts      # Streaming chat API route with tool calls
│   ├── layout.tsx             # Root layout (Clerk + Convex providers)
│   └── page.tsx               # Main chat UI page
├── components/
│   └── chat/                  # Chat UI components (panel, messages, weather cards)
├── convex/
│   ├── schema.ts              # Database schema
│   ├── chats.ts               # Chat/message management and guest quota enforcement
│   ├── weather.ts             # Weather data fetching and caching
│   ├── users.ts               # Clerk user sync
│   └── http.ts                # Clerk webhook handler
├── hooks/                     # React hooks for session and guest identity
└── lib/                       # Utilities and Convex client setup
```

## Guest Mode

Unauthenticated users can send up to 5 weather queries. When the limit is reached, they are prompted to sign in. Signing in automatically adopts the existing guest chat history.

## Deployment

### Deploy to Vercel

1. Push the repo to GitHub.
2. Import the repo in [Vercel](https://vercel.com).
3. Add all environment variables in the Vercel project settings.
4. Deploy the Convex backend: `npx convex deploy`.

## License

MIT
