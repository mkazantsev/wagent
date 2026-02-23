import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { Webhook } from "svix";

type ClerkUserWebhookEvent = {
  type: "user.created" | "user.updated";
  data: {
    id: string;
    first_name: string | null;
    last_name: string | null;
    email_addresses: Array<{ email_address: string }>;
    image_url: string | null;
  };
};

type ClerkWebhookEvent = ClerkUserWebhookEvent | {
  type: string;
  data: Record<string, unknown>;
};

const http = httpRouter();

http.route({
  path: "/clerk-users-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    // 1. Validate the Signature (Security Critical)
    const payloadString = await request.text();
    const headerPayload = request.headers;

    try {
      const wh = new Webhook(process.env.CLERK_WEBHOOK_SECRET!);
      const event = wh.verify(payloadString, {
        "svix-id": headerPayload.get("svix-id")!,
        "svix-timestamp": headerPayload.get("svix-timestamp")!,
        "svix-signature": headerPayload.get("svix-signature")!,
      }) as ClerkWebhookEvent;

      // 2. Handle the Event
      if (event.type === "user.created" || event.type === "user.updated") {
        const userEvent = event as ClerkUserWebhookEvent;
        const { id, first_name, last_name, email_addresses, image_url } = userEvent.data;

        await ctx.runMutation(internal.users.upsertUser, {
          tokenIdentifier: id,
          name: `${first_name ?? ""} ${last_name ?? ""}`.trim(),
          email: email_addresses[0]?.email_address,
          image: image_url ?? undefined,
        });
      }

      return new Response(null, { status: 200 });
    } catch (err) {
      console.error("Webhook Error:", err);
      return new Response("Webhook Error", { status: 400 });
    }
  }),
});

export default http;