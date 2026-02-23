import { ConvexHttpClient } from "convex/browser";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL!;

// Server-side Convex client for API routes
export const convex = new ConvexHttpClient(convexUrl);
