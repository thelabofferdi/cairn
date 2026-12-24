# Cairn

**La mémoire locale du travail de vos agents de codage.**

Cairn associe un espace de documentation à chaque dépôt de code. Vous et vos agents y consignez le PRD, le design, l’architecture, les notes, les tâches, les décisions et les problèmes rencontrés. L’interface de bureau et les outils pour agents sont écrits en **Rust**. Aucun service cloud ni compte n’est nécessaire.

## Ce que fait cette version

- **Un projet = un dépôt local** : son chemin absolu est son identité stable. Reprendre un projet ne réinitialise jamais ses documents.
- **Documents Markdown versionnés** : PRD, design, architecture et notes indépendantes. Chaque sauvegarde crée une révision avec son auteur et sa date.
- **Boucle de travail complète et prouvée** : à faire → en cours → en revue → terminée ; une tâche peut aussi être bloquée ou refusée avec un motif obligatoire. Une tâche terminée exige une **preuve vérifiable** (`--evidence "commit, test, fichier"` ou `cairn task verify`), conservée dans le journal et les miroirs Markdown.
- **Journal append-only** : début de session, progression, notes, décisions et problèmes, reliés éventuellement à une tâche, avec leur preuve vérifiable. Chaque création ou révision de document est journalisée automatiquement.
- **Reprise de contexte, recherche et Git** : `cairn resume` (ou l’outil MCP `context_pack`, ou le bouton « Copier le contexte ») produit un résumé Markdown prêt à coller dans un prompt — décisions récentes, tâches en cours, documents clés, activité. `cairn search` cherche dans les documents, tâches et le journal ; `cairn git` donne branche, dernier commit et fichiers modifiés. L’historique des révisions permet de restaurer une version précédente dans une nouvelle révision.
- **Diagnostic et sauvegardes** : `cairn doctor` vérifie dossier de données, intégrité SQLite, permissions, git, API locale et harnais détectés ; `cairn backup` / `cairn restore` créent et restaurent une copie cohérente de la base.
- **Suivi de productivité factuel** : nombre de tâches terminées, taux d’achèvement, activité et problèmes. Ce sont des indicateurs déclarés par les agents, pas une mesure automatique de leur efficacité.
- **Exports Markdown** : la source de vérité est SQLite ; un miroir lisible est régénéré dans `projects/<uuid>/` après chaque opération.
- **Interface de bureau Tauri + React, bilingue FR/EN** : sept écrans — Vue d’ensemble (anneau d’avancement, rythme d’activité sur 14 jours, prochaines étapes, guide de démarrage), Documents (éditeur Markdown, aperçu partagé, historique des révisions avec restauration), Tâches (panneau de détail, motifs obligatoires, preuve vérifiable et dialogue de vérification), **Kanban** (six colonnes dont « En revue », filtre par agent, glisser-déposer, motif obligatoire pour bloquée ou refusée, preuve obligatoire pour terminée), **Trace** (graphe relationnel Agents → Journal → Tâches → Documents, survol, sélection, étapes chronologiques), Journal (filtres par type et par agent) et **Harnais** (détection des binaires, commandes d’installation, hooks d’obligation). Un onboarding en trois étapes (bienvenue, dépôt avec sélecteur de dossier natif, harnais avec bouton « Connecter les harnais ») accueille les nouveaux espaces. Palette de commandes (⌘K) avec recherche plein texte dans les documents, tâches et journal, thème clair/sombre et bascule de langue dans l’en-tête. Le langage visuel reprend les tokens de Capy (palette oklch, Inter + Geist Mono, bordures filaires, ombres en couches).
- **Harnais tenus de rendre des comptes** : `cairn install --harness all` — ou le bouton « Connecter » de l’écran Harnais, qui exécute la même installation dans le dépôt actif et rafraîchit les statuts — fusionne les configs MCP (Claude Code, OpenCode, Codex CLI, Cursor, Windsurf, Gemini CLI, **Capy**) et installe les hooks. Le hook `Stop` de Claude Code et les hooks natifs du plugin Capy bloquent l’arrêt (code 2) tant qu’aucune trace avec preuve vérifiable n’a été consignée depuis le début de la session ; `cairn check` offre le même contrôle en CLI.
- **Landing page bilingue et exécutables** : page de présentation statique dans `landing/` (FR/EN, thème clair/sombre, captures réelles, section de téléchargement) publiée sur GitHub Pages, et paquets générés par la CI — archive Linux `.tar.gz`, paquet `.deb`, archive Windows avec `cairn.exe` + `install.ps1`, archives macOS — publiés sur GitHub Releases à chaque tag `v*`.

