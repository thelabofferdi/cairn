# Cairn — paquets d'installation

Cairn est un binaire Rust unique qui embarque l'interface de bureau (Tauri), l'API locale, le serveur MCP stdio et la CLI. Aucune donnée ne quitte votre machine. L'interface, la CLI et les hooks parlent français et anglais (`CAIRN_LANG=fr|en`, français par défaut).

## Paquets publiés

| Système | Fichier | Installation |
| --- | --- | --- |
| Linux (archive) | `cairn-<version>-linux-x86_64.tar.gz` | `./install.sh` (sans root, dans `~/.local/bin`) |
| Linux (Debian/Ubuntu) | `cairn_<version>_amd64.deb` | `sudo apt install ./cairn_<version>_amd64.deb` |
| Windows | `cairn-<version>-windows-x86_64.zip` | `cairn.exe` + `install.ps1` |
| macOS | `cairn-<version>-macos-aarch64.tar.gz` (ou `x86_64`) | `./install.sh` |

Les fichiers sont publiés sur les GitHub Releases du dépôt, avec leurs sommes SHA-256 (`SHA256SUMS-<cible>`, par exemple `SHA256SUMS-linux-x86_64`, et `SHA256SUMS-windows.txt`).

## Contenu de l'archive Linux

- `cairn` — le binaire (application, CLI, API, MCP).
- `install.sh` — installe le binaire dans `~/.local/bin`, l'icône et le raccourci `.desktop`.
- `cairn.desktop`, `cairn.png` — raccourci et icône pour votre bureau.
- `landing/` — la page de présentation bilingue, consultable hors ligne (`landing/index.html`).

## Installer

```bash
tar -xzf cairn-0.2.0-linux-x86_64.tar.gz
cd cairn-0.2.0-linux-x86_64
./install.sh
```

Ou avec le paquet Debian :

```bash
sudo apt install ./cairn_0.2.0_amd64.deb
```

Ou manuellement :

```bash
install -m 755 cairn ~/.local/bin/cairn
```

Sous Windows, décompressez le zip puis, dans PowerShell :

```powershell
./install.ps1
```

Le script copie `cairn.exe` dans `%LOCALAPPDATA%\Programs\Cairn` et ajoute ce dossier au `PATH` utilisateur.

## Premiers pas

```bash
# Ouvrir l'application de bureau (démarre l'API locale sur 127.0.0.1)
cairn app

# Brancher les harnais dans le dépôt courant (MCP + hooks + consignes)
cd mon-projet
cairn install --harness all

# Reprendre le contexte du projet en Markdown
cairn resume --path "$PWD"

# Vérifier qu'une activité avec preuve a été consignée
cairn check --path "$PWD" --agent claude

# Diagnostic local (base, permissions, git, API, harnais)
cairn doctor
```

`cairn install --harness all --print` affiche les fichiers qui seraient écrits sans toucher au disque. Les configurations existantes sont fusionnées, jamais écrasées.

## Harnais pris en charge

| Harnais | Connexion | Obligation |
| --- | --- | --- |
| Claude Code | `.mcp.json` + `.claude/settings.json` | Hook `Stop` bloquant (code 2) |
| OpenCode | `opencode.json` + `.cairn/instructions.md` | Consignes + `cairn check` |
| Codex CLI | `~/.codex/config.toml` + `AGENTS.md` | Consignes + `cairn check` |
| Cursor | `.cursor/mcp.json` + `AGENTS.md` | Consignes + `cairn check` |
| Windsurf | `~/.codeium/windsurf/mcp_config.json` + `.windsurf/rules/cairn.md` | Consignes + `cairn check` |
| Gemini CLI | `~/.gemini/settings.json` + `GEMINI.md` | Consignes + `cairn check` |
| Capy | `.cairn/capy-plugin/` (`plugin.json`, `mcp.json`, `hooks.ts`) + `AGENTS.md` + `.cairn/capy-mcp.json` | Hooks natifs `sessionStart` et `stop` (code 2 sans preuve) |

## Langue

- Interface : bouton `EN` / `FR` dans l'en-tête, choix mémorisé.
- CLI, hooks et MCP : `CAIRN_LANG=fr|en` (sinon `LC_ALL`, `LC_MESSAGES`, `LANG` ; français par défaut).

## Données

Tout est stocké dans `~/.local/share/cairn` (ou `CAIRN_DATA_DIR`) : base SQLite `cairn.sqlite3`, miroirs Markdown par projet, sauvegardes `backups/`, point de découverte `agent.json` (0600). `cairn backup` et `cairn restore` créent et restaurent une copie cohérente de la base. Les variables `FOLIOWRITE_DATA_DIR`, `FOLIOWRITE_URL` et `FOLIOWRITE_TOKEN` restent acceptées en secours.
