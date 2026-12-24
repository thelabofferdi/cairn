# PRD — Cairn

## Problème

Le travail d’un agent de codage est dispersé entre sa conversation, les commits, les fichiers du projet et les commentaires de pull request. Son utilisateur ne dispose pas d’une vue continue, lisible et durable de ce que l’agent a décidé, prévu, accompli ou refusé.

## Utilisateur principal

Une personne qui développe sur sa machine avec un ou plusieurs agents (River Pilot, Claude Code, OpenCode ou autres) et veut consulter leur mémoire de projet sans lire chaque conversation.

## Vision

Un carnet d’ingénierie local et fiable, qui appartient au projet plutôt qu’à un fournisseur d’agent. Les agents documentent en travaillant. L’utilisateur peut relire et compléter cette mémoire à tout moment.

## Parcours attendu

1. L’agent initie une session avec le chemin du dépôt et son identité.
2. Cairn retrouve ou crée son espace de projet, sans écraser une session précédente.
3. L’agent décrit son plan sous forme de tâches et met à jour les documents nécessaires.
4. À chaque étape significative, il enregistre l’avancement, le résultat de la validation et les décisions utiles.
5. Un problème est décrit avec ce qui a été essayé. Une tâche bloquée ou refusée doit avoir un motif.
6. L’utilisateur voit l’état des tâches, les révisions et le journal depuis l’application native.

## Exigences fonctionnelles

### Espace de travail

- Une correspondance unique entre chemin canonique et espace de projet.
- Initialisation automatique des trois documents structurants : PRD, design, architecture.
- Notes indépendantes, titres et contenus Markdown autorisés.
- Consultation de tous les projets locaux et recherche plein texte dans les documents, tâches et journal.
- Reprise de contexte en Markdown (`cairn resume`, outil MCP `context_pack`, bouton « Copier le contexte »).
- Restauration d’une révision précédente dans une nouvelle révision.
- Contexte Git du dépôt (branche, dernier commit, fichiers modifiés).
- Diagnostic local (`cairn doctor`) et sauvegarde/restauration de la base (`cairn backup`, `cairn restore`).

### Historique et productivité

- Révision auteur/date/immutable des documents.
- Tâches : à faire, en cours, en revue, bloquées, terminées, refusées. Une tâche terminée exige une preuve vérifiable (commit, test, fichier) ; une tâche bloquée ou refusée exige un motif.
- Journal d’événements append-only avec auteur, date, type et preuve vérifiable facultative.
- Comptage des activités et statuts, et taux de tâches terminées.
- Provenance explicite : les indicateurs sont des traces déclarées, jamais une promesse de mesurer le travail réel.

### Interopérabilité

- API JSON sur boucle locale avec bearer token.
- MCP stdio pour les clients compatibles.
- CLI JSON idempotente avec fonctionnement hors interface.
- Lecture immédiate des écritures externes dans l’interface par rafraîchissement périodique.
- Installation des harnais en une commande (`cairn install --harness …`) avec fusion des configurations existantes.

### Vues et obligation

- Vue d’ensemble visuelle : anneau d’avancement, rythme d’activité sur 14 jours, prochaines étapes.
- Kanban par agent : six colonnes par statut (dont « En revue »), glisser-déposer, motif obligatoire pour bloquée ou refusée, preuve obligatoire pour terminée.
- Trace relationnelle : graphe Agents → Journal → Tâches → Documents, survol, sélection, étapes chronologiques.
- Harnais : détection des binaires, configurations écrites, hooks `SessionStart` et `Stop` (Claude Code), plugin Capy avec hooks natifs `sessionStart` et `stop`, `cairn check` pour les autres.
- Bilingue FR/EN : interface (bascule dans l’en-tête), CLI, hooks et MCP (`CAIRN_LANG`), landing page.
- Landing page statique bilingue publiée sur GitHub Pages, avec section de téléchargement vers les GitHub Releases.
- Paquets d’installation : archive Linux `.tar.gz`, `.deb`, archive Windows (`cairn.exe` + `install.ps1`), archives macOS, sommes SHA-256.

## Non-objectifs actuels

- Hébergement décentralisé ou synchronisation multi-utilisateur.
- Observation clandestine des processus, de l’écran ou des conversations des agents.
- Génération automatique de documentation par un modèle d’IA : l’agent externe en reste responsable.
- Garantir la véracité d’une déclaration d’agent sans lien vers une preuve, des tests ou un commit.
- Suppression de l’historique des événements ou modification retroactive des révisions.

## Critères d’acceptation du socle

- Deux démarrages sur le même chemin renvoient le même UUID.
- Un document sauvegardé conserve ses versions et son export Markdown.
- Une tâche refusée sans motif est rejetée ; avec motif elle apparaît dans le journal.
- Une opération CLI hors ligne est visible sous `project_status` et dans l’export.
- Un client MCP peut découvrir les outils, s’initialiser et écrire dans un projet fictif isolé.
- L’API rejette les requêtes sans jeton et n’est accessible que par l’adresse de boucle configurée.
- `cairn hook stop` sort avec le code 2 tant qu’aucune trace avec preuve n’a été consignée depuis le début de la session, puis 0 après une entrée de journal, une tâche ou un document portant une preuve.
- `cairn task set --status done` sans preuve est rejeté ; `cairn task verify --evidence …` termine la tâche et conserve la preuve.
- `cairn resume`, `cairn search`, `cairn git`, `cairn doctor`, `cairn doc restore`, `cairn backup` et `cairn restore` fonctionnent hors ligne.
- `cairn install --harness capy` écrit le plugin local (`plugin.json`, `mcp.json`, `hooks.ts`), `.cairn/capy-mcp.json` et `AGENTS.md` ; relancé deux fois, il ne modifie plus rien.
- `cairn install` fusionne les configurations sans perdre les entrées existantes et relancé deux fois ne modifie plus rien.
