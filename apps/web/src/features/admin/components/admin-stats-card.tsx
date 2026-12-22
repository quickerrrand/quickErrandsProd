import React from "react";
import { type LucideIcon, TrendingUp, TrendingDown } from "lucide-react";

interface AdminStatsCardProps {
  label: string;
  value: string | number;
  change?: string;
  trend?: "up" | "down" | "neutral";
  subtitle?: string;
  icon?: LucideIcon;
  badge?: string;
  onClick?: () => void;
}

export function AdminStatsCard({
  label,
  value,
  change,
  trend,
  subtitle,
  icon: Icon,
  badge,
  onClick,
}: AdminStatsCardProps) {
  return (
    <div
      onClick={onClick}
      className={`rounded-card border border-border bg-surface p-5 shadow-card transition-all ${
        onClick ? "cursor-pointer hover:border-action/40 hover:shadow-md" : ""
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium tracking-wide text-text-muted uppercase">
          {label}
        </span>
        {Icon && (
          <div className="flex size-8 items-center justify-center rounded-lg bg-surface-subtle text-action">
            <Icon className="size-4" />
          </div>
        )}
      </div>

      <div className="mt-2 flex items-baseline gap-2">
        <span className="text-2xl font-semibold tracking-tight text-text">
          {value}
        </span>
        {badge && (
          <span className="rounded-md bg-surface-subtle px-1.5 py-0.5 text-xs font-medium text-text-muted">
            {badge}
          </span>
        )}
      </div>

      {(change || subtitle) && (
        <div className="mt-2.5 flex items-center gap-1.5 text-xs text-text-muted">
          {trend === "up" && (
            <span className="flex items-center font-medium text-success">
              <TrendingUp className="mr-0.5 size-3" />
              {change}
            </span>
          )}
          {trend === "down" && (
            <span className="flex items-center font-medium text-danger">
              <TrendingDown className="mr-0.5 size-3" />
              {change}
            </span>
          )}
          {trend === "neutral" && change && (
            <span className="font-medium text-text-muted">{change}</span>
          )}
          {subtitle && <span>{subtitle}</span>}
        </div>
      )}
    </div>
  );
}
