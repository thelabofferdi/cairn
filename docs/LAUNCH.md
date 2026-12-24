# Kit de lancement — Cairn

Ce document rassemble le nécessaire pour annoncer Cairn sur X et WhatsApp. Dépôt : `thelabofferdi/cairn` — landing : `https://thelabofferdi.github.io/cairn/`.

## 1. Checklist avant de poster

- [ ] Dépôt GitHub public, branche `main` poussée.
- [ ] Pages activé : Settings → Pages → Source = **GitHub Actions** ; le workflow `pages` publie `landing/`.
- [ ] Release publiée : créer et pousser le tag `v0.1.0` (`git tag v0.1.0 && git push origin v0.1.0`). Le workflow `rust` construit et attache les paquets.
- [ ] Vérifier sur la landing que les 4 boutons « Télécharger » ouvrent bien la release et que les fichiers attendus sont présents : `cairn_0.1.0_amd64.deb`, `cairn-0.1.0-linux-x86_64.tar.gz`, `cairn-0.1.0-windows-x86_64.zip`, `cairn-0.1.0-macos-aarch64.tar.gz` (et `x86_64`).
- [ ] Visuels prêts :
  - `landing/shots/overview.png` (Vue d'ensemble, clair) — 1440×900
  - `landing/shots/kanban.png` — 1440×900
  - `landing/shots/trace.png` — 1440×900
  - `landing/shots/harnesses.png` — 1440×900
  - Capture de l'onboarding (étape 1 ou 3) — 1440×900
  - GIF ou vidéo de 10–15 s : un agent tente de s'arrêter, le hook `Stop` bloque, l'agent consigne une décision, puis s'arrête. C'est le visuel le plus parlant.
  - Visuel vertical 1080×1920 pour le statut WhatsApp (une capture + le titre « La mémoire de vos agents de code »).
- [ ] Un seul lien à partager : la landing (`https://thelabofferdi.github.io/cairn/` ou le domaine personnalisé).

## 2. Thread X — version française

**Tweet 1 (accroche)**
> Vos agents de code oublient tout entre deux sessions.
> Décisions perdues, tâches fantômes, contexte à réexpliquer.
> Cairn leur donne un carnet de bord local — et les oblige à le remplir avant de s'arrêter. 🧵

**Tweet 2 (le problème)**
> Claude Code, OpenCode, Codex ou Cursor produisent beaucoup de contexte utile… qui se perd dès que la session se ferme.
> Résultat : on redemande les mêmes choses, on refait les mêmes erreurs, et personne ne sait ce qui a réellement avancé.

**Tweet 3 (la solution)**
> Cairn associe un espace à chaque dépôt :
> • PRD, design, architecture et notes versionnés en Markdown
> • Tâches avec statuts et motifs obligatoires
> • Journal horodaté des décisions et problèmes
> • Kanban par agent et vue Trace relationnelle

**Tweet 4 (le hook Stop)**
> Le plus important : le hook `Stop` de Claude Code.
> Si l'agent n'a consigné ni tâche, ni document, ni entrée de journal depuis le début de la session, Cairn sort avec le code 2 : Claude Code refuse l'arrêt et demande à l'agent de rendre des comptes.
> [GIF / vidéo 10–15 s]

**Tweet 5 (local, ouvert, multi-OS)**
> 100 % local : SQLite + miroirs Markdown, aucune donnée ne quitte votre machine.
> MCP stdio + CLI JSON, interface de bureau Tauri, bilingue FR/EN.
> Linux (.deb, .tar.gz), Windows (.exe), macOS (.tar.gz).

**Tweet 6 (appel à l'action)**
> Téléchargements et captures : [lien landing]
> Code et releases : [lien GitHub]
> Je cherche des retours honnêtes : qu'est-ce qui manque pour que vos agents s'en servent vraiment ? ⭐

## 3. Thread X — English version

**Tweet 1**
> Your coding agents forget everything between sessions.
> Lost decisions, phantom tasks, context explained all over again.
> Cairn gives them a local logbook — and makes them fill it in before they stop. 🧵

**Tweet 2**
> Claude Code, OpenCode, Codex or Cursor produce a lot of useful context… that vanishes when the session closes.
> So you re-explain the same things, repeat the same mistakes, and nobody knows what actually moved forward.

**Tweet 3**
> Cairn gives every repository a workspace:
> • Versioned PRD, design, architecture and notes in Markdown
> • Tasks with statuses and mandatory reasons
> • Timestamped journal of decisions and problems
> • Per-agent Kanban and a relational Trace view

**Tweet 4**
> The key part: Claude Code's `Stop` hook.
> If the agent has recorded no task, document or journal entry since the session started, Cairn exits with code 2: Claude Code refuses the stop and asks the agent to account for its work.
> [GIF / 10–15 s video]

**Tweet 5**
> 100% local: SQLite + Markdown mirrors, no data leaves your machine.
> MCP stdio + JSON CLI, Tauri desktop app, English/French.
> Linux (.deb, .tar.gz), Windows (.exe), macOS (.tar.gz).

**Tweet 6**
> Downloads and screenshots: [landing link]
> Code and releases: [GitHub link]
> Looking for honest feedback: what would make your agents actually use it? ⭐

## 4. WhatsApp

### Statut (24 h) — 2 à 3 publications dans la journée

- **Matin — le problème** : visuel vertical avec la capture Vue d'ensemble + texte « Tes agents de code oublient tout entre deux sessions. Cairn garde leurs décisions, tâches et journal sur ton disque. »
- **Midi — la démo** : GIF de 10–15 s du hook `Stop` + texte « Si l'agent s'arrête sans rien consigner, Cairn le bloque. »
- **Soir — le lien** : visuel vertical + « Cairn v0.1.0 est dispo : Linux, Windows, macOS. FR/EN, 100 % local. [lien] »

### Message pour un groupe dev / IA

> Salut à tous 👋
> J'ai construit **Cairn**, un carnet de bord local pour les agents de code (Claude Code, OpenCode, Codex, Cursor…).
> Chaque dépôt a son espace : PRD, design, architecture, tâches, journal. Un hook `Stop` bloque l'agent s'il s'arrête sans rien consigner.
> 100 % local (SQLite + Markdown), bilingue FR/EN, Linux/Windows/macOS.
> Je cherche 5 personnes pour tester et me dire ce qui manque : [lien]
> Merci 🙏

### Message 1:1 ciblé (à personnaliser)

> Salut [prénom], tu utilises [Claude Code / Cursor / OpenCode] en ce moment ? J'ai fait un outil qui garde la mémoire du projet entre les sessions et qui oblige l'agent à documenter ce qu'il fait. Ça m'aiderait beaucoup si tu le testais 10 minutes et me disais ce qui coince : [lien]

À éviter : le broadcast de masse depuis ton numéro personnel (risque de blocage) et les messages identiques envoyés à plusieurs groupes le même jour.

## 5. Séquence et suivi

- **J-1** : dépôt public, Pages, tag `v0.1.0`, liens testés, visuels prêts.
- **Jour J** : thread X épinglé + statut WhatsApp + 5 à 10 messages 1:1 ciblés.
- **J+1** : partager les premiers retours, corriger ce qui coince, répondre à tous les commentaires.
- **J+3** : second angle (« ce que les premiers testeurs m'ont dit »), puis relais LinkedIn / Reddit (r/ClaudeAI, r/LocalLLaMA) et « Show HN » quand la release est stable.

## 6. Hashtags et comptes

- Hashtags (2–3 max) : `#buildinpublic`, `#AIagents`, `#ClaudeCode`, `#OpenCode`, `#devtools`.
- Mentionner les comptes des harnais (Anthropic/Claude, OpenCode, etc.) uniquement quand le tweet les concerne directement.
