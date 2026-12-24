import * as React from "react";
import { FolderGit2, FolderOpen, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useApp } from "@/store";
import { api } from "@/lib/bridge";

export function NewProjectDialog() {
  const { newProjectOpen, setNewProjectOpen, createProject, appInfo, t } = useApp();
  const [path, setPath] = React.useState("");
  const [name, setName] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (newProjectOpen) {
      setPath((current) => current || appInfo?.cwd || "");
      setName("");
    }
  }, [newProjectOpen, appInfo?.cwd]);

  const submit = async () => {
    if (!path.trim() || busy) return;
    setBusy(true);
    try {
      const summary = await createProject(path.trim(), name.trim() || undefined);
      toast.success(t("newProject.ready"), { description: t("newProject.readyDesc", { name: summary.project.name }) });
      setNewProjectOpen(false);
      setPath("");
      setName("");
    } catch (error) {
      toast.error(t("common.createFailed"), { description: String(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={newProjectOpen} onOpenChange={setNewProjectOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="inline-flex size-8 items-center justify-center rounded-md bg-primary-soft text-primary-ink">
              <FolderGit2 className="size-4" />
            </span>
            {t("newProject.title")}
          </DialogTitle>
          <DialogDescription>{t("newProject.desc")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="repo-path">{t("newProject.pathLabel")}</Label>
            <div className="flex items-center gap-2">
              <Input
                id="repo-path"
                autoFocus
                value={path}
                onChange={(event) => setPath(event.target.value)}
                onKeyDown={(event) => event.key === "Enter" && submit()}
                placeholder={t("newProject.pathPlaceholder")}
                className="font-mono text-xs"
              />
              <Button
                type="button"
                variant="outline"
                className="shrink-0"
                disabled={busy}
                onClick={async () => {
                  const picked = await api.pickFolder(path);
                  if (picked) setPath(picked);
                }}
              >
                <FolderOpen />
                {t("common.browse")}
              </Button>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="repo-name">{t("newProject.nameLabel")}</Label>
            <Input id="repo-name" value={name} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => event.key === "Enter" && submit()} placeholder={t("newProject.namePlaceholder")} />
          </div>
          <p className="rounded-md border border-border-1 bg-panel px-3 py-2 text-xs leading-relaxed text-muted-fg">
            {t("newProject.hint")}
          </p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setNewProjectOpen(false)}>
            {t("common.cancel")}
          </Button>
          <Button onClick={submit} disabled={!path.trim() || busy}>
            {busy && <Loader2 className="animate-spin" />}
            {t("newProject.create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
