# Gestion du pressing

Application de gestion pour un pressing / laverie : clients, commandes (avec articles issus d'un catalogue), paiements et comptes employés avec rôles.

Le dépôt contient deux projets npm indépendants, sans outillage de workspace pour les relier :

- `server/` — API REST Express + TypeScript, ORM Prisma, base SQLite.
- `client/` — SPA React + TypeScript (Vite), qui appelle l'API via un proxy `/api` en dev.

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

   `prisma:migrate` applique le schéma sur une base SQLite locale (créée d'après `DATABASE_URL` dans `.env`), et `seed` crée un compte admin (`admin@pressing.local` / `admin123`) ainsi que des articles de démonstration.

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

5. Ouvrir http://localhost:5173 et se connecter avec `admin@pressing.local` / `admin123`.

## Déploiement

En production, `server` sert directement les fichiers statiques du client (une seule origine, un seul processus, un seul port) — il n'y a donc rien à configurer côté CORS ou cookies cross-origin.

1. Construire les deux projets :

   ```bash
   cd client && npm install && npm run build   # -> client/dist
   cd ../server && npm install && npm run build # -> server/dist
   ```

2. Sur la machine/le service de production, définir les variables d'environnement (pas de fichier `.env` copié tel quel) :
   - `NODE_ENV=production`
   - `JWT_SECRET` — un secret réel et aléatoire ; le serveur refuse de démarrer si c'est encore la valeur d'exemple.
   - `DATABASE_URL` — chemin vers le fichier SQLite, **sur un disque persistant** (beaucoup d'hébergeurs ont un système de fichiers éphémère qui efface la base à chaque redéploiement/redémarrage).
   - `PORT` — port d'écoute (optionnel, 4000 par défaut).

3. Appliquer les migrations puis démarrer :

   ```bash
   cd server
   npx prisma migrate deploy
   node dist/index.js
   ```

4. Le cookie de session est marqué `Secure` en production : l'application doit être servie en HTTPS (via le reverse proxy ou l'hébergeur), sinon aucune session ne pourra se maintenir.

Voir [CLAUDE.md](CLAUDE.md) pour le détail de l'architecture, des commandes disponibles et des conventions du projet.
