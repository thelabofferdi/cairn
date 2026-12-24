# Intégration des agents

Cairn fonctionne avec des agents qui peuvent lancer une commande locale ou utiliser MCP. Il ne nécessite pas de données personnelles dans le cloud.

## 1. Préparation

```bash
cargo install --path . --root "$HOME/.local"
export PATH="$HOME/.local/bin:$PATH"
cairn --version
```

L’utilisateur peut vous demander d’installer ailleurs. Dans les exemples ci-dessous, remplacez `/chemin/absolu/vers/cairn` par le chemin du binaire installé. Ne copiez pas de jeton dans un dépôt.

## 2. Installation automatique : `cairn install`

Depuis le dépôt à instrumenter, une commande écrit les configurations MCP, les hooks et les consignes :

```bash
cairn install --harness all            # claude, opencode, codex, cursor, windsurf, gemini, capy
cairn install --harness claude         # un seul harnais
cairn install --harness all --print    # affiche les fichiers sans rien écrire
```

| Harnais | Fichiers écrits ou fusionnés | Obligation |
| --- | --- | --- |
| Claude Code | `.mcp.json`, `.claude/settings.json` (hooks `SessionStart` + `Stop`) | Hook `Stop` bloquant (code 2) |
| OpenCode | `opencode.json` (`mcp.servers.cairn` + `instructions`), `.cairn/instructions.md` | Consignes + `cairn check` |
| Codex CLI | `~/.codex/config.toml` (`[mcp_servers.cairn]`), `AGENTS.md` | Consignes + `cairn check` |
| Cursor | `.cursor/mcp.json`, `AGENTS.md` | Consignes + `cairn check` |
| Windsurf | `~/.codeium/windsurf/mcp_config.json`, `.windsurf/rules/cairn.md` | Consignes + `cairn check` |
| Gemini CLI | `~/.gemini/settings.json`, `GEMINI.md` | Consignes + `cairn check` |
| Capy | `.cairn/capy-plugin/` (`plugin.json`, `mcp.json`, `hooks.ts`), `.cairn/capy-mcp.json`, `AGENTS.md` | Hooks natifs `sessionStart` et `stop` (code 2 sans preuve) |

Les fichiers existants sont fusionnés : les autres serveurs MCP, hooks et instructions sont conservés. Les blocs Cairn dans `AGENTS.md` et `GEMINI.md` sont délimités par `<!-- cairn:start -->` et `<!-- cairn:end -->` et remplacés en place. Relancer `cairn install` est idempotent (`unchanged`).

## 3. MCP

Le serveur utilise `stdio`, accepte le protocole par lignes JSON et les trames `Content-Length`. Les messages sont isolés du texte des journaux ; la sortie des outils est un JSON structuré. Le champ `instructions` de `initialize` rappelle les consignes (démarrer la session, reprendre le contexte avec `context_pack`, tenir les documents, consigner tâches et décisions avec leur preuve, vérifier avec `cairn check`). Les outils exposés sont `project_start`, `project_list`, `project_status`, `context_pack`, `document_write`, `task_create`, `task_update` (statuts `todo`, `in_progress`, `review`, `blocked`, `done`, `declined`, champ `evidence`) et `journal_append` (champ `evidence`).

### Claude Code

Ajoutez ce serveur avec `claude mcp add` ou dans votre configuration `.mcp.json` :

```json
{
  "mcpServers": {
    "cairn": {
      "command": "/chemin/absolu/vers/cairn",
      "args": ["mcp"]
    }
  }
}
```

### OpenCode

OpenCode 2 range les serveurs sous `mcp.servers` (c’est ce qu’écrit `opencode mcp add` et `cairn install`) :

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "cairn": {
        "type": "local",
        "command": ["/chemin/absolu/vers/cairn", "mcp"]
      }
    }
  },
  "instructions": ["/chemin/absolu/vers/.cairn/instructions.md"]
}
```

Les versions antérieures utilisaient `mcp.cairn` directement ; `cairn install` détecte ce format et le met à jour sans le casser.

### Capy

`cairn install --harness capy` écrit un plugin local Agent Plugins 1.1.0 dans `.cairn/capy-plugin/` : `plugin.json` (hooks `./hooks.ts`), `mcp.json` (serveur stdio `cairn mcp`) et `hooks.ts` (`definePlugin` de `@capy/plugin-sdk` : `sessionStart` exécute `cairn hook session-start --agent capy` et renvoie le contexte ; `stop` exécute `cairn hook stop --agent capy` et bloque le tour si le code est 2). `.cairn/capy-mcp.json` fournit le format d’import MCP (`mcpServers`) pour Settings → MCP & plugins → Add → Advanced → Import from Claude Code or Codex. Le plugin local s’ajoute depuis Capy (Settings → MCP & plugins → Add your own → GitHub repository) ou via un thread Capy.

Les outils sont documentés par leurs propres descriptions MCP. Aucune clé API n’est nécessaire. Par défaut, le processus MCP lit et écrit directement la base SQLite du dossier de données : il reste donc opérationnel même si l’interface graphique redémarre ou change de jeton éphémère. Définir explicitement `CAIRN_URL` et `CAIRN_TOKEN` le fait passer par l’API HTTP.

## 4. Obligation de rendre des comptes : hooks et `check`

Claude Code exécute les hooks déclarés dans `.claude/settings.json` (écrits par `cairn install --harness claude`) :

```json
{
  "hooks": {
    "SessionStart": [
      { "hooks": [{ "type": "command", "command": "cairn hook session-start --agent claude" }] }
    ],
    "Stop": [
      { "hooks": [{ "type": "command", "command": "cairn hook stop --agent claude" }] }
    ]
  }
}
```

- `cairn hook session-start` crée ou reprend l’espace du dépôt et imprime les consignes du projet suivies de la reprise de contexte (`cairn resume`) sur stdout ; Claude Code ou Capy les ajoutent au contexte de la session.
- `cairn hook stop` lit le JSON fourni sur stdin (`cwd`, `session_id`, `hook_event_name`), retrouve le projet et vérifie qu’une activité de l’agent existe depuis le dernier événement `session` : entrée de journal non-session, tâche créée ou mise à jour, ou document réellement rédigé (les PRD, design et architecture initiaux en révision 1 ne comptent pas). Il exige aussi qu’au moins une de ces traces porte une preuve vérifiable (`evidence`). Sans activité ou sans preuve, il écrit un message actionnable sur stderr et sort avec le code **2** : Claude Code ou Capy bloque l’arrêt et demande à l’agent de consigner son travail avec sa preuve. Sans session ouverte pour cet agent, il sort avec 0.
- `cairn check --path "$PWD" --agent claude` renvoie le même rapport en JSON et sort avec le code 1 si rien n’est consigné ou si aucune preuve n’est présente. Options : `--since-minutes N` pour analyser une fenêtre fixe.

```json
{
  "ok": true,
  "project": "mon-projet",
  "project_id": "695ecda3-…",
  "agent": "claude",
  "since": "2026-12-24T04:25:26.082Z",
  "events": 1,
  "tasks": 0,
  "documents": 0,
  "evidence": 1,
  "message": "Activité consignée dans Cairn avec preuve."
}
```

Claude Code et Capy disposent de hooks bloquants (Capy via les hooks natifs de son plugin local). Pour les harnais sans hook bloquant (OpenCode, Codex, Cursor, Windsurf, Gemini), l’obligation repose sur les consignes injectées (instructions MCP, `.cairn/instructions.md`, `AGENTS.md`, `GEMINI.md`, règles Windsurf) et sur `cairn check`, que vous pouvez appeler dans un script de fin de tâche ou en CI.

## 5. Consigne à ajouter à votre agent

Pour les agents qui exécutent une CLI plutôt que MCP, vous pouvez ajouter cette consigne dans le fichier d’instructions de votre projet. C’est un texte destiné à l’agent, pas à l’application :

```markdown
## Journal Cairn

