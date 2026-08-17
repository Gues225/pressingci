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

Voir [CLAUDE.md](CLAUDE.md) pour le détail de l'architecture, des commandes disponibles et des conventions du projet.
