# Gestion du pressing

Application de gestion pour un pressing / laverie : clients, commandes (avec articles issus d'un catalogue), paiements et comptes employés avec rôles.

Le dépôt contient deux projets npm indépendants, sans outillage de workspace pour les relier :

- `server/` — API REST Express + TypeScript, ORM Prisma, base SQLite en développement et Turso/libSQL en production sur Vercel.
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

## Installation (développement)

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

## Déploiement (Vercel + Turso)

Le déploiement de production est **entièrement sur Vercel**. Les trois couches vivent dans le même projet Vercel :

```
navigateur ──HTTPS──> pressingci.vercel.app
                       ├─ /              SPA React (fichiers statiques client/dist)
                       └─ /api/*         Function Vercel (Express via serverless-http)
                                           └─ Prisma + adaptateur libSQL ──> Turso
```

Le navigateur ne voit qu'une seule origine : le cookie de session `__Host-pressing_session`, l'absence de CORS et `SameSite=Lax` fonctionnent comme en développement.

Une fonction Vercel n'a pas de disque inscriptible persistant : **SQLite local est réservé au développement**. En production, `TURSO_DATABASE_URL` active l'adaptateur `@prisma/adapter-libsql`, qui parle à Turso en HTTP. Au premier démarrage à froid, la fonction crée le schéma et les données initiales de façon idempotente (`server/src/bootstrap.ts`) : il n'y a donc **aucune commande `prisma migrate deploy` à lancer en production**, et aucun compte de démonstration n'est créé.

### Mise en place

1. **Créer la base Turso** et l'ajouter au projet Vercel via le marketplace (ou créer la base dans le dashboard Turso, puis copier `TURSO_DATABASE_URL` et `TURSO_AUTH_TOKEN` dans les variables d'environnement Vercel).

2. **Configurer les variables d'environnement** du projet Vercel (`Settings` → `Environment Variables`) :

   | Variable | Valeur |
   | --- | --- |
   | `TURSO_DATABASE_URL` | `libsql://<votre-base>.turso.io` (fournie par le marketplace) |
   | `TURSO_AUTH_TOKEN` | jeton d'accès à la base (fourni par le marketplace) |
   | `JWT_SECRET` | secret aléatoire d'au moins 32 caractères, ex. `openssl rand -base64 32` |
   | `ADMIN_EMAIL` | email du compte propriétaire initial |
   | `ADMIN_PASSWORD` | mot de passe d'au moins 12 caractères, changé à la première connexion |
   | `SHOP_NAME` | *(optionnel)* nom de la laverie créée sur une base vide |

   Ne jamais mettre `dev-only-change-this-secret` ni le mot de passe de démonstration en production : le serveur refuse de démarrer avec le secret d'exemple, et le seed ne crée aucun compte de démonstration en production.

3. **Laisser `rootDirectory` vide** dans la configuration du projet Vercel : la configuration `vercel.json` est à la **racine** du dépôt. Le projet doit déployer depuis la racine, pas depuis `client/`.

4. **Déployer** (depuis la racine du dépôt) :

   ```bash
   npm install
   npx vercel --prod
   ```

   `vercel.json` définit l'installation des trois `package.json`, le build du client puis du serveur, la sortie statique `client/dist`, le repli SPA vers `index.html` pour les routes React Router, la fonction `api/[...path].ts` pour `/api/*`, et les en-têtes de sécurité (CSP, HSTS, `X-Frame-Options: DENY`).

5. **Vérifier** `https://pressingci.vercel.app/api/health`, puis se connecter avec `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Le mot de passe initial est marqué « à changer » : l'application impose le choix d'un mot de passe personnel avant tout accès aux données.

### Évolution du schéma

Prisma Migrate ne pilote pas une URL `libsql://` via le driver adapter. Pour un changement de schéma :

```bash
cd server
npm run db:generate:schema
```

Cette commande régénère `server/src/tursoSchema.ts` depuis `prisma/schema.prisma` avec `prisma migrate diff --from-empty --to-schema-datamodel` et rend les `CREATE TABLE` / `CREATE INDEX` idempotents. Pour un changement sur une table **déjà existante** (nouvelle colonne, etc.), ajouter l'`ALTER TABLE ... ADD COLUMN` idempotent correspondant dans ce fichier, puis redéployer. Le script de génération est documenté dans `server/scripts/generate-turso-schema.mjs`.

Voir [CLAUDE.md](CLAUDE.md) pour le détail de l'architecture, des commandes disponibles et des conventions du projet.
