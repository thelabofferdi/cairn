# Architecture — Cairn

## Vue d’ensemble

L’application est un crate Rust unique (interface Tauri, stockage, API, CLI, MCP) accompagné d’une interface web dans `ui/` :

```text
┌──────────────────────┐       ┌────────────────────────┐
│ Interface Tauri (UI) │       │ CLI / MCP / API agents │
└──────────┬───────────┘       └────────────┬───────────┘
           │                                │
           └────────────► Store ◄───────────┘
                         │      │
                  SQLite │      │ miroirs atomiques Markdown
                         ▼      ▼
               dossier de données local utilisateur
```

L’interface (React + Tailwind embarquée par Tauri) appelle les commandes de `src/desktop.rs`, qui partagent `Store` avec les traitements RPC. `Store` sérialise la connexion SQLite derrière un mutex. Le serveur local est géré par Tokio/Axum. La CLI peut éviter HTTP, sans état secondaire ni serveur obligatoire.

## Modèle de données

- `projects` : UUID, nom, `repo_path UNIQUE`, timestamps.
- `documents` : UUID, projet, type, titre, Markdown, agent de la dernière écriture, révision.
- `document_revisions` : snapshot de chaque écriture ; identifiant monotone autonome.
- `tasks` : UUID, titre/détails, statut contraignant (`todo`, `in_progress`, `review`, `blocked`, `done`, `declined`), motif, preuve (`evidence`), agent, date de fin facultative.
- `events` : UUID, événement append-only, agent, résumé/détails, preuve (`evidence`), lien facultatif vers tâche.
- `migrate` ajoute les colonnes `evidence` et reconstruit la table `tasks` (CHECK incluant `review`) sur les bases v0.1.x, de façon idempotente.

Les index partiels forcent l’unicité de `prd`, `design`, `architecture` dans un projet, tout en autorisant plusieurs notes. Les clés étrangères sont activées dans chaque connexion.

## Contrats d’écriture

`start_project` est idempotent sur le chemin canonique. Une reprise crée un événement de session et ne réécrit pas les documents. Une écriture de `prd`, `design` ou `architecture` retrouve le document singleton ; une note nécessite son UUID pour être modifiée. Toutes les opérations déclarent `agent`.

Les mises à jour de statut et leur événement de journal sont transactionnés. Chaque création ou révision de document ajoute dans la même transaction une entrée `note` avec l’agent et le numéro de révision. `blocked` ou `declined` sans motif est refusé ; `done` sans preuve vérifiable est refusé (`--evidence` ou `task verify`). Le taux d’achèvement est `terminées / total × 100` et figure dans le JSON des résumés ; zéro tâche donne 0 %. `restore_revision` restaure une révision dans une nouvelle révision (historique append-only). `search` interroge documents, tâches et journal (LIKE échappé) ; `resume_markdown` produit la reprise de contexte ; `backup` (VACUUM INTO) et `restore_backup` (validation d’intégrité puis remplacement) gèrent les sauvegardes ; `git_info` lit branche, commit et fichiers modifiés sans échouer si git est absent.

## Persistance

Les mutations et la reconstruction des miroirs sont sérialisées par un mutex en processus puis par un verrou de fichier `write.lock` (verrou exclusif libéré par le système même en cas de crash). Les processus CLI, MCP et l’interface respectent le même verrou : une photo plus ancienne ne peut pas écraser un export plus récent. Chaque opération d’écriture est validée en base avant de recalculer l’intégralité des exports du projet.

SQLite en WAL et `synchronous=NORMAL` constitue la source de vérité. Les exports Markdown sont reconstruits dans des fichiers temporaires, puis renommés atomiquement. Leur dossier contient l’UUID du projet, leurs notes incluent leur UUID : un renommage ne peut pas écraser une autre note.

Une panne entre la base et le miroir peut laisser le Markdown en retard ; une nouvelle écriture du projet le reconstruit entièrement. Il ne faut donc pas considérer le miroir comme un journal indépendant ou y faire des modifications.

## Transports et sécurité

Au démarrage de l’app, un thread Tokio lie `127.0.0.1:0` (ou le port explicitement choisi). `agent.json` contient l’URL, le jeton et la version du service, et n’est lisible que par l’utilisateur sous Unix. Il n’est jamais inclus dans les réponses CLI ou logs. Le jeton est aléatoire par démarrage et requis sur chaque route, y compris `/health`.

L’UI vérifie qu’un serveur HTTP répond avant de lancer le sien afin de ne pas écraser un point de découverte actif. Une seule application ou un serveur de service assume ce rôle à la fois. CLI/MCP découvrent `agent.json` et vérifient le service ; s’il est arrêté ou si le fichier est illisible, ils basculent automatiquement vers SQLite. `--local` force ce mode. Une URL explicitement fournie par `CAIRN_URL` échoue au contraire si le serveur n’est pas joignable, pour ne pas masquer une erreur de configuration.

## Interface

L’interface est une application web embarquée (React 19, TypeScript, Tailwind CSS v4, primitives Radix UI, cmdk, lucide-react, sonner) rendue par Tauri 2 dans une fenêtre native (WebKitGTK sous Linux). Les tokens visuels reprennent ceux de Capy : palette oklch claire/sombre, Inter + Geist Mono, rayons 6–8 px, ombres en couches. Sept écrans :

