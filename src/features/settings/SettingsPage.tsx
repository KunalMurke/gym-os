import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { CheckCircle2, ShieldAlert, Upload } from "lucide-react";
import { useAuth } from "@/app/authContext";
import { useDemoSession } from "@/app/demoSessionContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/state-views";
import { supabase } from "@/lib/supabase";

const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

async function isValidImageMagicBytes(file: File): Promise<boolean> {
  const buf = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isPng =
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp =
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50;
  return isPng || isJpeg || isWebp;
}

export function SettingsPage() {
  const { isAuthenticated, activeGym, refreshGyms } = useAuth();
  const { tenant } = useDemoSession();

  const [gymName, setGymName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [address, setAddress] = useState("");
  const [businessInfo, setBusinessInfo] = useState("");
  const [upiVpa, setUpiVpa] = useState("");
  const [accentHex, setAccentHex] = useState("#C6FF38");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [activatePartial, setActivatePartial] = useState(false);
  const [lateRenewalToday, setLateRenewalToday] = useState(true);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [defaultDueDays, setDefaultDueDays] = useState<number>(7);

  const loadSettings = useCallback(async () => {
    if (!isAuthenticated) {
      setGymName(tenant.brandName);
      setAddress(tenant.locationLabel);
      setUpiVpa(tenant.vpaHandle);
      setTimezone(tenant.timezone);
      return;
    }
    if (!supabase || !activeGym) return;
    setLoading(true);
    const [gymRes, setRes] = await Promise.all([
      supabase.from("gyms").select("*").eq("id", activeGym.id).single(),
      supabase.from("gym_settings").select("*").eq("gym_id", activeGym.id).single(),
    ]);
    setLoading(false);

    if (gymRes.data) {
      const g = gymRes.data as {
        name: string;
        contact_phone: string | null;
        address: string | null;
        business_info: string | null;
        upi_vpa: string | null;
        brand_accent_hex: string;
        timezone: string;
        logo_url: string | null;
      };
      setGymName(g.name);
      setContactPhone(g.contact_phone ?? "");
      setAddress(g.address ?? "");
      setBusinessInfo(g.business_info ?? "");
      setUpiVpa(g.upi_vpa ?? "");
      setAccentHex(g.brand_accent_hex);
      setTimezone(g.timezone);
      setLogoUrl(g.logo_url);
    }

    if (setRes.data) {
      const s = setRes.data as {
        activate_on_partial_payment: boolean;
        late_renewal_starts_on_confirmation: boolean;
      };
      setActivatePartial(s.activate_on_partial_payment);
      setLateRenewalToday(s.late_renewal_starts_on_confirmation);
      const rawDays = (setRes.data as { default_due_days_from_start?: number })
        .default_due_days_from_start;
      if (typeof rawDays === "number") {
        setDefaultDueDays(rawDays);
      }
    }
  }, [isAuthenticated, activeGym, tenant]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadSettings();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadSettings]);

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setErrorMsg(null);
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setErrorMsg("Only PNG, JPEG, or WEBP images are allowed.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg("Logo must be 2 MB or smaller.");
      return;
    }
    const validMagic = await isValidImageMagicBytes(file);
    if (!validMagic) {
      setErrorMsg("File content is not a valid image.");
      return;
    }

    if (!isAuthenticated) {
      setLogoUrl(URL.createObjectURL(file));
      setStatusMsg("Logo preview updated (Demo Mode).");
      return;
    }

    if (!supabase || !activeGym) return;
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${activeGym.id}/logo.${ext}`;
    const { error: upErr } = await supabase.storage
      .from("gym-logos")
      .upload(path, file, { upsert: true, contentType: file.type });

    if (upErr) {
      setErrorMsg(upErr.message);
      return;
    }
    const { data: pub } = supabase.storage.from("gym-logos").getPublicUrl(path);
    setLogoUrl(pub.publicUrl);
    await supabase
      .from("gyms")
      .update({ logo_url: pub.publicUrl })
      .eq("id", activeGym.id);
    setStatusMsg("Gym logo uploaded.");
    void refreshGyms();
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!isAuthenticated) {
      setStatusMsg("Settings saved locally (Demo Mode).");
      return;
    }
    if (!supabase || !activeGym) return;

    setSaving(true);
    const [gRes, sRes] = await Promise.all([
      supabase
        .from("gyms")
        .update({
          name: gymName.trim(),
          contact_phone: contactPhone.trim() || null,
          address: address.trim() || null,
          business_info: businessInfo.trim() || null,
          upi_vpa: upiVpa.trim() || null,
          brand_accent_hex: accentHex,
          timezone,
        })
        .eq("id", activeGym.id),
      supabase
        .from("gym_settings")
        .update({
          activate_on_partial_payment: activatePartial,
          late_renewal_starts_on_confirmation: lateRenewalToday,
          default_due_days_from_start: defaultDueDays,
        })
        .eq("gym_id", activeGym.id),
    ]);
    setSaving(false);

    if (gRes.error || sRes.error) {
      setErrorMsg(gRes.error?.message ?? sRes.error?.message ?? "Save failed");
      return;
    }

    setStatusMsg("Gym settings saved.");
    void refreshGyms();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
          Settings
        </h1>
        <p className="text-xs text-ink-muted">
          Gym branding, membership rules, and integration status
        </p>
      </div>

      {statusMsg && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl bg-status-success/12 px-4 py-3 text-xs text-status-success"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-status-error/12 px-4 py-3 text-xs text-status-error"
        >
          {errorMsg}
        </div>
      )}

      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          {/* Branding & Profile */}
          <div className="rounded-xl bg-surface p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-ink">
              Gym branding &amp; profile
            </h2>

            <div className="flex items-center gap-4">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt="Gym logo"
                  className="h-12 w-12 rounded-lg object-cover border border-hairline"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-accent font-display text-sm font-bold text-accent-ink">
                  {gymName.slice(0, 2).toUpperCase() || "G"}
                </div>
              )}
              <label className="inline-flex items-center gap-2 rounded-lg bg-surface-elevated px-3 py-2 text-xs font-medium text-ink cursor-pointer hover:bg-surface-muted">
                <Upload className="h-3.5 w-3.5" />
                <span>Upload logo (PNG/JPG/WEBP, max 2MB)</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  Gym name
                </label>
                <input
                  type="text"
                  required
                  value={gymName}
                  onChange={(e) => setGymName(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  Contact number
                </label>
                <input
                  type="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  Static UPI ID (VPA)
                </label>
                <input
                  type="text"
                  value={upiVpa}
                  onChange={(e) => setUpiVpa(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  Timezone
                </label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                Address
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                Business information (shown on receipts)
              </label>
              <textarea
                rows={2}
                value={businessInfo}
                onChange={(e) => setBusinessInfo(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
              />
            </div>
          </div>

          {/* Membership & Activation Preferences */}
          <div className="rounded-xl bg-surface p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-ink">
              Membership rules
            </h2>
            <label className="flex items-center gap-2.5 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={activatePartial}
                onChange={(e) => setActivatePartial(e.target.checked)}
              />
              <span>Activate membership immediately on partial payment</span>
            </label>
            <label className="flex items-center gap-2.5 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={lateRenewalToday}
                onChange={(e) => setLateRenewalToday(e.target.checked)}
              />
              <span>Late renewals start on confirmed renewal date</span>
            </label>
          </div>

          {(!isAuthenticated || activeGym?.role === "owner") && (
            <div className="rounded-xl bg-surface p-5 space-y-3">
              <h2 className="font-display text-base font-semibold text-ink">
                Payment Settings
              </h2>
              <p className="text-xs text-ink-muted">
                Default payment due period is calculated from the membership start date (0–365 days). Changing this does not modify existing obligations.
              </p>
              <div className="max-w-xs">
                <label className="block text-xs font-medium text-ink-muted mb-1">
                  Default Payment Due Period (days)
                </label>
                <input
                  type="number"
                  min={0}
                  max={365}
                  step={1}
                  value={defaultDueDays}
                  onChange={(e) =>
                    setDefaultDueDays(
                      Math.max(0, Math.min(365, Math.floor(Number(e.target.value) || 0)))
                    )
                  }
                  className="w-full rounded-lg border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>
            </div>
          )}

          <Button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Save settings"}
          </Button>
        </form>
      )}

      {/* Integration Status */}
      <div className="rounded-xl bg-surface p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-accent-text" />
          <h2 className="font-display text-base font-semibold text-ink">
            Integrations
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
          <div className="flex items-center justify-between rounded-lg bg-surface-elevated p-3">
            <span className="font-medium text-ink">WhatsApp Cloud API</span>
            <Badge variant="neutral">
              {isAuthenticated ? "Not connected" : "Demo simulation"}
            </Badge>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-surface-elevated p-3">
            <span className="font-medium text-ink">Razorpay Payment Links</span>
            <Badge variant="neutral">
              {isAuthenticated ? "Test keys pending" : "Demo simulation"}
            </Badge>
          </div>
        </div>
      </div>
    </div>
  );
}
