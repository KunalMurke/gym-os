import { useState } from "react";
import { MessageSquare, Send, X } from "lucide-react";
import { useActiveRole } from "@/app/useActiveRole";

export interface WhatsAppTemplateOption {
  id: string;
  label: string;
  isFinancial: boolean;
  body: string;
}

const DEFAULT_TEMPLATES: WhatsAppTemplateOption[] = [
  {
    id: "welcome",
    label: "Welcome & Onboarding",
    isFinancial: false,
    body: "Hi {{member_name}}, welcome to {{gym_name}}! Let us know if you need help with your workout schedule.",
  },
  {
    id: "check_in",
    label: "Workout Check-In",
    isFinancial: false,
    body: "Hi {{member_name}}, checking in from {{gym_name}}! See you at your next session.",
  },
  {
    id: "renewal_reminder",
    label: "Membership Renewal Reminder",
    isFinancial: true,
    body: "Hi {{member_name}}, your membership at {{gym_name}} is due for renewal soon. Reply to renew.",
  },
  {
    id: "payment_due",
    label: "Payment Due Reminder",
    isFinancial: true,
    body: "Hi {{member_name}}, this is a gentle reminder from {{gym_name}} regarding your pending membership balance.",
  },
];

interface WhatsAppTemplateModalProps {
  memberName: string;
  phoneE164: string | null;
  onClose: () => void;
}

export function WhatsAppTemplateModal({
  memberName,
  phoneE164,
  onClose,
}: WhatsAppTemplateModalProps) {
  const { role, activeGymName } = useActiveRole();

  const availableTemplates = DEFAULT_TEMPLATES.filter((t) =>
    role === "trainer" ? !t.isFinancial : true
  );

  const [selectedId, setSelectedId] = useState(availableTemplates[0]?.id ?? "welcome");
  const selected =
    availableTemplates.find((t) => t.id === selectedId) ?? availableTemplates[0];

  const renderedMessage = (selected?.body ?? "")
    .replaceAll("{{member_name}}", memberName)
    .replaceAll("{{gym_name}}", activeGymName);

  const cleanPhone = (phoneE164 ?? "").replace(/[^0-9]/g, "");
  const waHref = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(renderedMessage)}`
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121613] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#C6FF38]" />
            <h3 className="text-sm font-semibold text-[#F4F6F1]">
              Send WhatsApp to {memberName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#8C968D] hover:text-[#F4F6F1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-[#8C968D]">
            Select Template {role === "trainer" ? "(Non-financial only)" : ""}
          </label>
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-[#090B0A] px-3 py-2 text-sm text-[#F4F6F1]"
          >
            {availableTemplates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#090B0A] p-3 text-sm text-[#F4F6F1]">
          {renderedMessage}
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-[#8C968D]"
          >
            Cancel
          </button>
          {waHref ? (
            <a
              href={waHref}
              target="_blank"
              rel="noreferrer"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#C6FF38] px-4 py-2 text-xs font-semibold text-[#090B0A]"
            >
              <Send className="h-3.5 w-3.5" />
              Open WhatsApp
            </a>
          ) : (
            <span className="rounded-xl border border-amber-500/30 px-3 py-2 text-xs text-amber-400">
              No phone number on file
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
