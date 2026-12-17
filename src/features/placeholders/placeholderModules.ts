export interface PlaceholderModuleSpec {
  title: string;
  routePath: string;
  summary: string;
  plannedCapabilities: readonly string[];
  guardrails: readonly string[];
}

export const PLACEHOLDER_MODULES: Record<string, PlaceholderModuleSpec> = {
  members: {
    title: "Members",
    routePath: "/members",
    summary:
      "Manage your full member list, review unverified register entries, and share digital membership cards.",
    plannedCapabilities: [
      "Search and filter members by active, expiring soon, overdue, or needs verification",
      "Import existing physical register spreadsheets safely without guessing missing dates",
      "Open and share a clean Digital Membership Card for any member",
    ],
    guardrails: [
      "Unverified members never receive automated payment reminders",
      "Missing register dates or fees stay blank until you confirm them",
    ],
  },
  memberships: {
    title: "Memberships & Plans",
    routePath: "/memberships",
    summary:
      "Set up membership plans, review upcoming renewals, and keep each member's agreed price consistent.",
    plannedCapabilities: [
      "Create and edit monthly, quarterly, half-yearly, and annual plans",
      "Renewals default to the member's previous agreed price, with manual override",
      "Early renewals extend from current expiry; late renewals start on confirmation",
    ],
    guardrails: [
      "Price changes and date overrides are recorded with your reason",
      "Partial-payment membership activation follows your gym preference",
    ],
  },
  payments: {
    title: "Payments",
    routePath: "/payments",
    summary:
      "Record cash and direct UPI payments, track pending instalments, and issue payment links.",
    plannedCapabilities: [
      "Quick floor entry for cash and direct UPI payments with optional reference",
      "Simple INR payment receipts for members",
      "Online payment links that update balances only after confirmed settlement",
    ],
    guardrails: [
      "All receipts and corrections keep full payment history intact",
      "Refunds are recorded as separate entries rather than overwriting past payments",
    ],
  },
  inbox: {
    title: "WhatsApp Inbox",
    routePath: "/inbox",
    summary:
      "Read member replies, respond directly, and keep track of WhatsApp messaging windows.",
    plannedCapabilities: [
      "Live two-way member messages in one clean conversation list",
      "Free-form replies within 24 hours of a member message, or approved templates after",
      "Quick direct WhatsApp shortcut when you need to follow up on the floor",
    ],
    guardrails: [
      "Members who reply STOP or opt out are paused immediately",
      "Uses official WhatsApp Business messaging rules",
    ],
  },
  automations: {
    title: "Automations",
    routePath: "/automations",
    summary:
      "Configure automatic renewal reminders, due-date nudges, and quiet hours for your gym.",
    plannedCapabilities: [
      "Set reminder timing before expiry, on due dates, and for overdue balances",
      "Choose approved English reminder templates",
      "Review scheduled, completed, and paused reminder runs",
    ],
    guardrails: [
      "Only verified members with WhatsApp opt-in receive automated reminders",
      "Quiet hours are respected so members are never messaged late at night",
    ],
  },
  reports: {
    title: "Reports",
    routePath: "/reports",
    summary:
      "Review monthly collections, overdue balances, and export clean spreadsheets for your records.",
    plannedCapabilities: [
      "Compare collected revenue vs expected renewals by month",
      "View collections split across cash, direct UPI, and payment links",
      "Download safe CSV summaries for accounting",
    ],
    guardrails: [
      "Sample demo numbers remain completely separate from real gym data",
      "Totals match your payment history to the rupee",
    ],
  },
  settings: {
    title: "Settings",
    routePath: "/settings",
    summary:
      "Customize your gym name, static UPI QR or ID, and reminder preferences.",
    plannedCapabilities: [
      "Update gym display name, location, and static UPI ID for collection",
      "Choose whether partial payments activate a membership immediately",
      "Manage connected payment and WhatsApp settings",
    ],
    guardrails: [
      "Owner-only access keeps financial controls restricted",
      "Private integration keys are never exposed in the browser",
    ],
  },
};
