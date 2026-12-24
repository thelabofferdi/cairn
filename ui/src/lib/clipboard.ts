import { toast } from "sonner";

export async function copyText(text: string, label: string, errorLabel: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(label);
  } catch {
    toast.error(errorLabel);
  }
}
