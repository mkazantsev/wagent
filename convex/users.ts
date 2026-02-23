import { internalMutation } from "./_generated/server";
import { v } from "convex/values";

export const upsertUser = internalMutation({
  args: {
    tokenIdentifier: v.string(), // The Clerk ID (user_2N...)
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    image: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // 1. Check if user exists
    const user = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", args.tokenIdentifier))
      .unique();

    if (user) {
      // 2. Update existing user
      await ctx.db.patch(user._id, {
        name: args.name,
        email: args.email,
        // image: args.image // Update if you want
      });
    } else {
      // 3. Create new user
      await ctx.db.insert("users", {
        tokenIdentifier: args.tokenIdentifier,
        name: args.name,
        email: args.email,
        // We'll handle the "Guest Adoption" link in a separate flow
      });
    }
  },
});
