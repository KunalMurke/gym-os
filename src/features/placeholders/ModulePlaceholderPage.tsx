import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/state-views";
import { PLACEHOLDER_MODULES } from "./placeholderModules";

export function ModulePlaceholderPage({
  moduleKey,
}: {
  moduleKey: keyof typeof PLACEHOLDER_MODULES;
}) {
  const prefersReducedMotion = useReducedMotion();
  const spec = PLACEHOLDER_MODULES[moduleKey] ?? PLACEHOLDER_MODULES.payments!;

  const motionProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const },
      };

  return (
    <motion.div {...motionProps} className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            {spec.title}
          </h1>
          <p className="text-xs text-ink-muted">{spec.summary}</p>
        </div>

        <Button asChild variant="secondary" size="sm" className="self-start">
          <Link to="/">
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>
        </Button>
      </div>

      <EmptyState
        title={`${spec.title} is not available yet`}
        description="This module is scheduled for an upcoming release. Use Members and Plans & Renewals to manage your gym roster."
      />
    </motion.div>
  );
}
