import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-px text-2xs font-medium leading-5 [&_svg]:size-3 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        neutral: "bg-secondary text-muted-fg",
        outline: "border border-border-2 text-muted-fg",
        primary: "bg-primary-soft text-primary-ink",
        success: "bg-success-soft text-success",
        warning: "bg-warning-subtle text-warning-fg",
        attention: "bg-attention-soft text-attention",
        destructive: "bg-destructive-soft text-destructive",
        purple: "bg-purple-soft text-purple",
        info: "bg-info-soft text-info",
      },
    },
    defaultVariants: { variant: "neutral" },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { badgeVariants };
