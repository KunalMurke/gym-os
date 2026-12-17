export type TimeframeKey = "30D" | "90D" | "6M";

export interface RevenueSeriesPoint {
  label: string;
  collectedPaise: number;
  expectedPaise: number;
  overduePaise: number;
}

export interface AutomationJobItem {
  id: string;
  name: string;
  scheduleLabel: string;
  eligibleCount: number;
  pausedCount: number;
  state: "scheduled" | "paused" | "active" | "unavailable";
  stateLabel: string;
  detail: string;
}

export interface OpportunityTrack {
  id: "overdue" | "partial" | "unverified";
  title: string;
  subtitle: string;
  count: number;
  potentialPaise: number | null;
  urgency: "error" | "pending" | "warning";
}

export interface ActionQueueItem {
  id: string;
  memberCode: string;
  memberName: string;
  phoneMasked: string;
  category: "overdue" | "partial" | "unverified" | "whatsapp";
  planName: string;
  agreedPricePaise: number | null;
  balancePaise: number;
  expiryDateLabel: string | null;
  verificationStatus: "verified" | "unverified";
  whatsappOptIn: boolean;
  headline: string;
  subtext: string;
  urgencyLabel: string;
}

export interface TenantDashboardDataset {
  cycleLabel: string;
  timeframes: Record<
    TimeframeKey,
    {
      collectedPaise: number;
      expectedPaise: number;
      overduePaise: number;
      partialBalancePaise: number;
      collectionDeltaPct: string;
      series: RevenueSeriesPoint[];
    }
  >;
  radar: {
    totalMembers: number;
    verifiedEligible: number;
    unverifiedBlocked: number;
    optedOut: number;
    jobs: AutomationJobItem[];
  };
  opportunities: OpportunityTrack[];
  actions: ActionQueueItem[];
}

