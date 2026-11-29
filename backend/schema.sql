-- SILICORE LAB — Web Eko MySQL 8 / MariaDB Veritabanı Şeması
-- Tüm tablolar utf8mb4_unicode_ci ve yabancı anahtar bütünlüğü ile tanımlanmıştır.

CREATE DATABASE IF NOT EXISTS silicore_lab CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE silicore_lab;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  role ENUM('student', 'instructor', 'admin') NOT NULL DEFAULT 'student',
  institution_name VARCHAR(160) NULL,
  institution_type ENUM('meb_school', 'university', 'individual') NOT NULL DEFAULT 'individual',
  email_verified TINYINT(1) NOT NULL DEFAULT 0,
  verify_token VARCHAR(64) NULL,
  reset_token VARCHAR(64) NULL,
  reset_expires_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_users_role (role)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS projects (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  slug VARCHAR(36) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  description TEXT NULL,
  mcu_type VARCHAR(64) NOT NULL,
  diagram_json LONGTEXT NOT NULL,
  files_json LONGTEXT NOT NULL,
  is_public TINYINT(1) NOT NULL DEFAULT 0,
  forked_from BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_projects_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_projects_public (is_public, updated_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS classrooms (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  instructor_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  join_code VARCHAR(16) NOT NULL UNIQUE,
  license_tier ENUM('meb_free', 'university_dept', 'enterprise') NOT NULL DEFAULT 'meb_free',
  max_students INT UNSIGNED NOT NULL DEFAULT 60,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_classrooms_instructor FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS classroom_members (
  classroom_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (classroom_id, user_id),
  CONSTRAINT fk_cm_class FOREIGN KEY (classroom_id) REFERENCES classrooms(id) ON DELETE CASCADE,
  CONSTRAINT fk_cm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS assignments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  classroom_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(180) NOT NULL,
  instructions_md MEDIUMTEXT NOT NULL,
  starter_diagram_json LONGTEXT NOT NULL,
  starter_files_json LONGTEXT NOT NULL,
  autograder_scenario_json LONGTEXT NOT NULL,
  max_score DECIMAL(6,2) NOT NULL DEFAULT 100.00,
  due_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_assign_class FOREIGN KEY (classroom_id) REFERENCES classrooms(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS submissions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  assignment_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  diagram_json LONGTEXT NOT NULL,
  files_json LONGTEXT NOT NULL,
  autograder_result_json LONGTEXT NOT NULL,
  score DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  passed TINYINT(1) NOT NULL DEFAULT 0,
  submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_assign_student (assignment_id, student_id),
  CONSTRAINT fk_sub_assign FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE,
  CONSTRAINT fk_sub_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS component_sponsors (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  component_type VARCHAR(64) NOT NULL,
  vendor_name VARCHAR(120) NOT NULL,
  part_number VARCHAR(120) NOT NULL,
  datasheet_url VARCHAR(512) NULL,
  purchase_url VARCHAR(512) NULL,
  note_tr VARCHAR(255) NULL,
  note_en VARCHAR(255) NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  impressions BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sponsor_type (component_type, active)
) ENGINE=InnoDB;
