# Gestion du pressing

Application de gestion pour un pressing / laverie : clients, commandes (avec articles issus d'un catalogue), paiements et comptes employés avec rôles.

Le dépôt contient deux projets npm indépendants, sans outillage de workspace pour les relier :

- `server/` — API REST Express + TypeScript, ORM Prisma, base SQLite.
- `client/` — SPA React + TypeScript (Vite), qui appelle l'API via un proxy `/api` en dev.

## Plusieurs laveries

Le propriétaire peut gérer plusieurs laveries depuis la même application. Chaque laverie est un espace étanche : ses clients, ses articles (et donc ses tarifs), ses commandes, son stock, ses dépenses, son journal et ses employés.

| Rôle | Rattachement | Portée |
| --- | --- | --- |
| `ADMIN` (propriétaire) | aucune laverie (`shopId = null`) | toutes les laveries, avec un sélecteur dans le menu latéral |
| `GERANT` | une laverie obligatoire | uniquement sa laverie |
| `CAISSIER` | une laverie obligatoire | uniquement sa laverie |

Concrètement :

- Le sélecteur de laverie en haut du menu latéral choisit la laverie **affichée et alimentée** par toutes les pages. « Toutes les laveries » donne la vue consolidée (lecture seule en pratique : l'API refuse les créations tant qu'aucune laverie n'est choisie).
- Un gérant ou un caissier ne voit pas le sélecteur : l'API le force sur sa laverie, quel que soit l'en-tête envoyé.
- Un même numéro de téléphone client, ou le même numéro de commande `CMD-2026-0001`, peut exister dans deux laveries : les unicités sont par laverie.
- Les reçus et factures PDF impriment le nom de la laverie en tête, pour éviter de mélanger deux documents identiques.
- L'écran **Laveries** (propriétaire uniquement) permet de créer, renommer, fermer et rouvrir une laverie ; l'API refuse de fermer la dernière laverie ouverte.
- L'écran **Employés** permet de choisir la laverie à la création et de réaffecter un employé ensuite.

Techniquement, la laverie active est transmise par l'en-tête `X-Shop-Id` (ou `?shopId=`), et résolue côté serveur dans `server/src/shopScope.ts`. Les migrations ont repris les données existantes d'une installation mono-laverie sur une laverie par défaut (`shop_principal`, nom modifiable via `SHOP_NAME` au seed) : une base existante continue donc de fonctionner sans intervention.

## Recettes produits et caisse

**Recette d'un article** (écran **Articles** → bouton « Recette ») : pour chaque article, on définit les produits consommables du stock (lessive, détachant, housse plastique…) et la quantité consommée par unité traitée. Sur une commande, le bouton « Déduire stock » (propriétaire ou gérant) déduit ces quantités du stock de la laverie en créant une sortie par produit, refuse si le stock est insuffisant ou si la commande a déjà été déduite, puis marque la commande « Stock déduit ». Les recettes sont modifiables par le propriétaire et le gérant uniquement.

**Caisse** (écran **Caisse**) : chaque laverie ouvre et clôture son tiroir-caisse. Les paiements encaissés pendant qu'une caisse est ouverte lui sont rattachés ; à la clôture, l'application compare l'attendu (fond de caisse + espèces encaissées) au montant compté et enregistre l'écart. Les encaissements du jour et l'historique des caisses clôturées (propriétaire et gérant) sont consultables. Un paiement pris hors session reste enregistré et visible dans les encaissements du jour.

Limite assumée : une commande ne peut être déduite du stock qu'une seule fois (le stock n'est pas réintégré si la commande est annulée ou modifiée après déduction ; il faut alors corriger via une entrée de stock).

## Installation

1. Cloner le dépôt puis se placer à sa racine.

2. Configurer le backend :

   ```bash
   cd server
   cp .env.example .env
   npm install
   npm run prisma:migrate
   npm run seed
   ```

   `prisma:migrate` applique le schéma sur une base SQLite locale (créée d'après `DATABASE_URL` dans `.env`), et `seed` crée un compte admin de démonstration (`admin@pressing.local` / `admin123`, **développement uniquement**) ainsi que des articles de démonstration.

3. Configurer le frontend :

   ```bash
   cd client
   npm install
   ```

4. Lancer les deux serveurs de dev (dans deux terminaux séparés) :

   ```bash
   # terminal 1
   cd server
   npm run dev      # API sur http://localhost:4000

   # terminal 2
   cd client
   npm run dev      # SPA sur http://localhost:5173, proxy /api -> :4000
   ```

5. Ouvrir http://localhost:5173 et se connecter avec `admin@pressing.local` / `admin123` (identifiants de **développement** : `npm run seed` ne les crée jamais en production).

## Déploiement

En production, `server` sert directement les fichiers statiques du client (une seule origine, un seul processus, un seul port) — il n'y a donc rien à configurer côté CORS ou cookies cross-origin.

### Générique (n'importe quel hébergeur Node.js)

1. Construire les deux projets :

   ```bash
   cd client && npm install && npm run build   # -> client/dist
   cd ../server && npm install && npm run build # -> server/dist
   ```

2. Sur la machine/le service de production, définir les variables d'environnement (pas de fichier `.env` copié tel quel) :
   - `NODE_ENV=production`
   - `JWT_SECRET` — un secret réel et aléatoire d'au moins 32 caractères ; le serveur refuse de démarrer si c'est encore la valeur d'exemple.
   - `DATABASE_URL` — chemin vers le fichier SQLite, **sur un disque persistant** (beaucoup d'hébergeurs ont un système de fichiers éphémère qui efface la base à chaque redéploiement/redémarrage).
   - `PORT` — port d'écoute (optionnel, 4000 par défaut).
   - `ADMIN_EMAIL` / `ADMIN_PASSWORD` — compte admin initial, créé une seule fois sur une base vide. **Sans ces variables, aucun compte n'est créé en production** : le mot de passe de démonstration n'existe plus. Le compte doit changer son mot de passe à la première connexion.

3. Appliquer les migrations puis démarrer :

   ```bash
   cd server
   npx prisma migrate deploy
   ADMIN_EMAIL=vous@exemple.com ADMIN_PASSWORD='mot-de-passe-long-et-unique' npm run seed
   node dist/index.js
   ```

4. Le cookie de session est marqué `Secure` en production : l'application doit être servie en HTTPS (via le reverse proxy ou l'hébergeur), sinon aucune session ne pourra se maintenir.

### Sur Railway, avec un nom de domaine (recommandé)

Le dépôt contient un `Dockerfile` (multi-stage : build du client, puis build+run du serveur qui sert `client/dist`) et un `railway.json` (builder Docker + healthcheck sur `/api/health`), prêts à l'emploi pour [Railway](https://railway.app).

1. **Pousser le dépôt sur GitHub** (Railway déploie depuis un dépôt Git) :

   ```bash
   git remote add origin https://github.com/<votre-compte>/<nom-du-repo>.git
   git push -u origin master
   ```

2. **Créer un projet Railway** → "Deploy from GitHub repo" → sélectionner ce dépôt. Railway détecte le `Dockerfile` automatiquement.

3. **Ajouter un volume persistant** (obligatoire — SQLite est un fichier) : dans l'onglet "Volumes" du service, créer un volume monté sur `/data`.

4. **Définir les variables d'environnement** du service :
   - `NODE_ENV=production`
   - `JWT_SECRET` — générer un secret aléatoire, ex. `openssl rand -base64 32`
   - `DATABASE_URL=file:/data/prod.db` (doit pointer dans le volume monté à l'étape 3)
   - `ADMIN_EMAIL` et `ADMIN_PASSWORD` — compte admin initial créé au premier démarrage sur une base vide. Choisissez un mot de passe d'au moins 12 caractères ; il devra être changé à la première connexion. Sans ces variables, aucun compte admin n'est créé.

   Railway fournit `PORT` automatiquement — rien à faire de ce côté.

5. **Déployer.** Railway build l'image et démarre le conteneur ; `npx prisma migrate deploy` s'exécute avant `node dist/index.js` (voir le `CMD` du `Dockerfile`), donc la base est migrée automatiquement à chaque déploiement. Le conteneur tourne en utilisateur non privilégié `node` ; le volume `/data` est réaligné sur cet utilisateur au démarrage.

6. **Se connecter avec le domaine gratuit fourni par Railway** (`<projet>.up.railway.app`, HTTPS déjà actif) pour vérifier que tout fonctionne avant de brancher un domaine personnalisé.

7. **Acheter un nom de domaine** chez un registrar (Cloudflare Registrar, Namecheap, OVH, etc. — quelques euros/an). C'est un achat que vous devez faire vous-même.

8. **Brancher le domaine sur Railway** : dans l'onglet "Settings" → "Networking" du service, "Custom Domain", entrer le domaine acheté. Railway indique un enregistrement DNS (`CNAME`, ou `A`+`TXT`) à créer chez votre registrar. Une fois le DNS propagé (de quelques minutes à quelques heures), Railway émet automatiquement un certificat HTTPS pour ce domaine.

9. Se connecter à `https://<votre-domaine>` avec `ADMIN_EMAIL` / `ADMIN_PASSWORD`. L'application impose immédiatement le choix d'un mot de passe personnel avant d'accéder aux données.

### Frontend sur Vercel, API sur Railway

Vercel ne peut pas héberger l'API telle quelle : une fonction serverless n'a pas de disque inscriptible permanent, alors que `DATABASE_URL` pointe vers un fichier SQLite. Un déploiement « tout Vercel » perdrait les données à chaque invocation. La répartition supportée est donc **SPA statique sur Vercel + API Express sur Railway**, avec une réécriture `/api/*` faite par Vercel côté serveur (`vercel.json`) :

```
navigateur ──HTTPS──> pressingci.vercel.app ──/api/*──> <api>.up.railway.app
                      (fichiers statiques)              (Express + SQLite + volume)
```

Le navigateur ne voit qu'une seule origine, donc le cookie `__Host-pressing_session`, l'absence de CORS et `SameSite=Lax` fonctionnent exactement comme en déploiement monolithique.

1. **Déployer d'abord l'API** en suivant la section Railway ci-dessus, et noter son domaine (`https://<projet>.up.railway.app`).
2. **Renseigner ce domaine dans `vercel.json`**, à la place de `https://api-a-remplacer.up.railway.app` (il n'y a pas de variable d'environnement dans une destination de réécriture Vercel : la valeur est écrite en dur dans le fichier).
3. **Déployer** le client :

   ```bash
   npx vercel --prod
   ```

   Le projet Vercel est configuré en `vercel.json` : `npm --prefix client ci`, `npm --prefix client run build`, sortie `client/dist`, repli SPA vers `index.html` pour les routes React Router, et en-têtes de sécurité (CSP identique à celle de `helmet`, HSTS, `X-Frame-Options: DENY`) puisque Vercel sert le HTML et non plus Express.
4. **Mettre à jour le HTTPS de l'API** : ajouter `TRUST_PROXY=1` côté Railway (déjà la valeur par défaut en production) pour que le cookie `Secure` et le rate-limit voient le bon protocole. Si le rate-limit global regroupe tous les visiteurs derrière une même IP, augmenter `TRUST_PROXY` d'un cran (Vercel ajoute un saut dans `X-Forwarded-For`).

Voir [CLAUDE.md](CLAUDE.md) pour le détail de l'architecture, des commandes disponibles et des conventions du projet.