export const DEMO_DASHBOARD_DATA: Record<string, TenantDashboardDataset> = {
  "demo-ironforge-blr": {
    cycleLabel: "December 2026",
    timeframes: {
      "30D": {
        collectedPaise: 48250000,
        expectedPaise: 54950000,
        overduePaise: 4850000,
        partialBalancePaise: 1850000,
        collectionDeltaPct: "+11.4%",
        series: [
          { label: "Wk 1", collectedPaise: 11200000, expectedPaise: 12600000, overduePaise: 950000 },
          { label: "Wk 2", collectedPaise: 12950000, expectedPaise: 14100000, overduePaise: 1150000 },
          { label: "Wk 3", collectedPaise: 11800000, expectedPaise: 13850000, overduePaise: 1450000 },
          { label: "Wk 4", collectedPaise: 12300000, expectedPaise: 14400000, overduePaise: 1300000 },
        ],
      },
      "90D": {
        collectedPaise: 139400000,
        expectedPaise: 156200000,
        overduePaise: 11200000,
        partialBalancePaise: 5600000,
        collectionDeltaPct: "+8.9%",
        series: [
          { label: "Oct 1–15", collectedPaise: 21800000, expectedPaise: 24500000, overduePaise: 1900000 },
          { label: "Oct 16–31", collectedPaise: 23400000, expectedPaise: 25900000, overduePaise: 1700000 },
          { label: "Nov 1–15", collectedPaise: 22900000, expectedPaise: 26200000, overduePaise: 2100000 },
          { label: "Nov 16–30", collectedPaise: 23050000, expectedPaise: 24650000, overduePaise: 1650000 },
          { label: "Dec 1–15", collectedPaise: 24150000, expectedPaise: 26700000, overduePaise: 1950000 },
          { label: "Dec 16–31", collectedPaise: 24100000, expectedPaise: 28250000, overduePaise: 1900000 },
        ],
      },
      "6M": {
        collectedPaise: 274800000,
        expectedPaise: 304500000,
        overduePaise: 19800000,
        partialBalancePaise: 9900000,
        collectionDeltaPct: "+14.2%",
        series: [
          { label: "Jul", collectedPaise: 41200000, expectedPaise: 46500000, overduePaise: 3800000 },
          { label: "Aug", collectedPaise: 43800000, expectedPaise: 48200000, overduePaise: 3100000 },
          { label: "Sep", collectedPaise: 45100000, expectedPaise: 49600000, overduePaise: 2950000 },
          { label: "Oct", collectedPaise: 45200000, expectedPaise: 50400000, overduePaise: 3600000 },
          { label: "Nov", collectedPaise: 45950000, expectedPaise: 50850000, overduePaise: 3750000 },
          { label: "Dec", collectedPaise: 53550000, expectedPaise: 58950000, overduePaise: 2600000 },
        ],
      },
    },
    radar: {
      totalMembers: 412,
      verifiedEligible: 334,
      unverifiedBlocked: 64,
      optedOut: 14,
      jobs: [
        {
          id: "job-pre-expiry",
          name: "Upcoming renewal reminders",
          scheduleLabel: "Daily at 9:00 AM",
          eligibleCount: 28,
          pausedCount: 6,
          state: "scheduled",
          stateLabel: "28 ready",
          detail: "28 verified members due in 3 days; 6 unverified members paused.",
        },
        {
          id: "job-overdue",
          name: "Overdue payment follow-ups",
          scheduleLabel: "Daily at 11:30 AM",
          eligibleCount: 19,
          pausedCount: 11,
          state: "paused",
          stateLabel: "11 paused",
          detail: "Unverified register entries are skipped automatically.",
        },
        {
          id: "job-window",
          name: "Member replies",
          scheduleLabel: "24-hour reply window",
          eligibleCount: 3,
          pausedCount: 0,
          state: "active",
          stateLabel: "3 unread",
          detail: "Sample member messages waiting in your WhatsApp Inbox.",
        },
        {
          id: "job-cron",
          name: "Automated WhatsApp sending",
          scheduleLabel: "Demo preview",
          eligibleCount: 0,
          pausedCount: 0,
          state: "unavailable",
          stateLabel: "Demo only",
          detail: "Live WhatsApp sending is turned off in Demo Mode.",
        },
      ],
    },
    opportunities: [
      {
        id: "overdue",
        title: "Overdue payments",
        subtitle: "Expired within 14 days · Verified members",
        count: 19,
        potentialPaise: 4850000,
        urgency: "error",
      },
      {
        id: "partial",
        title: "Pending instalments",
        subtitle: "Split cash or UPI balances awaiting closure",
        count: 8,
        potentialPaise: 1850000,
        urgency: "pending",
      },
      {
        id: "unverified",
        title: "Members to verify",
        subtitle: "Missing register details paused from reminders",
        count: 64,
        potentialPaise: null,
        urgency: "warning",
      },
    ],
    actions: [
      {
        id: "act-1",
        memberCode: "IFA-0184",
        memberName: "Aarav Nair",
        phoneMasked: "+91 98*** 41209",
        category: "overdue",
        planName: "Quarterly Strength",
        agreedPricePaise: 650000,
        balancePaise: 650000,
        expiryDateLabel: "02 Dec 2026",
        verificationStatus: "verified",
        whatsappOptIn: true,
        headline: "Renewal overdue by 4 days",
        subtext: "Previous agreed fee ₹6,500 (standard rate ₹7,500).",
        urgencyLabel: "4d overdue",
      },
      {
        id: "act-2",
        memberCode: "IFA-0291",
        memberName: "Sneha Kulkarni",
        phoneMasked: "+91 97*** 88214",
        category: "partial",
        planName: "Annual Performance",
        agreedPricePaise: 1800000,
        balancePaise: 600000,
        expiryDateLabel: "19 Nov 2027",
        verificationStatus: "verified",
        whatsappOptIn: true,
        headline: "₹6,000 instalment remaining",
        subtext: "₹12,000 paid via UPI · Second instalment due 08 Dec.",
        urgencyLabel: "Instalment",
      },
      {
        id: "act-3",
        memberCode: "IFA-0076",
        memberName: "Kabir Sharma",
        phoneMasked: "+91 99*** 10455",
        category: "unverified",
        planName: "Register Import",
        agreedPricePaise: null,
        balancePaise: 0,
        expiryDateLabel: null,
        verificationStatus: "unverified",
        whatsappOptIn: false,
        headline: "Missing expiry date and fee in register",
        subtext: "Paused from reminders until you confirm the details.",
        urgencyLabel: "To verify",
      },
      {
        id: "act-4",
        memberCode: "IFA-0342",
        memberName: "Meera Iyer",
        phoneMasked: "+91 96*** 55018",
        category: "whatsapp",
        planName: "Half-Yearly Conditioning",
        agreedPricePaise: 1150000,
        balancePaise: 1150000,
        expiryDateLabel: "09 Dec 2026",
        verificationStatus: "verified",
        whatsappOptIn: true,
        headline: 'Asked: "Can I pay ₹6k today & ₹5.5k on Friday?"',
        subtext: "Unread WhatsApp message · 24-hour reply window open.",
        urgencyLabel: "Unread reply",
      },
      {
        id: "act-5",
        memberCode: "IFA-0118",
        memberName: "Devansh Mehta",
        phoneMasked: "+91 98*** 77320",
        category: "overdue",
        planName: "Monthly Open Gym",
        agreedPricePaise: 240000,
        balancePaise: 240000,
        expiryDateLabel: "29 Nov 2026",
        verificationStatus: "verified",
        whatsappOptIn: true,
        headline: "Renewal overdue by 7 days",
        subtext: "Previous agreed fee ₹2,400 · Starts on renewal confirmation.",
        urgencyLabel: "7d overdue",
      },
      {
        id: "act-6",
        memberCode: "IFA-0405",
        memberName: "Pooja Rao",
        phoneMasked: "+91 91*** 33902",
        category: "unverified",
        planName: "Register Import",
        agreedPricePaise: 250000,
        balancePaise: 0,
        expiryDateLabel: null,
        verificationStatus: "unverified",
        whatsappOptIn: true,
        headline: "Expiry date unclear from register",
        subtext: "Confirm expiry date before sending renewal reminders.",
        urgencyLabel: "To verify",
      },
    ],
  },
  "demo-vanguard-bom": {
    cycleLabel: "December 2026",
    timeframes: {
      "30D": {
        collectedPaise: 39600000,
        expectedPaise: 44200000,
        overduePaise: 3150000,
        partialBalancePaise: 1450000,
        collectionDeltaPct: "+9.2%",
        series: [
          { label: "Wk 1", collectedPaise: 9400000, expectedPaise: 10500000, overduePaise: 700000 },
          { label: "Wk 2", collectedPaise: 10150000, expectedPaise: 11200000, overduePaise: 850000 },
          { label: "Wk 3", collectedPaise: 9850000, expectedPaise: 11050000, overduePaise: 800000 },
          { label: "Wk 4", collectedPaise: 10200000, expectedPaise: 11450000, overduePaise: 800000 },
        ],
      },
      "90D": {
        collectedPaise: 114200000,
        expectedPaise: 126800000,
        overduePaise: 8400000,
        partialBalancePaise: 4200000,
        collectionDeltaPct: "+7.6%",
        series: [
          { label: "Oct 1–15", collectedPaise: 18200000, expectedPaise: 20100000, overduePaise: 1400000 },
          { label: "Oct 16–31", collectedPaise: 18900000, expectedPaise: 20800000, overduePaise: 1350000 },
          { label: "Nov 1–15", collectedPaise: 18400000, expectedPaise: 20900000, overduePaise: 1500000 },
          { label: "Nov 16–30", collectedPaise: 19100000, expectedPaise: 21100000, overduePaise: 1300000 },
          { label: "Dec 1–15", collectedPaise: 19800000, expectedPaise: 21800000, overduePaise: 1450000 },
          { label: "Dec 16–31", collectedPaise: 19800000, expectedPaise: 22100000, overduePaise: 1400000 },
        ],
      },
      "6M": {
        collectedPaise: 224500000,
        expectedPaise: 248000000,
        overduePaise: 15200000,
        partialBalancePaise: 8300000,
        collectionDeltaPct: "+12.1%",
        series: [
          { label: "Jul", collectedPaise: 34200000, expectedPaise: 38100000, overduePaise: 2800000 },
          { label: "Aug", collectedPaise: 35800000, expectedPaise: 39400000, overduePaise: 2600000 },
          { label: "Sep", collectedPaise: 36900000, expectedPaise: 40500000, overduePaise: 2400000 },
          { label: "Oct", collectedPaise: 37100000, expectedPaise: 40900000, overduePaise: 2750000 },
          { label: "Nov", collectedPaise: 37500000, expectedPaise: 42000000, overduePaise: 2800000 },
          { label: "Dec", collectedPaise: 43000000, expectedPaise: 47100000, overduePaise: 1850000 },
        ],
      },
    },
    radar: {
      totalMembers: 348,
      verifiedEligible: 298,
      unverifiedBlocked: 39,
      optedOut: 11,
      jobs: [
        {
          id: "job-pre-expiry",
          name: "Upcoming renewal reminders",
          scheduleLabel: "Daily at 9:00 AM",
          eligibleCount: 21,
          pausedCount: 4,
          state: "scheduled",
          stateLabel: "21 ready",
          detail: "21 verified members due in 3 days; 4 unverified members paused.",
        },
        {
          id: "job-overdue",
          name: "Overdue payment follow-ups",
          scheduleLabel: "Daily at 11:30 AM",
          eligibleCount: 12,
          pausedCount: 7,
          state: "paused",
          stateLabel: "7 paused",
          detail: "Unverified register entries are skipped automatically.",
        },
        {
          id: "job-window",
          name: "Member replies",
          scheduleLabel: "24-hour reply window",
          eligibleCount: 2,
          pausedCount: 0,
          state: "active",
          stateLabel: "2 unread",
          detail: "Sample member messages waiting in your WhatsApp Inbox.",
        },
        {
          id: "job-cron",
          name: "Automated WhatsApp sending",
          scheduleLabel: "Demo preview",
          eligibleCount: 0,
          pausedCount: 0,
          state: "unavailable",
          stateLabel: "Demo only",
          detail: "Live WhatsApp sending is turned off in Demo Mode.",
        },
      ],
    },
    opportunities: [
      {
        id: "overdue",
        title: "Overdue payments",
        subtitle: "Expired within 14 days · Verified members",
        count: 12,
        potentialPaise: 3150000,
        urgency: "error",
      },
      {
        id: "partial",
        title: "Pending instalments",
        subtitle: "Split cash or UPI balances awaiting closure",
        count: 6,
        potentialPaise: 1450000,
        urgency: "pending",
      },
      {
        id: "unverified",
        title: "Members to verify",
        subtitle: "Missing register details paused from reminders",
        count: 39,
        potentialPaise: null,
        urgency: "warning",
      },
    ],
    actions: [
      {
        id: "act-v1",
        memberCode: "VBC-0092",
        memberName: "Siddharth Joshi",
        phoneMasked: "+91 98*** 62104",
        category: "overdue",
        planName: "Barbell Club Quarterly",
        agreedPricePaise: 780000,
        balancePaise: 780000,
        expiryDateLabel: "01 Dec 2026",
        verificationStatus: "verified",
        whatsappOptIn: true,
        headline: "Renewal overdue by 5 days",
        subtext: "Previous agreed fee ₹7,800 (standard rate ₹9,000).",
        urgencyLabel: "5d overdue",
      },
      {
        id: "act-v2",
        memberCode: "VBC-0215",
        memberName: "Ananya Patwardhan",
        phoneMasked: "+91 97*** 14920",
        category: "partial",
        planName: "Annual Strength",
        agreedPricePaise: 2200000,
        balancePaise: 700000,
        expiryDateLabel: "15 Oct 2027",
        verificationStatus: "verified",
        whatsappOptIn: true,
        headline: "₹7,000 cash balance remaining",
        subtext: "₹15,000 paid at desk · Final instalment due 10 Dec.",
        urgencyLabel: "Instalment",
      },
      {
        id: "act-v3",
        memberCode: "VBC-0031",
        memberName: "Farhan Shaikh",
        phoneMasked: "+91 99*** 40182",
        category: "unverified",
        planName: "Register Import",
        agreedPricePaise: null,
        balancePaise: 0,
        expiryDateLabel: null,
        verificationStatus: "unverified",
        whatsappOptIn: false,
        headline: "Blank fee in physical register",
        subtext: "Paused from reminders until you confirm the fee.",
        urgencyLabel: "To verify",
      },
    ],
  },
};
