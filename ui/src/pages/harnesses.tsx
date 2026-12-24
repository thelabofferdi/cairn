import * as React from "react";
import { Check, Copy, Database, Globe, Loader2, Plug, ShieldCheck, Sparkles, Terminal, Workflow, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useApp } from "@/store";
import type { HarnessStatus } from "@/lib/bridge";
import { copyText } from "@/lib/clipboard";
import type { MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function CodeBlock({ code, label }: { code: string; label?: string }) {
  const { t } = useApp();
  const [copied, setCopied] = React.useState(false);
  return (
    <div className="relative overflow-hidden rounded-lg border border-border-1 bg-panel">
      {label && <div className="flex items-center justify-between border-b border-border-1 px-3 py-1.5 text-2xs font-medium uppercase tracking-[0.06em] text-muted-fg-3">{label}</div>}
      <pre className="overflow-x-auto px-3.5 py-3 font-mono text-xs leading-relaxed text-fg">
        <code>{code}</code>
      </pre>
      <Button
        variant="ghost"
        size="icon-xs"
        className="absolute right-1.5 top-1.5 text-muted-fg"
        onClick={async () => {
          await copyText(code, t("common.copied"), t("common.copyFailed"));
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        }}
        aria-label={t("common.copy")}
      >
        {copied ? <Check className="text-success" /> : <Copy />}
      </Button>
    </div>
  );
}

interface HarnessMeta {
  id: string;
  name: string;
  taglineKey: MessageKey;
  configLabel: string;
  config: (binary: string) => string;
  enforcement: "hook" | "instructions";
}

const HARNESS_META: HarnessMeta[] = [
  {
    id: "claude",
    name: "Claude Code",
    taglineKey: "harnesses.tagline.claude",
    configLabel: ".mcp.json + .claude/settings.json",
    enforcement: "hook",
    config: (binary) => `{
  "mcpServers": {
    "cairn": { "command": "${binary}", "args": ["mcp"] }
  }
}`,
  },
  {
    id: "opencode",
    name: "OpenCode",
    taglineKey: "harnesses.tagline.opencode",
    configLabel: "opencode.json + .cairn/instructions.md",
    enforcement: "instructions",
    config: (binary) => `{
  "mcp": {
    "servers": {
      "cairn": { "type": "local", "command": ["${binary}", "mcp"] }
    }
  },
  "instructions": ["…/.cairn/instructions.md"]
}`,
  },
  {
    id: "codex",
    name: "Codex CLI",
    taglineKey: "harnesses.tagline.codex",
    configLabel: "~/.codex/config.toml + AGENTS.md",
    enforcement: "instructions",
    config: (binary) => `[mcp_servers.cairn]
command = "${binary}"
args = ["mcp"]`,
  },
  {
    id: "cursor",
    name: "Cursor",
    taglineKey: "harnesses.tagline.cursor",
    configLabel: ".cursor/mcp.json + AGENTS.md",
    enforcement: "instructions",
    config: (binary) => `{
  "mcpServers": {
    "cairn": { "command": "${binary}", "args": ["mcp"] }
  }
}`,
  },
  {
    id: "windsurf",
    name: "Windsurf",
    taglineKey: "harnesses.tagline.windsurf",
    configLabel: "~/.codeium/windsurf/mcp_config.json + .windsurf/rules/cairn.md",
    enforcement: "instructions",
    config: (binary) => `{
  "mcpServers": {
    "cairn": { "command": "${binary}", "args": ["mcp"] }
  }
}`,
  },
  {
    id: "gemini",
    name: "Gemini CLI",
    taglineKey: "harnesses.tagline.gemini",
    configLabel: "~/.gemini/settings.json + GEMINI.md",
    enforcement: "instructions",
    config: (binary) => `{
  "mcpServers": {
    "cairn": { "command": "${binary}", "args": ["mcp"] }
  }
}`,
  },
  {
    id: "capy",
    name: "Capy",
    taglineKey: "harnesses.tagline.capy",
    configLabel: ".cairn/capy-plugin/{plugin.json,mcp.json,hooks.ts} + AGENTS.md",
    enforcement: "hook",
    config: () => `{
  "$schema": "https://agent-plugins.org/schemas/1.1.0/plugin.schema.json",
  "name": "cairn",
  "version": "0.2.0",
  "extensions": {
    "ai.capy": { "displayName": "Cairn", "hooks": "./hooks.ts" }
  }
}`,
  },
];

const ENFORCEMENT_ROWS: { id: string; harness: string; connectionKey: MessageKey; obligationKey: MessageKey; strong: boolean }[] = [
  { id: "claude", harness: "Claude Code", connectionKey: "harnesses.conn.claude", obligationKey: "harnesses.rowClaudeObligation", strong: true },
  { id: "opencode", harness: "OpenCode", connectionKey: "harnesses.conn.opencode", obligationKey: "harnesses.rowOpenCodeObligation", strong: false },
  { id: "codex", harness: "Codex CLI", connectionKey: "harnesses.conn.codex", obligationKey: "harnesses.rowRepoObligation", strong: false },
  { id: "cursor", harness: "Cursor", connectionKey: "harnesses.conn.cursor", obligationKey: "harnesses.rowRepoObligation", strong: false },
  { id: "windsurf", harness: "Windsurf", connectionKey: "harnesses.conn.windsurf", obligationKey: "harnesses.rowWindsurfObligation", strong: false },
  { id: "gemini", harness: "Gemini CLI", connectionKey: "harnesses.conn.gemini", obligationKey: "harnesses.rowRepoObligation", strong: false },
  { id: "capy", harness: "Capy", connectionKey: "harnesses.conn.capy", obligationKey: "harnesses.rowCapyObligation", strong: true },
];

function fallbackHarnesses(): HarnessStatus[] {
  return HARNESS_META.map((meta) => ({
    id: meta.id,
    name: meta.name,
    installed: false,
    binary: null,
    config_path: "",
    config_exists: false,
    enforcement: meta.enforcement,
  }));
}

export function HarnessesPage() {
  const { appInfo, workspace, t, lang, installHarness } = useApp();
  const binary = appInfo?.binary_path ?? "/chemin/absolu/vers/cairn";
  const harnesses = appInfo?.harnesses?.length ? appInfo.harnesses : fallbackHarnesses();
  const detected = harnesses.filter((harness) => harness.installed).length;
  const [installing, setInstalling] = React.useState<string | null>(null);

  const connect = async (harness: string, name: string) => {
    if (installing) return;
    setInstalling(harness);
    try {
      await installHarness(harness);
      toast.success(t("harnesses.connected"), { description: t("harnesses.connectedDesc", { name }) });
    } catch (error) {
      toast.error(t("harnesses.connectFailed"), { description: String(error) });
    } finally {
      setInstalling(null);
    }
  };

  const claudeHooks = `{
  "hooks": {
    "SessionStart": [
      { "hooks": [{ "type": "command", "command": "cairn hook session-start --agent claude" }] }
    ],
    "Stop": [
      { "hooks": [{ "type": "command", "command": "cairn hook stop --agent claude" }] }
    ]
  }
}`;
  const installCommands =
    lang === "fr"
      ? `# Tout installer dans le dépôt courant (MCP + hooks + consignes)
cairn install --harness all

# Ou harnais par harnais
cairn install --harness claude
cairn install --harness opencode
cairn install --harness codex
cairn install --harness capy

# Prévisualiser sans rien écrire
cairn install --harness all --print`
      : `# Install everything in the current repository (MCP + hooks + instructions)
cairn install --harness all

# Or one harness at a time
cairn install --harness claude
cairn install --harness opencode
cairn install --harness codex
cairn install --harness capy

# Preview without writing anything
cairn install --harness all --print`;
  const instruction =
    lang === "fr"
      ? `## Journal Cairn

Au début de chaque tâche de code, appeler \`cairn start --path "$PWD" --agent "<nom-de-l-agent>"\`.
Conserver \`project.id\` et l'utiliser pour ce projet.

Pendant le travail :
- Enregistrer les tâches prévues avec \`cairn task new\`.
- Maintenir PRD, design et architecture avec \`cairn doc\`.
- Documenter les décisions et résultats avec \`cairn log\`.
- Passer les tâches à \`in_progress\` puis \`review\` ou \`done\` selon l'état réellement validé.
- Pour \`blocked\` et \`declined\`, fournir toujours \`--reason\` ; pour \`done\`, fournir \`--evidence "commit, test, fichier"\`.
- Reprendre le contexte avec \`cairn resume --path "$PWD"\`.

Avant de terminer : \`cairn check --path "$PWD" --agent "<nom-de-l-agent>"\` doit répondre ok.`
      : `## Cairn journal

At the start of every coding task, call \`cairn start --path "$PWD" --agent "<agent-name>"\`.
Keep \`project.id\` and use it for this project.

While working:
- Record planned tasks with \`cairn task new\`.
- Keep PRD, design and architecture up to date with \`cairn doc\`.
- Document decisions and results with \`cairn log\`.
- Move tasks to \`in_progress\` then \`review\` or \`done\` according to what is actually validated.
- For \`blocked\` and \`declined\`, always provide \`--reason\`; for \`done\`, provide \`--evidence "commit, test, file"\`.
- Reload context with \`cairn resume --path "$PWD"\`.

Before finishing: \`cairn check --path "$PWD" --agent "<agent-name>"\` must answer ok.`;
  const cli =
    lang === "fr"
      ? `# Créer ou reprendre l'espace du dépôt courant
cairn start --path "$PWD" --agent opencode

# Consigner une décision
cairn log --project "<UUID>" --kind decision \\
  --summary "Pas de cloud pour les données" --agent opencode

# Ajouter une tâche et la clôturer avec sa preuve
cairn task new --project "<UUID>" --title "Tester le journal" --agent opencode
cairn task verify "<UUID-TÂCHE>" --evidence "cargo test : 12 verts" --agent opencode

# Reprendre le contexte du projet en Markdown
cairn resume --path "$PWD"

# Vérifier qu'une trace avec preuve existe depuis le début de la session
cairn check --path "$PWD" --agent opencode`
      : `# Create or resume the workspace for the current repository
cairn start --path "$PWD" --agent opencode

# Record a decision
cairn log --project "<UUID>" --kind decision \\
  --summary "No cloud for the data" --agent opencode

# Add a task and close it with its evidence
cairn task new --project "<UUID>" --title "Test the journal" --agent opencode
cairn task verify "<TASK-UUID>" --evidence "cargo test: 12 passed" --agent opencode

# Reload the project context as Markdown
cairn resume --path "$PWD"

# Check that a trace with evidence exists since the session started
cairn check --path "$PWD" --agent opencode`;

  const agents = workspace?.summary.agents ?? [];

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[1080px] px-6 py-6 lg:px-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-fg">{t("common.harnesses")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-fg">{t("harnesses.subtitle")}</p>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Card className="p-4">
            <div className="flex items-center gap-2 text-sm text-muted-fg">
              <Globe className="size-3.5" />
              {t("harnesses.apiLocal")}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className={cn("size-2 rounded-full", appInfo?.api_connected ? "bg-success" : "bg-muted-fg-3")} />
              <span className="text-sm font-medium text-fg">{appInfo?.api_connected ? t("harnesses.online") : t("sidebar.sqliteOnly")}</span>
            </div>
            <p className="mt-1 truncate font-mono text-2xs text-muted-fg-3">{appInfo?.api_url ?? "agent.json"}</p>
          </Card>
          <Card className="p-4">
            <div className="flex items-center gap-2 text-sm text-muted-fg">
              <Database className="size-3.5" />
              {t("harnesses.dataDir")}
            </div>
            <p className="mt-2 truncate font-mono text-xs text-fg" title={appInfo?.data_dir}>
              {appInfo?.data_dir ?? "—"}
            </p>
            <p className="mt-1 text-2xs text-muted-fg-3">{t("harnesses.dataDirHint")}</p>
          </Card>
          <Card className="p-4">
            <div className="flex items-center gap-2 text-sm text-muted-fg">
              <ShieldCheck className="size-3.5" />
              {t("harnesses.privacy")}
            </div>
            <p className="mt-2 text-sm font-medium text-fg">{t("harnesses.localVersion", { version: appInfo?.version ?? "0.2.0" })}</p>
            <p className="mt-1 text-2xs text-muted-fg-3">{t("harnesses.detected", { detected, total: harnesses.length })}</p>
          </Card>
        </div>

        <Card className="mt-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="size-4 text-primary-ink" />
              {t("harnesses.accountability")}
            </CardTitle>
            <CardDescription>{t("harnesses.accountabilityDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            {[
              {
                step: "1",
                title: t("harnesses.step1Title"),
                code: "cairn hook session-start",
                text: t("harnesses.step1Text"),
              },
              {
                step: "2",
                title: t("harnesses.step2Title"),
                code: "cairn hook stop",
                text: t("harnesses.step2Text"),
              },
              {
                step: "3",
                title: t("harnesses.step3Title"),
                code: "cairn check",
                text: t("harnesses.step3Text"),
              },
            ].map((item) => (
              <div key={item.step} className="flex flex-col rounded-lg border border-border-1 bg-panel p-3.5">
                <span className="inline-flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-ink">{item.step}</span>
                <p className="mt-2 text-sm font-medium text-fg">{item.title}</p>
                <code className="mt-1 block truncate font-mono text-2xs text-muted-fg-2">{item.code}</code>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-fg">{item.text}</p>
              </div>
            ))}
          </CardContent>
          <CardContent className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <p className="mb-2 text-xs font-medium text-muted-fg-2">{t("harnesses.hooksWritten")}</p>
              <CodeBlock code={claudeHooks} label=".claude/settings.json" />
            </div>
            <div className="overflow-hidden rounded-lg border border-border-1">
              <table className="w-full text-left text-xs">
                <thead className="bg-panel text-2xs uppercase tracking-[0.06em] text-muted-fg-3">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t("harnesses.tableHarness")}</th>
                    <th className="px-3 py-2 font-medium">{t("harnesses.tableConnection")}</th>
                    <th className="px-3 py-2 font-medium">{t("harnesses.tableObligation")}</th>
                  </tr>
                </thead>
                <tbody>
                  {ENFORCEMENT_ROWS.map((row) => (
                    <tr key={row.harness} className="border-t border-border-1">
                      <td className="px-3 py-2 font-medium text-fg">{row.harness}</td>
                      <td className="px-3 py-2 text-muted-fg">{t(row.connectionKey)}</td>
                      <td className="px-3 py-2">
                        <span className={cn("inline-flex items-center gap-1.5", row.strong ? "text-primary-ink" : "text-muted-fg-2")}>
                          <span className={cn("size-1.5 rounded-full", row.strong ? "bg-primary" : "bg-muted-fg-3")} />
                          {t(row.obligationKey)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card className="mt-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Terminal className="size-4 text-muted-fg-2" />
              {t("harnesses.installTitle")}
            </CardTitle>
            <CardDescription>{t("harnesses.installDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={() => void connect("all", "Cairn")} disabled={installing !== null}>
                {installing === "all" ? <Loader2 className="animate-spin" /> : <Plug />}
                {installing === "all" ? t("harnesses.connecting") : t("harnesses.connectAll")}
              </Button>
              <span className="text-2xs text-muted-fg-3">{t("harnesses.connectHint")}</span>
            </div>
            <CodeBlock code={installCommands} label="bash" />
          </CardContent>
        </Card>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {HARNESS_META.map((meta) => {
            const status = harnesses.find((harness) => harness.id === meta.id);
            const installed = status?.installed ?? false;
            return (
              <Card key={meta.id} className="flex flex-col">
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>{meta.name}</CardTitle>
                    <Badge variant={installed ? "success" : "neutral"}>
                      <span className={cn("size-1.5 rounded-full", installed ? "bg-success" : "bg-muted-fg-3")} />
                      {installed ? t("harnesses.installed") : t("harnesses.notDetected")}
                    </Badge>
                    <Badge variant={meta.enforcement === "hook" ? "primary" : "outline"}>{meta.enforcement === "hook" ? t("harnesses.hookBlocking") : t("harnesses.mcpInstructions")}</Badge>
                    <Badge variant={status?.config_exists ? "success" : "outline"}>{status?.config_exists ? t("harnesses.configured") : t("harnesses.notConfigured")}</Badge>
                  </div>
                  <CardDescription>{t(meta.taglineKey)}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-3">
                  <div className="flex items-center gap-2 rounded-md border border-border-1 bg-panel px-2.5 py-2">
                    <Terminal className="size-3.5 shrink-0 text-muted-fg-2" />
                    <code className="min-w-0 flex-1 truncate font-mono text-xs text-fg">cairn install --harness {meta.id}</code>
                    <Button variant="ghost" size="icon-xs" onClick={() => copyText(`cairn install --harness ${meta.id}`, t("common.copied"), t("common.copyFailed"))} aria-label={t("harnesses.copyCommand", { name: meta.name })}>
                      <Copy />
                    </Button>
                  </div>
                  <dl className="flex flex-col gap-1.5 text-2xs">
                    {installed && status?.binary && (
                      <div className="flex items-baseline justify-between gap-3">
                        <dt className="shrink-0 text-muted-fg-3">{t("harnesses.binary")}</dt>
                        <dd className="min-w-0 truncate font-mono text-muted-fg-2" title={status.binary}>
                          {status.binary}
                        </dd>
                      </div>
                    )}
                    {status?.config_path && (
                      <div className="flex items-baseline justify-between gap-3">
                        <dt className="shrink-0 text-muted-fg-3">{t("harnesses.config")}</dt>
                        <dd className="min-w-0 truncate font-mono text-muted-fg-2" title={status.config_path}>
                          {status.config_path}
                        </dd>
                      </div>
                    )}
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="shrink-0 text-muted-fg-3">{t("harnesses.files")}</dt>
                      <dd className="min-w-0 truncate text-muted-fg-2">{meta.configLabel}</dd>
                    </div>
                  </dl>
                  {meta.id === "capy" && <p className="rounded-md border border-border-1 bg-panel px-2.5 py-2 text-2xs leading-relaxed text-muted-fg-2">{t("harnesses.capyHint")}</p>}
                  <div className="mt-auto flex flex-col gap-2">
                    <Button size="sm" variant={status?.config_exists ? "outline" : "default"} className="w-full" onClick={() => void connect(meta.id, meta.name)} disabled={installing !== null}>
                      {installing === meta.id ? <Loader2 className="animate-spin" /> : <Plug />}
                      {installing === meta.id ? t("harnesses.connecting") : status?.config_exists ? t("harnesses.reconnect") : t("harnesses.connect")}
                    </Button>
                    <details className="group">
                      <summary className="cursor-pointer select-none text-xs font-medium text-muted-fg-2 transition-colors hover:text-fg">{t("harnesses.viewConfig")}</summary>
                      <div className="mt-2">
                        <CodeBlock code={meta.config(binary)} label={meta.configLabel} />
                      </div>
                    </details>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Card className="mt-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Workflow className="size-4 text-muted-fg-2" />
              {t("harnesses.howItWorks")}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { step: "1", title: t("harnesses.how1Title"), text: t("harnesses.how1Text") },
              { step: "2", title: t("harnesses.how2Title"), text: t("harnesses.how2Text") },
              { step: "3", title: t("harnesses.how3Title"), text: t("harnesses.how3Text") },
            ].map((item) => (
              <div key={item.step} className="rounded-lg border border-border-1 bg-panel p-3.5">
                <span className="inline-flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-ink">{item.step}</span>
                <p className="mt-2 text-sm font-medium text-fg">{item.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-fg">{item.text}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Terminal className="size-4 text-muted-fg-2" />
                CLI
              </CardTitle>
              <CardDescription>{t("harnesses.cliDesc")}</CardDescription>
            </CardHeader>
            <CardContent>
              <CodeBlock code={cli} label="bash" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="size-4 text-muted-fg-2" />
                {t("harnesses.instructionTitle")}
              </CardTitle>
              <CardDescription>{t("harnesses.instructionDesc")}</CardDescription>
            </CardHeader>
            <CardContent>
              <CodeBlock code={instruction} label="AGENTS.md" />
            </CardContent>
          </Card>
        </div>

        {agents.length > 0 && (
          <Card className="mt-4">
            <CardHeader>
              <CardTitle>{t("harnesses.connectedAgents")}</CardTitle>
              <CardDescription>{t("harnesses.connectedAgentsDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {agents.map((agent) => (
                <Badge key={agent} variant="neutral" className="h-6 px-2 text-xs">
                  {agent}
                </Badge>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
