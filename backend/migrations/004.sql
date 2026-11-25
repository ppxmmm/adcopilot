CREATE TABLE IF NOT EXISTS timeline_markers (
 projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 time REAL NOT NULL CHECK (time >= 0),
 PRIMARY KEY (projectId, time)
);
