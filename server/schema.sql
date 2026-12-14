CREATE DATABASE IF NOT EXISTS arise;
USE arise;

CREATE TABLE IF NOT EXISTS players (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(30) NOT NULL UNIQUE,
  email VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  age INT,
  sex ENUM('male','female'),
  height_cm DECIMAL(5,1),
  weight_kg DECIMAL(5,1),
  activity_level ENUM('sedentary','light','moderate','active','very_active'),
  goal ENUM('bulk','cut','recomp'),
  region VARCHAR(60),
  experience ENUM('beginner','intermediate','advanced'),
  days_per_week TINYINT,
  split_plan VARCHAR(120),
  tdee INT,
  calorie_target INT,
  protein_g INT,
  carbs_g INT,
  fat_g INT,
  level INT NOT NULL DEFAULT 1,
  xp INT NOT NULL DEFAULT 0,
  streak INT NOT NULL DEFAULT 0,
  last_workout_date DATE NULL,
  onboarded TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_region (region)
);

CREATE TABLE IF NOT EXISTS workout_sessions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  player_id INT NOT NULL,
  day_type VARCHAR(20) NOT NULL,
  session_date DATE NOT NULL,
  xp_earned INT NOT NULL DEFAULT 100,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
  INDEX idx_player_date (player_id, session_date)
);

-- For later (workout logger)
CREATE TABLE IF NOT EXISTS quests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  day_type VARCHAR(20) NOT NULL,
  exercise_name VARCHAR(80) NOT NULL,
  target_sets INT NOT NULL,
  target_reps INT NOT NULL,
  order_index INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  player_id INT NOT NULL,
  quest_id INT NULL,
  exercise_name VARCHAR(80) NOT NULL,
  set_number INT NOT NULL,
  reps INT NOT NULL,
  weight_kg DECIMAL(6,2) NOT NULL,
  session_date DATE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
  FOREIGN KEY (quest_id) REFERENCES quests(id) ON DELETE SET NULL
);