- **Vue d’ensemble** : anneau d’avancement (SVG), rythme d’activité empilé par type d’événement sur 14 jours, activité récente, documents, prochaines étapes, agents actifs, problèmes signalés.
- **Documents** : éditeur Markdown, aperçu partagé, historique des révisions avec restauration.
- **Tâches** : liste groupée par statut, panneau de détail, motifs obligatoires, preuve vérifiable et dialogue de vérification.
- **Kanban** : six colonnes par statut (dont « En revue »), filtre par agent, glisser-déposer HTML5 ; déposer sur « Bloquée » ou « Refusée » ouvre un dialogue de motif obligatoire, déposer sur « Terminée » ouvre un dialogue de preuve obligatoire avant l’appel `update_task`.
- **Trace** : graphe SVG en quatre colonnes (Agents → Journal → Tâches → Documents). Arêtes agent→événement, événement→tâche, tâche→agent (arc pointillé) et document→agent (arc pointillé). Survol et sélection éclairent les liens ; le panneau latéral détaille le nœud et déroule les étapes chronologiques d’un agent. Le graphe est plafonné (10 événements, 10 tâches, 6 documents) pour rester lisible.
- **Journal** : filtres par type et par agent.
- **Harnais** : détection des binaires installés (`AppInfo.harnesses`), commandes `cairn install --harness …`, explication des hooks, configurations écrites, CLI et consigne.

Une palette de commandes (⌘K) donne accès à la navigation, aux documents, à la recherche plein texte (documents, tâches, journal) et aux actions (dont « Copier le contexte »). La vue d’ensemble affiche branche et dernier commit Git et un bouton « Copier le contexte » (reprise Markdown). L’UI interroge `Store` toutes les 1,5 s ; un document localement modifié mais non sauvegardé n’est pas remplacé par le rechargement : c’est une première protection, pas encore une résolution de conflits distribuée.

## Harnais, hooks et obligation

`src/harness.rs` centralise la connexion des harnais :

- `detect(project_dir)` cherche les binaires (`claude`, `opencode`, `codex`, `cursor`, `windsurf`, `gemini`, `capy`) dans le `PATH` et calcule le chemin de configuration attendu ; le résultat est exposé dans `AppInfo.harnesses`.
- `install(harness, project_dir, binary, print_only)` fusionne les configurations sans écraser l’existant : `.mcp.json` et `.claude/settings.json` (hooks `SessionStart` et `Stop`, dédupliqués), `opencode.json` (`mcp.servers.cairn` pour OpenCode 2, `mcp.cairn` pour l’ancien format, plus `.cairn/instructions.md` ajouté à `instructions`), `~/.codex/config.toml` (bloc `[mcp_servers.cairn]`), `.cursor/mcp.json`, `~/.codeium/windsurf/mcp_config.json`, `~/.gemini/settings.json`, le plugin Capy `.cairn/capy-plugin/` (`plugin.json`, `mcp.json`, `hooks.ts`) + `.cairn/capy-mcp.json`, et des blocs d’instructions délimités `<!-- cairn:start --> … <!-- cairn:end -->` dans `AGENTS.md` / `GEMINI.md` ou `.windsurf/rules/cairn.md`. Chaque action renvoie `created`, `updated` ou `unchanged` ; `--print` n’écrit rien.
- `hook_session_start` appelle `start_project` (idempotent) et imprime les consignes du projet suivies de la reprise de contexte (`resume_markdown`, tronquée à 6 000 caractères) sur stdout (injectées par Claude Code ou Capy dans le contexte de l’agent).
- `hook_stop` lit le JSON du hook sur stdin (`cwd`), retrouve le projet via `Store::project_by_path`, prend la date du dernier événement `session` de l’agent (`Store::last_session_at`) et compte l’activité postérieure (`Store::activity_since` : événements non-session, tâches mises à jour, documents réellement rédigés — les singletons en révision 1 sont exclus). Sans session ouverte pour cet agent, il ne bloque pas ; sinon, sans activité ou sans preuve (`ActivityReport.evidence == 0`), il écrit un message actionnable sur stderr et sort avec le code 2.
- `check` renvoie un `CheckReport` JSON (`ok`, `project`, `agent`, `since`, `events`, `tasks`, `documents`, `evidence`) et la CLI sort avec le code 1 si `ok` est faux. `doctor` renvoie un `DoctorReport` (dossier de données, intégrité SQLite, permissions, git, API, harnais).

Le serveur MCP annonce aussi ces consignes dans le champ `instructions` de `initialize`, et `cairn install` écrit les mêmes règles dans les fichiers d’instructions des harnais sans hook bloquant.

## Mesure et preuves

Le comptage d’activité ne permet pas à lui seul d’évaluer une productivité. Le statut `done` exige désormais une preuve vérifiable saisie par l’agent ou la personne (commit, test, fichier) ; le hook Stop et `cairn check` exigent qu’au moins une trace de la session en porte une. Aucune valeur temporelle, vitesse ou score de qualité n’est inventée.

## Évolutions prévues

- Meilleure résolution de conflits d’édition et diff visuel entre révisions.
- Sauvegarde planifiée et chiffrée hors du PC.
- Tests GUI avec un pilote de fenêtre et vérification visuelle automatisée en CI.
- Lien explicite entre tâches, commits, pull requests et validations.
- Hooks bloquants pour les harnais autres que Claude Code et Capy lorsque leur API le permettra (OpenCode 2 n’expose pas de hook d’arrêt bloquant dans la version vérifiée).
