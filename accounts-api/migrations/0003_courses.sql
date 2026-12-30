-- Pre-existing assignments remain in the original physics course.
CREATE TABLE IF NOT EXISTS assignment_details (
    assignment_id TEXT PRIMARY KEY REFERENCES assignments(id) ON DELETE CASCADE,
    course TEXT NOT NULL,
    image_count INTEGER NOT NULL DEFAULT 0 CHECK (image_count BETWEEN 0 AND 10),
    task_count INTEGER NOT NULL CHECK (task_count BETWEEN 1 AND 100)
);
