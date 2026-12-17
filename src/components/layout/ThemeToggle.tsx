import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/app/themeContext";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export function ThemeToggle({ compact = false, className }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <Button
      type="button"
      variant="secondary"
      size={compact ? "icon" : "sm"}
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Switch to light theme" : "Switch to dark theme"}
      className={cn("shrink-0", className)}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-accent-text" />
      ) : (
        <Moon className="h-4 w-4 text-ink" />
      )}
      {!compact && (
        <span className="text-xs font-medium">
          {isDark ? "Light" : "Dark"}
        </span>
      )}
    </Button>
  );
}
