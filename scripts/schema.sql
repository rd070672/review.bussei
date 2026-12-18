PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS papers (
    id INTEGER PRIMARY KEY,
    arxiv_id TEXT UNIQUE,
    doi TEXT UNIQUE COLLATE NOCASE,
    external_id TEXT UNIQUE,
    title TEXT NOT NULL,
    authors_json TEXT,
    journal TEXT,
    abstract TEXT,
    submitted_at TEXT,
    category TEXT,
    summary_ja TEXT,
    model TEXT,
    CHECK(arxiv_id IS NOT NULL OR doi IS NOT NULL OR external_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS sources (
    path TEXT PRIMARY KEY, sha256 TEXT NOT NULL, headers_json TEXT NOT NULL,
    record_count INTEGER NOT NULL, imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS mentions (
    source TEXT NOT NULL REFERENCES sources(path),
    row_no INTEGER NOT NULL,
    paper_id INTEGER REFERENCES papers(id),
    reported_on TEXT, topic TEXT, role TEXT, first_author TEXT, category TEXT,
    original_id TEXT, title TEXT, raw_json TEXT NOT NULL, note TEXT,
    PRIMARY KEY (source, row_no)
);
CREATE INDEX IF NOT EXISTS by_paper ON mentions(paper_id);
CREATE VIEW IF NOT EXISTS needs_review AS
    SELECT source, row_no, original_id, title, note FROM mentions
    WHERE paper_id IS NULL;
CREATE TABLE IF NOT EXISTS articles (
    path TEXT PRIMARY KEY, title TEXT NOT NULL, article_date TEXT NOT NULL,
    git_sha TEXT, status TEXT NOT NULL CHECK(status IN ('existing','prepared','committed','pushed','published'))
);
CREATE TABLE IF NOT EXISTS article_papers (
    article TEXT NOT NULL REFERENCES articles(path), paper_id INTEGER NOT NULL REFERENCES papers(id),
    PRIMARY KEY (article, paper_id)
);
CREATE TABLE IF NOT EXISTS runs (
    id INTEGER PRIMARY KEY, started_at TEXT NOT NULL, finished_at TEXT,
    state TEXT NOT NULL, query TEXT NOT NULL, message TEXT, article TEXT REFERENCES articles(path),
    automatic INTEGER CHECK(automatic IN (0,1))
);
CREATE INDEX IF NOT EXISTS successful_queries ON runs(query,state,started_at);
CREATE TABLE IF NOT EXISTS daily_topics (
    day TEXT NOT NULL, slot INTEGER NOT NULL DEFAULT 1 CHECK(slot > 0),
    paper_id INTEGER NOT NULL REFERENCES papers(id),
    title TEXT, slug TEXT, content TEXT,
    PRIMARY KEY (day, slot)
);
CREATE TABLE IF NOT EXISTS daily_features (
    day TEXT NOT NULL, slot INTEGER NOT NULL DEFAULT 1,
    arxiv_id TEXT NOT NULL, svg TEXT NOT NULL, related TEXT NOT NULL, extra_svgs TEXT NOT NULL DEFAULT '[]',
    PRIMARY KEY (day, slot),
    FOREIGN KEY (day, slot) REFERENCES daily_topics(day, slot) ON DELETE CASCADE
);
-- Temporary generation state. Never use an unchecked draft for publication.
CREATE TABLE IF NOT EXISTS daily_drafts (
    day TEXT NOT NULL, slot INTEGER NOT NULL, payload TEXT NOT NULL,
    PRIMARY KEY (day,slot),
    FOREIGN KEY (day,slot) REFERENCES daily_topics(day,slot) ON DELETE CASCADE
);
PRAGMA user_version=2;