Au début de chaque tâche de code, appeler `cairn start --path "$PWD" --agent "<nom-de-l-agent>"`.
Conserver `project.id` et l’utiliser pour ce projet. Ne pas recréer un autre projet pour le même dépôt.

Pendant le travail :
- Enregistrer les tâches prévues avec `cairn task new`.
- Maintenir PRD, design et architecture avec `cairn doc`.
- Documenter les décisions et résultats avec `cairn log`.
- Passer les tâches à `in_progress` puis `review` ou `done` selon l’état réellement validé.
- Pour `blocked` et `declined`, fournir toujours `--reason` ; pour `done`, fournir `--evidence "commit, test, fichier"` (ou utiliser `cairn task verify`).
- Reprendre le contexte avec `cairn resume --path "$PWD"`.
- En cas d’erreur ou de refus, journaliser le motif et la prochaine action.
- En fin de tâche, mettre à jour les documents et consulter `cairn show`.

Ne jamais déclarer une tâche terminée si les tests demandés ne sont pas validés. Utiliser les preuves disponibles.
```

River Pilot peut exécuter les commandes CLI comme toute autre commande de shell ; ces instructions ne créent pas, à elles seules, une nouvelle configuration MCP dans River Pilot.

## 6. Session CLI exemple

```bash
export CAIRN_AGENT=opencode
cairn start --path "$PWD"
# Suppose PROJECT="uuid retourné dans project.id".

cairn doc --project "$PROJECT" --kind architecture \
  --title "Architecture locale" --text "## Choix\nRust, SQLite, MCP." --agent opencode

TASK_JSON=$(cairn task new --project "$PROJECT" --title "Tester le journal" --agent opencode)
# Extraire .id avec votre parseur JSON, puis :
cairn task set "<uuid-task>" --status in_progress --agent opencode
cairn task verify "<uuid-task>" --evidence "cargo test : 12 verts" --agent opencode
cairn resume --path "$PWD"
cairn search "journal" --project "$PROJECT"
cairn git "$PROJECT"
cairn doctor
cairn log --project "$PROJECT" --kind decision \
  --summary "Pas de cloud pour les données" \
  --details "Le besoin impose l’utilisation hors ligne." --agent opencode
```

Pour modifier une note existante, passez son UUID à `--id`. Pour les notes nouvelles, ne le passez pas. `--append` ajoute au Markdown actuel plutôt que de le remplacer.

## 7. Découverte et variables d’environnement

| Variable | Usage |
| --- | --- |
| `CAIRN_DATA_DIR` | Rediriger toutes les données, découverte comprise (`FOLIOWRITE_DATA_DIR` accepté en secours) |
| `CAIRN_AGENT` | Identité par défaut pour la CLI et les hooks |
| `CAIRN_URL` | Forcer l’URL HTTP locale (`FOLIOWRITE_URL` en secours) |
| `CAIRN_TOKEN` | Jeton obligatoire avec `CAIRN_URL` (`FOLIOWRITE_TOKEN` en secours) |

`CAIRN_URL` et `CAIRN_TOKEN` ne sont pas nécessaires sur la même machine : la CLI découvre le fichier `agent.json` de votre dossier de données et vérifie que le service répond. Le MCP utilise directement SQLite sauf si ces deux variables sont définies. Vous pouvez utiliser `cairn serve` pour faire tourner l’API sans ouvrir l’interface graphique.

L’application installe ce journal seulement quand vous lancez l’exécutable ou configurez un agent. Elle ne modifie pas vos paramètres de compte ou votre shell sans action explicite.
