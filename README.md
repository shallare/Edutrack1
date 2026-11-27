# EduTrack

Application React connectée à Supabase (PostgreSQL, Auth et Storage). Le frontend ne dépend plus de l’API Laravel : les opérations applicatives passent par la fonction Supabase `api`, et les connexions utilisent Supabase Auth.

## Démarrage

1. Crée un projet sur [Supabase](https://supabase.com/dashboard).
2. Dans **SQL Editor**, exécute les migrations SQL du dossier `supabase/migrations/` dans l’ordre des noms de fichiers.
3. Dans les paramètres **Authentication > URL Configuration**, ajoute l’URL locale de l’application aux URL autorisées. Active la confirmation d’adresse e-mail et configure les modèles de confirmation et de récupération de mot de passe pour envoyer `{{ .Token }}` (code à 6 chiffres).
4. Copie `.env.example` vers `.env.local`, puis renseigne :

   ```env
   REACT_APP_SUPABASE_URL=https://<project-ref>.supabase.co
   REACT_APP_SUPABASE_ANON_KEY=<clé-publique-anon>
   ```

   La clé `anon` est publique et peut être incluse dans l’application grâce aux politiques RLS. **Ne place jamais la clé `service_role` dans une variable `REACT_APP_*` ni dans le code client.**
5. Installe les dépendances et démarre React :

   ```bash
   npm install
   npm start
   ```

6. Installe la [Supabase CLI](https://supabase.com/docs/guides/cli), connecte le projet puis déploie la fonction (la configuration désactive la vérification JWT intégrée : la fonction vérifie elle-même le jeton Supabase de chaque utilisateur) :

   ```bash
   supabase login
   supabase link --project-ref <project-ref>
   supabase functions deploy api
   ```

   La clé `service_role` est utilisée uniquement dans l’environnement serveur de Supabase pour les opérations d’administration, après vérification du rôle.
   Pour activer MAHOU, ajoute `GROQ_API_KEY` dans **Project Settings > Edge Functions > Secrets** avec une nouvelle clé Groq, puis redéploie `api`. Ne mets jamais cette clé dans `.env`, une variable `REACT_APP_*` ou le frontend.

La première création de compte ne crée pas d’administrateur. Après l’inscription de ton compte, attribue le rôle administrateur depuis le SQL Editor :

```sql
update public.utilisateurs
set role = 'admin', est_valide = true
where email = 'ton-adresse@example.com';
```

Le compte doit être vérifié par e-mail avant de pouvoir se connecter.

## Données et sécurité

- Le schéma PostgreSQL et les politiques Row Level Security (RLS) se trouvent dans `supabase/migrations/`.
- `edutrack.sql` est un ancien export phpMyAdmin/MariaDB, **pas** un script PostgreSQL : les identifiants s’écrivent avec des guillemets doubles (`"cache"`, `"key"`), tandis que les valeurs texte gardent des apostrophes simples (`'SIL3'`). Le dump utilise des accents graves et contient aussi `AUTO_INCREMENT`, `ENGINE=InnoDB`, des `ENUM` et des formes d’`ALTER TABLE` incompatibles avec Supabase. Ne le lance pas dans le SQL Editor. Le schéma PostgreSQL de l’application est déjà défini par `supabase/migrations/20261126000000_initial_schema.sql`.
- Les fonctions d’administration, de présence QR, d’évaluation anonyme et de partage sont définies dans cette migration ou dans `supabase/functions/api/index.ts`.
- Les illustrations utilisent le bucket Storage public `illustrations`. Les documents PDF et DOCX des cours sont stockés dans le bucket privé `course-documents` ; l’API vérifie la propriété du cours et ne fournit que des URL signées de courte durée.
- MAHOU transmet à Groq le texte du cours ou du document sélectionné ainsi que les messages récents afin de générer ses réponses. L’extraction du texte est limitée dans le navigateur ; les documents restent dans le stockage privé Supabase.
- Les données de l’ancienne base ne sont pas automatiquement transférées. Ne supprime pas l’ancienne base avant d’avoir importé et vérifié les données. Les mots de passe Laravel ne sont pas transférés par l’application : les comptes existants devront être rattachés à des utilisateurs Supabase Auth et leurs propriétaires devront définir un nouveau mot de passe.

## Backend PHP historique

Les fichiers Laravel et `edutrack.sql` sont conservés temporairement comme référence pour le transfert des données. Ils ne sont plus utilisés par le frontend. Aucun serveur PHP n’est requis pour lancer l’application une fois le projet Supabase configuré.
