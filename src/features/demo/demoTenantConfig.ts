export interface DemoTenantConfig {
  id: string;
  brandName: string;
  shortCode: string;
  locationLabel: string;
  ownerName: string;
  vpaHandle: string;
  timezone: string;
  memberCount: number;
  tagline: string;
}

export const DEMO_TENANTS: readonly DemoTenantConfig[] = [
  {
    id: "demo-ironforge-blr",
    brandName: "IronForge Athletics",
    shortCode: "IFA",
    locationLabel: "Indiranagar, Bengaluru",
    ownerName: "Vikram Deshmukh (Demo Owner)",
    vpaHandle: "ironforge.demo@upi",
    timezone: "Asia/Kolkata",
    memberCount: 412,
    tagline: "Strength & Conditioning · Fictional Sandbox",
  },
  {
    id: "demo-vanguard-bom",
    brandName: "Vanguard Barbell Club",
    shortCode: "VBC",
    locationLabel: "Bandra West, Mumbai",
    ownerName: "Rohan Kulkarni (Demo Owner)",
    vpaHandle: "vanguard.demo@upi",
    timezone: "Asia/Kolkata",
    memberCount: 348,
    tagline: "Powerlifting & Metabolic Lab · Fictional Sandbox",
  },
] as const;

export const DEFAULT_DEMO_TENANT = DEMO_TENANTS[0]!;
