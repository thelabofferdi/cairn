import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-sm font-medium transition-[background-color,color,box-shadow,transform] duration-150 select-none disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 focus-visible:ring-offset-1 focus-visible:ring-offset-bg [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-text shadow-[inset_0_1px_oklch(100%_0_0/0.14),var(--sh-plate)] hover:bg-[color-mix(in_oklch,var(--primary)_88%,black)] active:translate-y-px",
        outline:
          "border border-border-2 bg-button text-fg shadow-[inset_0_1px_var(--highlight-top),var(--sh-plate)] hover:bg-button-hover active:translate-y-px",
        ghost: "text-fg hover:bg-secondary data-[state=open]:bg-secondary",
        secondary: "bg-secondary text-fg hover:bg-secondary-hover",
        destructive: "bg-destructive text-white shadow-[inset_0_1px_oklch(100%_0_0/0.14),var(--sh-plate)] hover:bg-[color-mix(in_oklch,var(--destructive)_88%,black)]",
        "destructive-soft": "bg-destructive-soft text-destructive hover:bg-destructive-soft-hover",
        link: "text-primary-ink underline-offset-4 hover:underline",
      },
      size: {
        xs: "h-7 px-2 text-xs [&_svg]:size-3.5",
        sm: "h-8 px-2.5 text-xs [&_svg]:size-3.5",
        default: "h-9 px-3 text-sm [&_svg]:size-4",
        lg: "h-10 px-4 text-base [&_svg]:size-4",
        icon: "size-9 [&_svg]:size-4",
        "icon-sm": "size-8 [&_svg]:size-4",
        "icon-xs": "size-7 [&_svg]:size-3.5",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});
Button.displayName = "Button";

export { buttonVariants };