## Lancer l’application

Rust stable, Node.js et pnpm sont requis pour compiler le projet (l’interface est construite avec Vite puis embarquée dans le binaire).

```bash
pnpm -C ui install
pnpm -C ui build
cargo build --release
./target/release/cairn
```

L’interface est embarquée dans le binaire (`tauri/custom-protocol`) : après une modification dans `ui/`, relancez `pnpm -C ui build` puis `cargo build --release`. Pour itérer sur le design sans compiler Rust, `pnpm -C ui dev` sert l’interface avec des données de démonstration dans un navigateur.

La fenêtre démarre aussi une API uniquement sur `127.0.0.1`. Un port libre est choisi automatiquement. Les agents sur votre machine découvrent l’adresse et le jeton dans le dossier de données.

Pour choisir un dossier de stockage, utile pour les tests :

```bash
CAIRN_DATA_DIR="$PWD/.cairn" cargo run
```

### Langue (FR / EN)

Cairn parle français et anglais, côté outil comme côté landing page.

- **Interface** : la langue est détectée au premier lancement (`navigator.language`, français par défaut) puis persistée dans `localStorage` (`cairn.lang`). Le bouton `EN` / `FR` de l’en-tête bascule toute l’interface, y compris l’onboarding, les pages, la palette de commandes et les messages.
- **CLI, hooks et MCP** : `CAIRN_LANG=fr|en` force la langue des consignes et des messages (`cairn install`, `cairn hook session-start`, `cairn hook stop`, `cairn check`). Sans `CAIRN_LANG`, la locale système (`LC_ALL`, `LC_MESSAGES`, `LANG`) est utilisée ; le français reste le défaut.
- **Landing page** : `landing/index.html` bascule FR/EN dans l’en-tête (ou via `?lang=en`), mémorise le choix et adapte `<html lang>`, le titre et la meta description.

```bash
CAIRN_LANG=en cairn install --harness all --print
CAIRN_LANG=en cairn check --path "$PWD" --agent claude
```

## Connecter un agent autonome

### Installation automatique des harnais

Depuis le dépôt à instrumenter :

```bash
cairn install --harness all          # ou claude, opencode, codex, cursor, windsurf, gemini, capy
cairn install --harness all --print  # prévisualiser sans rien écrire
```

Depuis l’interface (écran Harnais ou étape 3 de l’onboarding), le bouton « Connecter » exécute cette installation pour le dépôt actif sans passer par la CLI. `cairn install` fusionne les fichiers existants sans les écraser : `.mcp.json` et `.claude/settings.json` (hooks `SessionStart` et `Stop`) pour Claude Code, `opencode.json` + `.cairn/instructions.md` pour OpenCode, `~/.codex/config.toml` + `AGENTS.md` pour Codex CLI, `.cursor/mcp.json` + `AGENTS.md` pour Cursor, `~/.codeium/windsurf/mcp_config.json` + `.windsurf/rules/cairn.md` pour Windsurf, `~/.gemini/settings.json` + `GEMINI.md` pour Gemini CLI, et pour **Capy** : `.cairn/capy-plugin/` (`plugin.json`, `mcp.json`, `hooks.ts` — plugin Agent Plugins 1.1.0 avec hooks natifs `sessionStart` et `stop`) + `AGENTS.md` + `.cairn/capy-mcp.json` (format d’import MCP).

### Obligation de rendre des comptes

- `cairn hook session-start` (hook `SessionStart` de Claude Code, hook `sessionStart` du plugin Capy) crée ou reprend l’espace du dépôt et imprime les consignes et la reprise de contexte (`cairn resume`) injectées dans le contexte de l’agent.
- `cairn hook stop` (hook `Stop` de Claude Code, hook `stop` du plugin Capy) lit le JSON fourni sur stdin (`cwd`), retrouve le projet et vérifie qu’une activité non-session de l’agent existe depuis le dernier démarrage de session et qu’elle porte au moins une preuve vérifiable. Sinon il écrit un message actionnable sur stderr et sort avec le code **2** : Claude Code ou Capy bloque l’arrêt et demande à l’agent de consigner son travail avec sa preuve.
- `cairn check --path "$PWD" --agent claude` renvoie le même rapport en JSON (`ok`, `events`, `tasks`, `documents`, `evidence`, `since`) et sort avec le code 1 si rien n’est consigné ou si aucune preuve n’est présente — utile pour les scripts, la CI et les harnais sans hook bloquant.

