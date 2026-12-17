import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RAZORPAY_WEBHOOK_SECRET = Deno.env.get("RAZORPAY_WEBHOOK_SECRET") ?? "";

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyRazorpaySignature(rawBody: string, sigHeader: string | null): Promise<boolean> {
  if (!RAZORPAY_WEBHOOK_SECRET || !sigHeader) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(RAZORPAY_WEBHOOK_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  const actualHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return timingSafeEqualHex(actualHex, sigHeader.toLowerCase());
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const rawBody = await req.text();
  const sigValid = await verifyRazorpaySignature(rawBody, req.headers.get("X-Razorpay-Signature"));
  if (!sigValid) {
    return new Response(JSON.stringify({ error: "Invalid signature" }), { status: 401 });
  }

  const eventId = req.headers.get("X-Razorpay-Event-Id") ?? "";
  const payload = JSON.parse(rawBody) as {
    event?: string;
    payload?: {
      payment?: {
        entity?: {
          id?: string;
          amount?: number;
          currency?: string;
          status?: string;
          notes?: { gym_id?: string; obligation_id?: string };
        };
      };
      payment_link?: {
        entity?: {
          id?: string;
          notes?: { gym_id?: string; obligation_id?: string };
        };
      };
    };
  };

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  const paymentEntity = payload.payload?.payment?.entity;
  const linkEntity = payload.payload?.payment_link?.entity;
  const dedupeId = eventId || `rzp:${payload.event}:${paymentEntity?.id ?? linkEntity?.id ?? "unknown"}`;

  const { error: dupErr } = await admin.from("webhook_events").insert({
    provider: "razorpay",
    provider_event_id: dedupeId,
    gym_id: paymentEntity?.notes?.gym_id ?? linkEntity?.notes?.gym_id ?? null,
    signature_verified: true,
    payload_json: payload,
    processing_status: "received",
  });

  if (dupErr) {
    return new Response(JSON.stringify({ ok: true, duplicate: true }), { status: 200 });
  }

  if (
    (payload.event === "payment_link.paid" || payload.event === "payment.captured") &&
    paymentEntity?.id &&
    paymentEntity.status === "captured" &&
    paymentEntity.currency === "INR" &&
    typeof paymentEntity.amount === "number"
  ) {
    const linkId = linkEntity?.id ?? "";
    let gymId = paymentEntity.notes?.gym_id ?? linkEntity?.notes?.gym_id ?? null;
    let obligationId = paymentEntity.notes?.obligation_id ?? linkEntity?.notes?.obligation_id ?? null;

    // Resolve trusted references from stored payment_links if linkId is present
    if (linkId) {
      const { data: storedLink } = await admin
        .from("payment_links")
        .select("gym_id, obligation_id")
        .eq("razorpay_link_id", linkId)
        .maybeSingle();
      if (storedLink) {
        gymId = storedLink.gym_id;
        obligationId = storedLink.obligation_id;
      }
    }

    if (gymId && obligationId) {
      await admin.rpc("settle_razorpay_payment", {
        p_gym_id: gymId,
        p_obligation_id: obligationId,
        p_razorpay_link_id: linkId,
        p_provider_payment_id: paymentEntity.id,
        p_amount_paise: paymentEntity.amount,
      });

      await admin
        .from("webhook_events")
        .update({ processing_status: "processed" })
        .eq("provider", "razorpay")
        .eq("provider_event_id", dedupeId);
    }
  }

  return new Response(JSON.stringify({ ok: true }), { status: 200 });
});
