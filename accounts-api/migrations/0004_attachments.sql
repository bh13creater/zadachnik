-- Keep large data URLs out of the worksheet fragment and dashboard queries.
CREATE TABLE IF NOT EXISTS assignment_images (
    assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    task_id INTEGER NOT NULL,
    data_url TEXT NOT NULL CHECK (length(data_url) <= 666691),
    PRIMARY KEY (assignment_id, task_id)
);
