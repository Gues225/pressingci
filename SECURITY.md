# Politique de sécurité

## Signaler une vulnérabilité

Merci de **ne pas ouvrir d'issue publique** pour un problème de sécurité.
Écrivez à l'adresse de contact du mainteneur du dépôt (ou utilisez l'onglet
*Security → Report a vulnerability* de GitHub, qui ouvre un canal privé) avec :

- la version / le commit concerné,
- les étapes de reproduction,
- l'impact estimé,
- une preuve de concept si vous en avez une.

Vous recevrez un accusé de réception sous 72 h ouvrées. Une fois le correctif
publié, la vulnérabilité peut être divulguée publiquement.

## Périmètre

Ce dépôt est une application de gestion de pressing : authentification des
employés, données clients, commandes, paiements, dépenses et stock.

Sont considérés comme dans le périmètre :

- le code de `server/src` et `client/src`,
- les migrations Prisma (`server/prisma`),
- le `Dockerfile` et la configuration de déploiement,
- les workflows CI.

Hors périmètre : les dépendances tierces déjà couvertes par un avis public
(signalez plutôt l'avis upstream), l'instance de démonstration si elle existe,
et les attaques nécessitant un accès physique au serveur.

## Mesures en place

- Mots de passe hachés avec bcrypt (coût 10), jamais renvoyés par l'API.
- Sessions en cookie `httpOnly`, `SameSite=Lax`, `Secure` en production,
  préfixe `__Host-` en production ; chaque requête revérifie la session en base
  (révocation immédiate à la déconnexion, à la désactivation ou au reset).
- Verrouillage de compte après 5 échecs (15 min) + limitation de débit sur le
  login, et limiteur global sur `/api`.
- Changement de mot de passe obligatoire pour tout compte créé par
  l'administrateur ou amorcé au déploiement.
- Entrées validées avec zod ; accès aux données via Prisma (pas de SQL brut).
- En-têtes de sécurité via helmet (CSP, HSTS en production, `X-Frame-Options`).
- Aucun identifiant par défaut en production : le compte admin initial exige
  `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
- Exports CSV protégés contre l'injection de formules (CWE-1236).
- `npm audit --audit-level=high` en CI + Dependabot sur les deux projets.
- Conteneur exécuté en utilisateur non privilégié.

## Bonnes pratiques pour les déployeurs

1. `JWT_SECRET` : 32 caractères aléatoires minimum (`openssl rand -base64 32`).
2. Toujours servir l'application en HTTPS.
3. Sauvegarder régulièrement le fichier SQLite (volume `/data`).
4. Ne pas exposer l'API sans le reverse proxy prévu : `TRUST_PROXY` décrit le
   nombre de sauts à faire confiance.
