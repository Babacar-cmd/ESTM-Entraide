-- ESTM Entraide — Schéma MySQL 8.0 propre et prêt à l'emploi
-- Charset recommandé : utf8mb4_unicode_ci

CREATE DATABASE IF NOT EXISTS `estm_entraide`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `estm_entraide`;

CREATE TABLE IF NOT EXISTS `filieres` (
  `code` VARCHAR(16) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `sort` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `promotions` (
  `code` VARCHAR(32) NOT NULL,
  `level` VARCHAR(16) NOT NULL,
  `filiere` VARCHAR(16) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `logo` VARCHAR(255) NOT NULL DEFAULT '',
  `sort` INT NOT NULL DEFAULT 0,
  `max_students` INT NOT NULL DEFAULT 0,
  `allowed_emails_json` LONGTEXT NULL,
  PRIMARY KEY (`code`),
  KEY `idx_promo_level` (`level`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `classes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `promo` VARCHAR(32) NOT NULL,
  `name` VARCHAR(16) NOT NULL,
  `sort` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_classes_promo` (`promo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(120) NOT NULL,
  `canonical_email` VARCHAR(120) NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('admin','manager','staff','student') NOT NULL DEFAULT 'student',
  `bio` VARCHAR(500) NOT NULL DEFAULT '',
  `klass` VARCHAR(16) NOT NULL DEFAULT '',
  `level` VARCHAR(32) NOT NULL DEFAULT '',
  `filiere` VARCHAR(16) NOT NULL DEFAULT '',
  `status` ENUM('active','suspended','banned','graduated') NOT NULL DEFAULT 'active',
  `status_reason` VARCHAR(255) NOT NULL DEFAULT '',
  `status_until` BIGINT NOT NULL DEFAULT 0,
  `must_change_password` TINYINT(1) NOT NULL DEFAULT 0,
  `journal_poster` TINYINT(1) NOT NULL DEFAULT 0,
  `staff_role` ENUM('','accueil','communication') NOT NULL DEFAULT '',
  `staff_ok` TINYINT(1) NOT NULL DEFAULT 1,
  `pending_approval` TINYINT(1) NOT NULL DEFAULT 0,
  `min_session_ts` BIGINT NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  `last_login` BIGINT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_users_email` (`email`),
  UNIQUE KEY `uniq_users_canon` (`canonical_email`),
  KEY `idx_users_level` (`level`),
  KEY `idx_users_role_status` (`role`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `subjects` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(100) NOT NULL,
  `description` VARCHAR(255) NOT NULL DEFAULT '',
  `hue` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `sort` INT NOT NULL DEFAULT 0,
  `level` VARCHAR(32) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_subjects_level` (`level`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_subjects` (
  `user_id` INT UNSIGNED NOT NULL,
  `subject_id` INT UNSIGNED NOT NULL,
  `kind` ENUM('need','help') NOT NULL,
  PRIMARY KEY (`user_id`, `subject_id`, `kind`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `posts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `type` ENUM('question','discussion','resource') NOT NULL DEFAULT 'question',
  `subject_id` INT UNSIGNED NULL,
  `title` VARCHAR(200) NOT NULL,
  `body` MEDIUMTEXT NOT NULL,
  `url` VARCHAR(500) NOT NULL DEFAULT '',
  `solved` TINYINT(1) NOT NULL DEFAULT 0,
  `accepted_reply_id` INT UNSIGNED NULL,
  `pinned` TINYINT(1) NOT NULL DEFAULT 0,
  `level` VARCHAR(32) NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_posts_level_type` (`level`, `type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `replies` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `post_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `body` MEDIUMTEXT NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_replies_post` (`post_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `likes` (
  `user_id` INT UNSIGNED NOT NULL,
  `target_type` VARCHAR(24) NOT NULL,
  `target_id` INT UNSIGNED NOT NULL,
  PRIMARY KEY (`user_id`, `target_type`, `target_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `workgroups` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(120) NOT NULL,
  `subject_id` INT UNSIGNED NULL,
  `goal` VARCHAR(500) NOT NULL DEFAULT '',
  `deadline` VARCHAR(40) NOT NULL DEFAULT '',
  `teams_url` VARCHAR(500) NOT NULL DEFAULT '',
  `owner_id` INT UNSIGNED NOT NULL,
  `level` VARCHAR(32) NOT NULL,
  `visibility` ENUM('open','private') NOT NULL DEFAULT 'open',
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_workgroups_level` (`level`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `group_members` (
  `group_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `joined_at` BIGINT NOT NULL,
  PRIMARY KEY (`group_id`, `user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `group_invites` (
  `group_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `invited_by` INT UNSIGNED NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`group_id`, `user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tasks` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `group_id` INT UNSIGNED NOT NULL,
  `text` VARCHAR(255) NOT NULL,
  `done` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_tasks_group` (`group_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `messages` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `scope` VARCHAR(64) NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `body` TEXT NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_messages_scope` (`scope`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `shop_items` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `title` VARCHAR(140) NOT NULL,
  `body` TEXT NOT NULL,
  `price` VARCHAR(60) NOT NULL DEFAULT '',
  `whatsapp` VARCHAR(32) NOT NULL DEFAULT '',
  `created_at` BIGINT NOT NULL,
  `expires_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `shop_likes` (
  `item_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  PRIMARY KEY (`item_id`, `user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `journal_posts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(200) NOT NULL,
  `category` ENUM('annonce','actualite','associative','estudiantine') NOT NULL DEFAULT 'actualite',
  `body` MEDIUMTEXT NOT NULL,
  `created_at` BIGINT NOT NULL,
  `author_id` INT UNSIGNED NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `figures` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(100) NOT NULL,
  `role` VARCHAR(120) NOT NULL DEFAULT '',
  `category` ENUM('prof','admin','alumni') NOT NULL DEFAULT 'prof',
  `quote` TEXT NOT NULL,
  `created_at` BIGINT NOT NULL,
  `author_id` INT UNSIGNED NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vote_elections` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(200) NOT NULL,
  `status` ENUM('draft','open','closed') NOT NULL DEFAULT 'draft',
  `proclaimed` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  `opened_at` BIGINT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vote_candidates` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `election_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `klass` VARCHAR(32) NOT NULL DEFAULT '',
  `slogan` VARCHAR(255) NOT NULL DEFAULT '',
  `program` MEDIUMTEXT NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vote_voters` (
  `election_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `voted_at` BIGINT NOT NULL,
  PRIMARY KEY (`election_id`, `user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vote_ballots` (
  `token` VARCHAR(64) NOT NULL,
  `election_id` INT UNSIGNED NOT NULL,
  `candidate_id` INT UNSIGNED NOT NULL,
  PRIMARY KEY (`token`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `guichet_threads` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `desk` ENUM('accueil','communication') NOT NULL,
  `subject` VARCHAR(200) NOT NULL,
  `status` ENUM('open','progress','done') NOT NULL DEFAULT 'open',
  `last_from` ENUM('student','staff') NOT NULL DEFAULT 'student',
  `created_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `guichet_msgs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `thread_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `from_staff` TINYINT(1) NOT NULL DEFAULT 0,
  `body` TEXT NOT NULL,
  `created_at` BIGINT NOT NULL,
  `edited_at` BIGINT NOT NULL DEFAULT 0,
  `cancelled_at` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `guichet_faq` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `desk` ENUM('accueil','communication') NOT NULL,
  `question` VARCHAR(255) NOT NULL,
  `answer` TEXT NOT NULL,
  `author_id` INT UNSIGNED NOT NULL,
  `created_at` BIGINT NOT NULL,
  `edited_at` BIGINT NOT NULL DEFAULT 0,
  `deleted_at` BIGINT NOT NULL DEFAULT 0,
  `deleted_by` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sugg_msgs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `from_admin` TINYINT(1) NOT NULL DEFAULT 0,
  `body` TEXT NOT NULL,
  `created_at` BIGINT NOT NULL,
  `seen` TINYINT(1) NOT NULL DEFAULT 0,
  `cancelled_at` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `events` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(160) NOT NULL,
  `place` VARCHAR(160) NOT NULL DEFAULT '',
  `note` TEXT NOT NULL,
  `starts_at` BIGINT NOT NULL,
  `author_id` INT UNSIGNED NOT NULL,
  `reminded` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `team_tasks` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(180) NOT NULL,
  `note` TEXT NOT NULL,
  `assignee_id` INT UNSIGNED NOT NULL,
  `due` VARCHAR(32) NOT NULL DEFAULT '',
  `status` ENUM('todo','doing','done') NOT NULL DEFAULT 'todo',
  `author_id` INT UNSIGNED NOT NULL,
  `created_at` BIGINT NOT NULL,
  `done_at` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notifications` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `kind` VARCHAR(32) NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `body` VARCHAR(500) NOT NULL DEFAULT '',
  `url` VARCHAR(255) NOT NULL DEFAULT '',
  `created_at` BIGINT NOT NULL,
  `read_at` BIGINT NOT NULL DEFAULT 0,
  `n` INT NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  KEY `idx_notif_user_read` (`user_id`, `read_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `password_resets` (
  `user_id` INT UNSIGNED NOT NULL,
  `code_hash` VARCHAR(128) NOT NULL,
  `code_plain` VARCHAR(16) NOT NULL,
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  `expires_at` BIGINT NOT NULL,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `email_verifications` (
  `email` VARCHAR(120) NOT NULL,
  `code_hash` VARCHAR(128) NOT NULL,
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `send_count` INT NOT NULL DEFAULT 1,
  `created_at` BIGINT NOT NULL,
  `last_sent_at` BIGINT NOT NULL,
  `expires_at` BIGINT NOT NULL,
  PRIMARY KEY (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `security_log` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ts` BIGINT NOT NULL,
  `ip` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(64) NOT NULL,
  `detail` VARCHAR(500) NOT NULL,
  `user_id` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `audit_log` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `actor_id` INT UNSIGNED NOT NULL,
  `actor_name` VARCHAR(80) NOT NULL,
  `promo` VARCHAR(32) NOT NULL,
  `action` VARCHAR(64) NOT NULL,
  `detail` VARCHAR(500) NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `settings` (
  `k` VARCHAR(64) NOT NULL,
  `v` TEXT NOT NULL,
  PRIMARY KEY (`k`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `files` (
  `id` VARCHAR(64) NOT NULL,
  `owner_type` VARCHAR(24) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(200) NOT NULL,
  `ext` VARCHAR(16) NOT NULL,
  `mime` VARCHAR(120) NOT NULL,
  `kind` ENUM('image','video','doc') NOT NULL,
  `size` INT UNSIGNED NOT NULL,
  `data_base64` LONGTEXT NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