Les hooks ne bloquent que les agents passés par `session-start` ou `project_start` : un autre harnais qui n’a pas ouvert de session dans le projet n’est jamais bloqué par erreur.

### MCP — Claude Code et OpenCode

Installez d’abord le binaire (aucune installation n’a lieu sans exécuter cette commande) :

```bash
cargo install --path . --root "$HOME/.local"
```

Puis configurez votre agent pour lancer `<emplacement-absolu-du-binaire> mcp` (ou utilisez `cairn install`). Exemples et consigne d’utilisation : [docs/AGENT-INTEGRATION.md](docs/AGENT-INTEGRATION.md). Les outils MCP exposés sont :

| Outil | Rôle |
| --- | --- |
| `project_start` | Créer ou reprendre l’espace du dépôt courant |
| `project_list` | Lister les espaces et leurs indicateurs (objet `{ "projects": [...] }` dans `structuredContent`) |
| `project_status` | Relire documents, tâches et journal |
| `context_pack` | Reprendre le contexte du projet en Markdown (décisions, tâches, documents, activité) |
| `document_write` | Rédiger un document, une révision ou une note |
| `task_create` | Ajouter une tâche avec son contexte |
| `task_update` | Actualiser le statut, le motif et la preuve vérifiable (obligatoire pour `done`) |
| `journal_append` | Consigner un progrès, une décision ou un problème avec sa preuve |

Le serveur MCP stdio écrit directement dans la base locale du dossier de données (partagé avec l’interface grâce au WAL) afin de rester fiable même si l’application est relancée. Si `CAIRN_URL` et `CAIRN_TOKEN` sont définis, il passe par cette API HTTP.

### CLI — scriptable et hors ligne

Toutes les commandes utilisent l’API de l’application si elle est découverte et joignable ; sinon, ou avec `--local`, elles écrivent directement dans SQLite. Le transport local est partagé via WAL, donc l’interface peut rester ouverte pendant les opérations hors ligne. Si l’interface se ferme brutalement, un agent reprend automatiquement sur SQLite au lieu de rester bloqué par un ancien service.

```bash
# Toujours commencer ici. Le JSON contient project.id à réutiliser.
cairn start --path "$PWD" --agent claude

cairn doc --project "<UUID-DU-PROJET>" --kind prd \
  --title "PRD" --file PRD.md --agent claude

cairn task new --project "<UUID-DU-PROJET>" \
  --title "Implémenter la synchronisation locale" --agent claude

cairn task verify "<UUID-DE-LA-TACHE>" \
  --evidence "cargo test : 12 verts · commit abc1234" --agent claude

cairn resume --path "$PWD"            # reprise de contexte Markdown
cairn search "synchronisation" --project "<UUID-DU-PROJET>"
cairn git "<UUID-DU-PROJET>"             # branche, dernier commit, fichiers modifiés
cairn doctor                         # diagnostic local
cairn backup --output sauvegarde.sqlite3
cairn restore sauvegarde.sqlite3

cairn log --project "<UUID-DU-PROJET>" --kind problem \
  --summary "Synchronisation interrompue" \
  --details "Blocage constaté, contournement essayé et résultat" --agent claude

cairn show "<UUID-DU-PROJET>"
```

Les sorties CLI sont du JSON. Utilisez `--help` sur la commande ou une sous-commande. `--local` force l’accès direct à la base. `--agent`, ou `CAIRN_AGENT`, répétera explicitement l’identité de l’agent plutôt que d’utiliser `coding-agent`.

## Données et sécurité

- Par défaut, les données se trouvent dans le dossier applicatif de l’utilisateur : sous Linux, typiquement `~/.local/share/cairn/`.
- `cairn.sqlite3` contient l’état courant et toutes les révisions. `write.lock` est le verrou éphémère qui sérialise les écritures de l’interface, de la CLI et des processus MCP. `backups/` reçoit les sauvegardes créées par `cairn backup`.
- `projects/<uuid>/` contient `prd.md`, `design.md`, `architecture.md`, `notes/`, `tasks.md`, `journal.md` et `project.json`.
- `agent.json` est écrit avec les permissions `0600` et contient l’adresse locale ainsi que le jeton bearer de la session. Ne le partagez pas. Toute mutation de l’API exige ce jeton.
- Le serveur n’écoute pas sur le réseau et ne sert pas de page web publique. Il accepte des requêtes locales d’outils auxquels vous avez donné accès.
- Les exports Markdown sont des **miroirs générés**, pas une interface d’écriture concurrente. Modifiez-les via l’interface, la CLI ou MCP.

