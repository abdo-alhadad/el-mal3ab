-- الملعب: فرق ونتائج (ديمو)
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  home_id INTEGER NOT NULL REFERENCES teams(id),
  away_id INTEGER NOT NULL REFERENCES teams(id),
  home_goals INTEGER NOT NULL,
  away_goals INTEGER NOT NULL,
  played_on TEXT NOT NULL DEFAULT (date('now'))
);

CREATE INDEX IF NOT EXISTS idx_matches_home ON matches (home_id);
CREATE INDEX IF NOT EXISTS idx_matches_away ON matches (away_id);

-- فرق وهمية للعرض
INSERT OR IGNORE INTO teams (id, name) VALUES
  (1, 'صقور الصعيد'),
  (2, 'أسود المدينة'),
  (3, 'نسور الشمال'),
  (4, 'واحة الغرب'),
  (5, 'شباب البحر'),
  (6, 'نخيل الجنوب'),
  (7, 'فرسان الشرق'),
  (8, 'نجوم الوادي');
