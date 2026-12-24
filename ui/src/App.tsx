import * as React from "react";
import { ArrowLeft, ArrowRight, Cable, Check, Copy, Database, FilePlus2, FolderGit2, FolderOpen, GitBranch, Loader2, Moon, ShieldCheck, Sun, Terminal, Zap } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { CommandPalette } from "@/components/command-palette";
import { LogoMark, Wordmark } from "@/components/logo";
import { NewProjectDialog } from "@/components/new-project-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useApp } from "@/store";
import { api, type ProjectSummary } from "@/lib/bridge";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/utils";
import { DocumentsPage } from "@/pages/documents";
import { HarnessesPage } from "@/pages/harnesses";
import { JournalPage } from "@/pages/journal";
import { KanbanPage } from "@/pages/kanban";
import { OverviewPage } from "@/pages/overview";
import { TasksPage } from "@/pages/tasks";
import { TracePage } from "@/pages/trace";

function Onboarding() {
  const { setPage, appInfo, t, lang, toggleLang, theme, toggleTheme, selectProject, refresh, refreshAppInfo, installHarness } = useApp();
  const [step, setStep] = React.useState(0);
  const [path, setPath] = React.useState("");
  const [name, setName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [installing, setInstalling] = React.useState(false);
  const [created, setCreated] = React.useState<ProjectSummary | null>(null);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!path && appInfo?.cwd) setPath(appInfo.cwd);
  }, [appInfo?.cwd, path]);

  const steps = [t("onboarding.stepWelcome"), t("onboarding.stepRepo"), t("onboarding.stepHarness")];
  const harnesses = appInfo?.harnesses ?? [];
  const detected = harnesses.filter((harness) => harness.installed).length;
  const installCommand = "cairn install --harness all";

  const create = async () => {
    if (!path.trim() || busy) return;
    setBusy(true);
    try {
      const summary = await api.startProject(path.trim(), name.trim() || undefined);
      setCreated(summary);
      toast.success(t("onboarding.created"), { description: t("onboarding.createdDesc", { name: summary.project.name }) });
      setStep(2);
    } catch (error) {
      toast.error(t("common.createFailed"), { description: String(error) });
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    if (created) {
      selectProject(created.project.id);
      await refresh();
      await refreshAppInfo(created.project.id);
    }
    setPage("overview");
  };

  const browse = async () => {
    const picked = await api.pickFolder(path);
    if (picked) setPath(picked);
  };

  const connect = async () => {
    if (installing || !created) return;
    setInstalling(true);
    try {
      await installHarness("all", created.project.id);
      toast.success(t("onboarding.connected"), { description: t("onboarding.connectedDesc") });
    } catch (error) {
      toast.error(t("onboarding.connectFailed"), { description: String(error) });
    } finally {
      setInstalling(false);
    }
  };

  const features = [
    { icon: Database, title: t("onboarding.featureLocal"), text: t("onboarding.featureLocalText") },
    { icon: GitBranch, title: t("onboarding.featureVersioned"), text: t("onboarding.featureVersionedText") },
    { icon: ShieldCheck, title: t("onboarding.featureNoAccount"), text: t("onboarding.featureNoAccountText") },
    { icon: Zap, title: t("onboarding.featureAccountable"), text: t("onboarding.featureAccountableText") },
  ];

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-bg">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.55]"
        style={{
          backgroundImage: "radial-gradient(circle at 1px 1px, color-mix(in oklch, var(--fg) 9%, transparent) 1px, transparent 0)",
          backgroundSize: "22px 22px",
          maskImage: "radial-gradient(ellipse 62% 58% at 50% 42%, black 28%, transparent 100%)",
        }}
      />
      <div
        className="pointer-events-none absolute left-1/2 top-[-180px] h-[420px] w-[760px] -translate-x-1/2 opacity-70"
        style={{ background: "radial-gradient(ellipse at center, color-mix(in oklch, var(--primary) 18%, transparent), transparent 68%)", filter: "blur(12px)" }}
      />

      <header className="relative z-10 flex h-14 shrink-0 items-center justify-between px-5">
        <Wordmark />
        <div className="flex items-center gap-1.5">
          <button
            onClick={toggleLang}
            aria-label={t("common.languageSwitch")}
            className="inline-flex h-8 items-center justify-center rounded-md border border-border-2 bg-card px-2.5 text-2xs font-semibold uppercase text-muted-fg shadow-plate transition-colors hover:text-fg"
          >
            {lang === "fr" ? "EN" : "FR"}
          </button>
          <button
            onClick={toggleTheme}
            aria-label={t("common.themeSwitch")}
            className="inline-flex size-8 items-center justify-center rounded-md border border-border-2 bg-card text-muted-fg shadow-plate transition-colors hover:text-fg"
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
        </div>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-6 py-6">
        <div className="w-full max-w-2xl animate-in-fast">
          <div className="mb-5 flex items-center justify-center gap-1.5">
            {steps.map((label, index) => (
              <React.Fragment key={label}>
                {index > 0 && <span className={cn("h-px w-6 sm:w-10", index <= step ? "bg-primary/50" : "bg-border-2")} />}
                <button
                  onClick={() => index < step && setStep(index)}
                  disabled={index > step}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs transition-colors sm:px-3",
                    index === step
                      ? "border-primary/40 bg-primary-soft font-medium text-primary-ink"
                      : index < step
                        ? "border-border-2 bg-card text-fg"
                        : "border-border-1 bg-card/60 text-muted-fg-3",
                  )}
                >
                  <span
                    className={cn(
                      "inline-flex size-4 items-center justify-center rounded-full text-[10px] font-semibold",
                      index === step ? "bg-primary text-white" : index < step ? "bg-success text-white" : "bg-secondary text-muted-fg-3",
                    )}
                  >
                    {index < step ? <Check className="size-2.5" /> : index + 1}
                  </span>
                  <span className="hidden sm:inline">{label}</span>
                </button>
              </React.Fragment>
            ))}
          </div>

          <Card className="overflow-hidden shadow-sheet">
            {step === 0 && (
              <div className="flex flex-col items-center px-6 py-9 text-center sm:px-10 sm:py-10">
                <LogoMark className="size-14 rounded-2xl shadow-overlay" />
                <h1 className="mt-5 text-balance text-3xl font-semibold tracking-[-0.03em] text-fg">{t("onboarding.welcomeTitle")}</h1>
                <p className="mt-3 max-w-lg text-balance text-sm leading-relaxed text-muted-fg">{t("onboarding.welcomeText")}</p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                  <Button size="lg" onClick={() => setStep(1)}>
                    {t("onboarding.start")}
                    <ArrowRight />
                  </Button>
                  <Button size="lg" variant="outline" onClick={() => setPage("harnesses")}>
                    <Cable />
                    {t("onboarding.connectHarness")}
                  </Button>
                </div>
                <div className="mt-8 grid w-full grid-cols-2 gap-2 text-left sm:grid-cols-4">
                  {features.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.title} className="rounded-lg border border-border-1 bg-panel p-3 shadow-plate">
                        <Icon className="size-4 text-muted-fg-2" />
                        <p className="mt-2 text-xs font-medium text-fg">{item.title}</p>
                        <p className="mt-0.5 text-2xs leading-relaxed text-muted-fg-3">{item.text}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="px-6 py-7 sm:px-8 sm:py-8">
                <div className="flex items-start gap-3">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-ink">
                    <FolderGit2 className="size-5" />
                  </span>
                  <div>
                    <h2 className="text-xl font-semibold tracking-[-0.025em] text-fg">{t("onboarding.repoTitle")}</h2>
                    <p className="mt-1 text-sm leading-relaxed text-muted-fg">{t("onboarding.repoText")}</p>
                  </div>
                </div>
                <div className="mt-6 flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="onboarding-path">{t("onboarding.pathLabel")}</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="onboarding-path"
                        autoFocus
                        value={path}
                        onChange={(event) => setPath(event.target.value)}
                        onKeyDown={(event) => event.key === "Enter" && void create()}
                        placeholder={t("onboarding.pathPlaceholder")}
                        className="font-mono text-xs"
                      />
                      <Button type="button" variant="outline" onClick={() => void browse()} disabled={busy} className="shrink-0">
                        <FolderOpen />
                        {t("common.browse")}
                      </Button>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="onboarding-name">{t("onboarding.nameLabel")}</Label>
                    <Input
                      id="onboarding-name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      onKeyDown={(event) => event.key === "Enter" && void create()}
                      placeholder={t("onboarding.namePlaceholder")}
                    />
                  </div>
                  <p className="rounded-md border border-border-1 bg-panel px-3 py-2 text-xs leading-relaxed text-muted-fg">{t("newProject.hint")}</p>
                </div>
                <div className="mt-6 flex items-center justify-between gap-2">
                  <Button variant="ghost" onClick={() => setStep(0)}>
                    <ArrowLeft />
                    {t("onboarding.back")}
                  </Button>
                  <Button onClick={() => void create()} disabled={!path.trim() || busy}>
                    {busy ? <Loader2 className="animate-spin" /> : <FilePlus2 />}
                    {busy ? t("onboarding.creating") : t("onboarding.create")}
                  </Button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="px-6 py-7 sm:px-8 sm:py-8">
                <div className="flex items-start gap-3">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-ink">
                    <Cable className="size-5" />
                  </span>
                  <div>
                    <h2 className="text-xl font-semibold tracking-[-0.025em] text-fg">{t("onboarding.harnessTitle")}</h2>
                    <p className="mt-1 text-sm leading-relaxed text-muted-fg">{t("onboarding.harnessText")}</p>
                  </div>
                </div>

                {created && (
                  <div className="mt-5 flex items-center gap-2 rounded-lg border border-success/30 bg-success-soft px-3 py-2 text-xs text-success">
                    <Check className="size-3.5 shrink-0" />
                    <span className="min-w-0 truncate">
                      {created.project.name} · {t("overview.gsWorkspaceHint")}
                    </span>
                  </div>
                )}

                <div className="mt-5 flex flex-wrap gap-1.5">
                  {harnesses.map((harness) => (
                    <span
                      key={harness.id}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-2xs",
                        harness.installed ? "border-border-2 bg-card text-fg" : "border-border-1 bg-panel text-muted-fg-3",
                      )}
                    >
                      <span className={cn("size-1.5 rounded-full", harness.installed ? "bg-success" : "bg-muted-fg-3")} />
                      {harness.name}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-2xs text-muted-fg-3">{detected > 0 ? t("onboarding.harnessDetected", { count: detected }) : t("onboarding.harnessNone")}</p>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Button onClick={() => void connect()} disabled={installing || !created}>
                    {installing ? <Loader2 className="animate-spin" /> : <Cable />}
                    {installing ? t("onboarding.connecting") : t("onboarding.connect")}
                  </Button>
                  <span className="text-2xs text-muted-fg-3">{t("harnesses.connectHint")}</span>
                </div>

                <div className="mt-4">
                  <p className="mb-2 text-xs font-medium text-muted-fg-2">{t("onboarding.installTitle")}</p>
                  <div className="flex items-center gap-2 rounded-lg border border-border-1 bg-panel px-3 py-2.5">
                    <Terminal className="size-4 shrink-0 text-muted-fg-2" />
                    <code className="min-w-0 flex-1 truncate font-mono text-xs text-fg">{installCommand}</code>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={async () => {
                        await copyText(installCommand, t("common.copied"), t("common.copyFailed"));
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1600);
                      }}
                      aria-label={t("onboarding.copyCommand")}
                    >
                      {copied ? <Check className="text-success" /> : <Copy />}
                    </Button>
                  </div>
                  <p className="mt-2 text-2xs text-muted-fg-3">{t("onboarding.installHint")}</p>
                </div>

                <div className="mt-6 flex items-center justify-between gap-2">
                  <Button variant="ghost" onClick={() => setStep(1)}>
                    <ArrowLeft />
                    {t("onboarding.back")}
                  </Button>
                  <Button onClick={() => void finish()}>
                    <ArrowRight />
                    {t("onboarding.openWorkspace")}
                  </Button>
                </div>
              </div>
            )}
          </Card>

          <p className="mt-4 text-center text-2xs text-muted-fg-3">{t("onboarding.stepOf", { current: step + 1, total: 3 })}</p>
        </div>
      </div>
    </div>
  );
}

function Splash() {
  return (
    <div className="flex h-full items-center justify-center bg-bg">
      <LogoMark className="size-10 animate-pulse" />
    </div>
  );
}

export default function App() {
  const { loading, workspace, page } = useApp();
  return (
    <TooltipProvider delayDuration={350}>
      {loading ? (
        <Splash />
      ) : !workspace && page !== "harnesses" ? (
        <Onboarding />
      ) : (
        <AppShell>
          {page === "overview" && <OverviewPage />}
          {page === "documents" && <DocumentsPage />}
          {page === "tasks" && <TasksPage />}
          {page === "kanban" && <KanbanPage />}
          {page === "trace" && <TracePage />}
          {page === "journal" && <JournalPage />}
          {page === "harnesses" && <HarnessesPage />}
        </AppShell>
      )}
      <CommandPalette />
      <NewProjectDialog />
      <Toaster />
    </TooltipProvider>
  );
}