## Périmètre et limites assumées

La première version privilégie les données locales, une interface native et l’interopérabilité des agents. Elle n’embarque pas Firebase, Google Drive, Google Tasks ou la connexion de l’ancien prototype. L’ancien code React reste disponible dans l’historique Git.

L’autonomie signifie que l’agent **appelle les outils** pendant son travail. Cairn n’observe pas arbitrairement les processus ou les fichiers du PC. Une intégration MCP active, les hooks installés par `cairn install` ou la [consigne à ajouter aux instructions de votre agent](docs/AGENT-INTEGRATION.md#consigne-à-ajouter-à-votre-agent) sont nécessaires pour déclencher cette boucle. Les hooks bloquants sont propres à Claude Code et à Capy (plugin local) ; pour OpenCode, Codex, Cursor, Windsurf et Gemini, l’obligation repose sur les consignes injectées (instructions MCP, `AGENTS.md`, `GEMINI.md`, règles Windsurf) et sur `cairn check`. Les exports ne remplacent pas encore une sauvegarde chiffrée hors du PC.

## Landing page et exécutables

### Landing page (GitHub Pages)

- `landing/index.html` est une page statique autonome et bilingue FR/EN (polices et captures dans `landing/fonts/` et `landing/shots/`, `.nojekyll` pour servir les fichiers tels quels) : ouvrez-la directement dans un navigateur ou servez `landing/` avec `python3 -m http.server`.
- La section « Télécharger » renvoie vers les GitHub Releases du dépôt (`releases/latest`) : Windows (`.exe` dans un zip), Linux (`.deb` et `.tar.gz`), macOS (`.tar.gz`).
- `.github/workflows/pages.yml` publie `landing/` sur GitHub Pages à chaque push sur `main` touchant `landing/**` (ou manuellement). Dans les réglages GitHub du dépôt, la source Pages doit être réglée sur **GitHub Actions**.

### Paquets et releases

- `scripts/package.sh` (Linux et macOS) construit `dist/cairn-<version>-<cible>.tar.gz` (binaire release, `install.sh`, `cairn.desktop`, icône, `README.md`, `landing/`), le paquet Debian `dist/cairn_<version>_<arch>.deb` (installe `/usr/bin/cairn`, le raccourci, l’icône, le README et la landing dans `/usr/share/cairn/landing`), copie le binaire dans `dist/cairn` et écrit `dist/SHA256SUMS-<cible>` (par exemple `SHA256SUMS-linux-x86_64`).
- `scripts/package-windows.ps1` (Windows) produit `dist/cairn-<version>-windows-x86_64.zip` avec `cairn.exe`, `install.ps1` (copie dans `%LOCALAPPDATA%\Programs\Cairn` et ajoute au `PATH` utilisateur), `README.md`, `cairn.ico` et `landing/`, plus `dist/SHA256SUMS-windows.txt`.
- `.github/workflows/rust.yml` lance les tests, puis la matrice de packaging (`ubuntu-22.04`, `windows-latest`, `macos-latest`). Sur un tag `v*`, le job `release` publie tous les artefacts dans la GitHub Release correspondante.

```bash
# Construire localement (Linux) : archive + .deb + sommes
pnpm -C ui build && cargo build --release && bash scripts/package.sh
sudo apt install ./dist/cairn_0.2.0_amd64.deb
```

## Développer

```bash
pnpm -C ui build
cargo check --all-targets
cargo test
```

L’interface vit dans `ui/` (React 19, TypeScript, Tailwind CSS v4, primitives Radix UI, cmdk, lucide-react, sonner). Les commandes Tauri sont dans `src/desktop.rs` et appellent directement `Store` ; l’API locale, la CLI et MCP restent disponibles pour les agents.

Documentation produit et technique : [PRD](docs/PRD.md), [architecture](docs/ARCHITECTURE.md), [intégration agent](docs/AGENT-INTEGRATION.md).
