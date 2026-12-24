import { Toaster as Sonner, type ToasterProps } from "sonner";

export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="bottom-right"
      gap={8}
      toastOptions={{
        unstyled: false,
        classNames: {
          toast:
            "group flex items-center gap-2.5 rounded-lg border border-border-1 bg-popover px-3.5 py-3 text-sm text-fg shadow-overlay !font-sans",
          title: "text-sm font-medium text-fg",
          description: "text-xs text-muted-fg",
          actionButton: "rounded-md bg-primary px-2 py-1 text-xs font-medium text-primary-text",
          cancelButton: "rounded-md bg-secondary px-2 py-1 text-xs font-medium text-fg",
          success: "[&_[data-icon]]:text-success",
          error: "[&_[data-icon]]:text-destructive",
          warning: "[&_[data-icon]]:text-attention",
          info: "[&_[data-icon]]:text-info",
        },
      }}
      {...props}
    />
  );
}
