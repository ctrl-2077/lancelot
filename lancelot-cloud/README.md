# Lancelot — serveur en ligne (Vercel + Upstash Redis)

Plus besoin de laisser un PC allumé : l'API tourne sur **Vercel** (fonction serverless gratuite) et les données sont dans une base **Upstash Redis** (gratuite). Le jeu se joue uniquement depuis `Lancelot.exe`, qui se connecte tout seul à cette API.

```
Lancelot.exe ──HTTPS──▶ https://votre-projet.vercel.app/api/*  ──▶ Upstash Redis
 (jeu embarqué,             (comptes, sauvegardes, anti-triche,       (données)
  jeton chiffré)             classements, arène, boss, saisons)
```

## Mise en ligne (une seule fois, ~10 minutes)

1. **GitHub** : créez un dépôt privé (ex. `lancelot-cloud`) et envoyez-y le contenu de ce dossier :
   ```bash
   git init && git add . && git commit -m "Lancelot cloud"
   git branch -M main
   git remote add origin https://github.com/<vous>/lancelot-cloud.git
   git push -u origin main
   ```
2. **Vercel** : sur vercel.com, connectez-vous avec GitHub → *Add New… → Project* → importez `lancelot-cloud` → *Deploy* (aucun réglage à changer).
3. **Base de données** : dans le projet Vercel, onglet *Storage* → *Create Database* → **Upstash for Redis** (offre gratuite) → région la plus proche (Francfort) → *Connect* au projet. Vercel ajoute automatiquement `KV_REST_API_URL` et `KV_REST_API_TOKEN`.
4. **Redéployez** : onglet *Deployments* → *…* sur le dernier → *Redeploy* (pour que les variables soient prises en compte).
5. **Vérifiez** : ouvrez `https://<votre-projet>.vercel.app/api/health` dans un navigateur. La page doit afficher `{"ok":true,"game":"lancelot",…}`. Si elle affiche « Base de données non configurée », refaites l'étape 4.
6. **Branchez le jeu** : dans le dossier du jeu, ouvrez `config.json` (à côté de `Lancelot.exe`) et mettez votre adresse :
   ```json
   { "apiUrl": "https://votre-projet.vercel.app" }
   ```
   Re-zippez le dossier et distribuez-le : vos joueurs n'ont plus rien à configurer.

Chaque `git push` sur `main` redéploie automatiquement l'API.

## Administration

Récupérez les variables de la base : Vercel → *Storage* → votre base → *.env.local* → copiez dans un fichier `.env.local` à la racine de ce dossier (il est ignoré par git). Puis :

```bash
node admin.js list                      # joueurs, niveaux, refus anti-triche
node admin.js stats                     # comptes, saison, boss mondial
node admin.js show <pseudo>
node admin.js ban|unban|unflag <pseudo>
node admin.js reset-password <pseudo> <nouveau-mdp>
node admin.js give-gems <pseudo> <n> [message]
node admin.js why <pseudo>             # raison d'un refus / d'un compte masqué
node admin.js mute|unmute <pseudo>     # chat
node admin.js chat-clear
node admin.js delete <pseudo>
```

## Limites des offres gratuites

| Service | Limite | Conséquence pour Lancelot |
|---|---|---|
| Vercel Hobby | Usage **non commercial** uniquement ; 100 Go de bande passante/mois | Parfait pour un jeu entre amis ou un projet d'école. Pas de vente ni de pub. |
| Upstash Redis Free | ~500 000 commandes/mois, 256 Mo | Une synchro coûte ~13 commandes. Le jeu synchronise toutes les 5 min quand on joue, toutes les 20 min quand il tourne seul, et à la fermeture. Cela fait environ **100 heures de jeu cumulées par jour** pour l'ensemble des joueurs. Au-delà, Upstash bloque jusqu'au mois suivant ou passe en paiement à l'usage si vous l'activez. |

Les quotas exacts sont affichés dans le tableau de bord Upstash (onglet *Usage*).

## Fonctions en ligne (v1.1)

- Profils publics (avatar, cadre, insigne, titre, devise) : le serveur ne garde que les cosmétiques réellement débloqués par la sauvegarde.
- Amis : demandes, statut en ligne, cadeau quotidien (2 gemmes + 10 min d'or) livré dans les récompenses. 30 amis maximum.
- Chat global : 100 derniers messages, 140 caractères, 1 message / 3 s, filtre de grossièretés, niveau 5 minimum. La lecture ne coûte qu'une commande Redis quand rien n'a changé.
- Classement de la Tour infinie par saison.

## Réglages du serveur (variables d'environnement Vercel)

| Variable | Valeurs | Effet |
|---|---|---|
| `ANTICHEAT` | `light` (défaut), `off`, `strict` | `light` : seuls les objets et statistiques impossibles sont refusés. `off` : aucune vérification. `strict` : vérifie aussi le rythme de progression (trop de faux positifs). |
| `MIN_CLIENT` | `1.2.1` (défaut) | Version minimale du jeu autorisée à envoyer des sauvegardes. |

`/api/health` affiche le mode actif.

## Sécurité

- Mots de passe hachés avec scrypt. Les sessions sont stockées sous forme d'empreinte SHA-256 et expirent après 30 jours.
- Le jeton n'est jamais visible par la page du jeu. Il reste dans le processus principal de l'exe, chiffré par Windows (DPAPI) via `safeStorage`.
- Toute requête de navigateur est refusée (en-tête `Origin`). Les écritures exigent `X-Lancelot-Client`.
- Anti-triche léger : chaque sauvegarde est recalculée par le vrai moteur du jeu. Une progression trop rapide pour le temps écoulé, un objet impossible ou des gemmes non gagnées sont refusés (5 refus : compte signalé et masqué des classements). Dégâts au boss mondial plafonnés côté serveur. Combats d'arène simulés côté serveur.
- Limitation de débit sur l'inscription, la connexion, le mot de passe et les combats.

C'est une validation **légère** : un tricheur déterminé peut toujours fabriquer une sauvegarde plausible, puisque le jeu tourne chez le joueur. L'anti-triche empêche les triches grossières.

## Tests

```bash
npm test     # 35 vérifications contre un émulateur Upstash local (aucun compte nécessaire)
```

## Structure

```
api/index.js      toutes les routes (une seule fonction Vercel)
lib/redis.js      client REST Upstash (pipelines, compteur de commandes)
lib/auth.js       scrypt, jetons, validation des pseudos
lib/game.js       anti-triche : rejoue la sauvegarde avec le moteur du jeu
lib/arena.js      simulation des duels + Elo
game/             data.js et engine.js du jeu (copiés à chaque build)
admin.js          administration en ligne de commande
test/             émulateur Upstash + tests de l'API
```
