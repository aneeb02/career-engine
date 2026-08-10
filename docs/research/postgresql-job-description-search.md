# PostgreSQL lexical search for job descriptions

- Researched: 2026-08-10
- Documentation baseline: PostgreSQL 18 (`current`)
- Scope: keyword/phrase retrieval and ranking before embeddings
- Sources: PostgreSQL's current primary documentation; repository code is cited
  only when describing HireJourney's existing behavior

PostgreSQL behavior is stated with a direct documentation link beside the
claim. Sections and sentences labeled "recommended", "should", or "sensible"
are HireJourney design recommendations/inferences from those documented
capabilities, not claims made by the PostgreSQL project.

## Executive answer

Yes, a normalized plain-text description is the right input for keyword matching,
but changing HTML to text is not, by itself, the performance fix. A query such as
`description ILIKE '%small phrase%'` cannot use an ordinary B-tree index for the
leading-wildcard pattern, so PostgreSQL generally has to inspect every candidate
document. B-tree pattern scans require a pattern anchored at the start, and
case-insensitive `ILIKE` has even narrower B-tree applicability
([PostgreSQL: B-tree indexes](https://www.postgresql.org/docs/current/indexes-types.html#INDEXES-TYPES-BTREE)).

For HireJourney, the recommended first-stage retrieval design is:

1. Keep the sanitized HTML as the display/audit representation.
2. Derive and store `description_text` during ingestion, using the same
   application-level HTML normalization everywhere.
3. Materialize a weighted `tsvector` from title plus plain description as a
   stored generated column and put a GIN index on it.
4. Turn selected desired-role and skill terms into an intentional `tsquery`,
   retrieve and rank candidates in PostgreSQL, and only then paginate or hand a
   bounded candidate set to later scoring stages.
5. Add a `pg_trgm` GIN/GiST index only when true substring, typo-tolerant, or
   fuzzy matching is a product requirement.

PostgreSQL full-text search (FTS), including the `tsvector` and `tsquery` types,
is built into PostgreSQL; it is not an extension. `pg_trgm` is an additional
supplied extension. PostgreSQL itself describes `LIKE`/`ILIKE` as lacking the
linguistic normalization and ranking needed for document search, while FTS
preprocesses documents into an indexable lexical representation
([PostgreSQL: full-text-search introduction](https://www.postgresql.org/docs/current/textsearch-intro.html)).

## What is slow in the current path

There are two related but distinct full-scan problems:

- A leading-wildcard `ILIKE`, for example `ILIKE '%python backend%'`, is a
  substring test. A normal index on `description` does not turn it into a
  selective lookup.
- HireJourney's current
  [`get_results`](../../backend/app/services/search_service.py) selects every
  `Job`, loads the company relationship, moves every description to Python,
  calls [`keyword_score`](../../backend/app/services/score_service.py) for each
  row, sorts the complete result set in memory, and only then applies
  offset/limit. Its work and data transfer therefore grow with the full job
  inventory, not the page size.

The existing scorer correctly removes markup before tokenizing. The stored
`description` is sanitized semantic HTML, and the scorer calls
[`strip_html`](../../backend/app/sources/base.py) so formatting terms such as
`table` do not become false skill hits. The scalable version of that boundary is
to perform the normalization once at ingestion, persist its result, and index
the resulting search document rather than redoing it for every profile/job pair.

The reported 4–5 seconds should still be measured rather than attributed from
timing alone. Run the exact old and proposed queries with
`EXPLAIN (ANALYZE, BUFFERS)`: `ANALYZE` executes the query and reports actual row
counts and time, while `BUFFERS` shows cache hits and reads
([PostgreSQL: using `EXPLAIN`](https://www.postgresql.org/docs/current/using-explain.html)).
For the old path, expect either a sequential scan or a scan that rejects many
rows after reading them. For the new path, verify a GIN bitmap index scan, rows
returned, heap rechecks, buffer reads, and end-to-end latency at realistic table
size.

## HTML versus normalized text

### Why plain text is the better search source

PostgreSQL's built-in text-search parser identifies token boundaries and token
types; it does not transform the source document. It recognizes a limited
XML-style `tag` token and an `entity` token, but that does not make it a general
HTML renderer or sanitizer
([PostgreSQL: text-search parsers](https://www.postgresql.org/docs/current/textsearch-parsers.html)).
What is ultimately indexed depends on the configuration's dictionary mappings.

Raw HTML is especially unsuitable for trigram search. `pg_trgm` ignores
non-alphanumeric separators when extracting trigrams, which means the
alphanumeric parts of tag names, attributes, URLs, and encoded content can still
contribute searchable trigrams
([PostgreSQL: trigram concepts](https://www.postgresql.org/docs/current/pgtrgm.html#PGTRGM-CONCEPTS)).
That creates irrelevant matches and a larger, noisier index. It can also break
literal phrase matching when markup falls between visible words.

The ingestion-time text derivation should:

- exclude markup and all discarded content such as scripts/styles;
- decode entities;
- preserve meaningful separators for block elements and list items so adjacent
  visible words are not accidentally joined;
- collapse redundant whitespace; and
- use one deterministic normalization implementation for backfills and all ATS
  adapters.

These steps improve match quality, reduce the bytes parsed and indexed, and make
the lexical input reusable for embeddings. They do not make an unindexed
`ILIKE '%...%'` asymptotically faster.

### Do not discard the HTML representation

HireJourney already sanitizes descriptions through
[`sanitize_job_html`](../../backend/app/sources/html_sanitizer.py) and stores only
semantic, inert markup for presentation. Retaining that column avoids losing
headings, lists, links, tables, and emphasis. Add a sibling
`description_text` column rather than changing the meaning of `description`.

The two representations then have clear ownership:

| Representation | Purpose | Produced when |
| --- | --- | --- |
| `description` | Safe rich display and source fidelity | ATS ingestion |
| `description_text` | FTS, trigram fallback, keyword scoring, embedding input | Same ingestion transaction |
| `search_document` (`tsvector`) | Preprocessed lexical retrieval/ranking | Automatically from stored fields |

### Provider-specific source for `description_text`

Use a provider's documented plain-text field when it has one, then run a small,
provider-independent canonicalization pass (line/section boundaries, entity and
Unicode normalization, and redundant whitespace). Only derive text from HTML
when the API does not expose the equivalent visible content. This avoids both
throwing away an authoritative plain representation and assuming that every
provider's "description" field covers every section shown to candidates.

| Provider | Documented API representation | HireJourney ingestion rule |
| --- | --- | --- |
| Greenhouse Job Board API | `GET /v1/boards/{board_token}/jobs?content=true` adds the full post description in `content`. Greenhouse documents HTML authored in its editor as converted to HTML entities; it does not document a parallel plain-text description field. For boards using Default Descriptions, `content` can concatenate a board introduction, the posting, and a board conclusion. | Keep using `content=true` so one list request carries descriptions. Decode/sanitize `content` for display and derive `description_text` locally from the same value. The per-job endpoint is only a missing-content fallback, not the normal text source. Treat repeated board introduction/conclusion text as possible ranking boilerplate. |
| Ashby public Job Posting API | Each `jobs[]` object includes both `descriptionHtml` and `descriptionPlain`; `includeCompensation` controls compensation data, not these description fields. | Store sanitized `descriptionHtml` for display and use `descriptionPlain` directly as the source of `description_text`, followed by canonical whitespace/text normalization. No HTML-stripping script is needed for the main description. |
| Lever Postings API v0 | JSON mode supplies `description` (combined opening/body HTML) and `descriptionPlain` (the same combined opening/body as plain text), plus supplemental `lists` whose `content` is HTML and an optional `additionalPlain` closing section. JSON is selected with `Accept: application/json` or `?mode=json`. | Build `description_text` from `descriptionPlain`, each `lists[].text` label plus visible text extracted from `lists[].content`, and `additionalPlain`. Keep the corresponding `description` + lists + `additional` HTML path for display. Request JSON explicitly; `descriptionPlain` alone can omit supplemental list/closing content. |

Sources: [Greenhouse Job Board API](https://developers.greenhouse.io/job-board.html),
[Ashby Job Postings API](https://developers.ashbyhq.com/docs/public-job-posting-api),
and Lever's official [Postings API documentation](https://github.com/lever/postings-api/blob/master/README.md).

This split applies to ongoing ingestion. Existing rows still need a one-time
database backfill script to derive `description_text` from the sanitized HTML
already stored in `jobs.description`; they do not need one API request per job.
Normal source refreshes can subsequently replace that backfilled approximation
with Ashby's or Lever's provider-supplied plain text. Greenhouse remains a local
HTML-to-text conversion in both paths.

The current adapters already make most of these distinctions:
[`greenhouse.py`](../../backend/app/sources/greenhouse.py) requests
`content=true`, [`ashby.py`](../../backend/app/sources/ashby.py) reads both Ashby
fields, and [`lever.py`](../../backend/app/sources/lever.py) combines Lever's
plain description with list content. A future dual-column ingestion change
should carry both representations through `RawJob` rather than collapsing them
into its current single `description` value. Lever's plain-text assembly should
also append `additionalPlain` to stay aligned with the rich display content.

## Choosing the index by matching semantics

| Need | Operator/index | Fit and limits |
| --- | --- | --- |
| Equality, ranges, sorting, anchored prefix | B-tree | Good for sortable values and, subject to locale/operator-class rules, `LIKE 'foo%'`; not a general solution for `%foo%`, and ordinary alphabetic `ILIKE` is especially constrained. |
| Literal substring or case-insensitive substring | `ILIKE` + `pg_trgm` GIN/GiST | Supports non-left-anchored patterns. Longer patterns yield more trigrams and are more selective; a pattern with no extractable trigrams degrades to a full-index scan. |
| Misspellings or word similarity | `pg_trgm` similarity operators + GIN/GiST | Useful alongside FTS. GiST can efficiently support nearest-neighbor distance ordering with `ORDER BY ... <-> ... LIMIT`; GIN cannot support that formulation efficiently. |
| Natural-language words, morphology, boolean/phrase queries, relevance | `tsvector @@ tsquery` + GIN | Recommended default for job/profile lexical retrieval. Token based, not arbitrary substring matching. Supports dictionaries, stemming, positions, field weights, and ranking. |

The `pg_trgm` operator classes support indexed `LIKE`, `ILIKE`, regular
expressions, equality, and similarity searches without requiring a left-anchored
pattern. The documentation also notes that effectiveness increases with the
number of extractable trigrams and that no-trigram patterns become full-index
scans
([PostgreSQL: `pg_trgm` index support](https://www.postgresql.org/docs/current/pgtrgm.html#PGTRGM-INDEX)).

For full-text search, PostgreSQL supports GIN and GiST but explicitly prefers
GIN. GIN stores each lexeme with a compressed list of matching rows. GiST uses a
lossy signature and can fetch false matches that must be rechecked; a longer
signature trades index size for precision
([PostgreSQL: preferred FTS index types](https://www.postgresql.org/docs/current/textsearch-indexes.html)).

This yields a practical division of labor:

- use FTS for `backend engineer`, `distributed systems`, `developing APIs`, and
  relevance ranking;
- use normalized structured data for canonical technologies and hard filters;
- use trigram search for substrings, spelling suggestions, or deliberately
  fuzzy names; and
- do not create all index types speculatively—each index costs space and write
  work.

## Recommended FTS shape

The following is a design sketch, not a ready-to-run migration. It assumes
`description_text` has first been backfilled and that ingestion writes it for
every new or refreshed job.

```sql
ALTER TABLE jobs
ADD COLUMN search_document tsvector
GENERATED ALWAYS AS (
    setweight(
        to_tsvector('pg_catalog.english', coalesce(title, '')),
        'A'
    ) ||
    setweight(
        to_tsvector('pg_catalog.english', coalesce(description_text, '')),
        'D'
    )
) STORED;

CREATE INDEX CONCURRENTLY jobs_search_document_gin
ON jobs USING GIN (search_document);
```

PostgreSQL documents this stored-generated-column plus GIN pattern directly and
notes two advantages over an expression index: queries do not have to repeat the
indexed expression/configuration, and matching avoids recomputing
`to_tsvector` during row verification. An expression index is simpler and uses
less storage, but the query expression must use the same explicit text-search
configuration as the index
([PostgreSQL: FTS tables and indexes](https://www.postgresql.org/docs/current/textsearch-tables.html#TEXTSEARCH-TABLES-INDEX)).

The explicit `pg_catalog.english` configuration is important. An index
expression must be immutable, and PostgreSQL permits the explicit-configuration
text-search function for an expression index because an omitted configuration
could vary with `default_text_search_config`. More generally, all functions in
an index expression must be immutable
([PostgreSQL: `CREATE INDEX`](https://www.postgresql.org/docs/current/sql-createindex.html)).

A stored generated column is computed when the row is written and maintained on
updates, making it similar to an automatically refreshed materialized view.
Generation expressions can use only immutable functions, cannot contain
subqueries, and can reference only the current row
([PostgreSQL: generated columns](https://www.postgresql.org/docs/current/ddl-generated-columns.html)).
This is another reason to derive `description_text` in the application: the
existing Python HTML sanitizer cannot be called by the generated expression,
and HTML normalization is richer than a trustworthy immutable SQL expression.
Do not mark a mutable or externally dependent custom function `IMMUTABLE` merely
to satisfy the database.

PostgreSQL also documents trigger-maintained `tsvector` columns, but now labels
that method obsolete in favor of stored generated columns
([PostgreSQL: automatic-update triggers](https://www.postgresql.org/docs/current/textsearch-features.html#TEXTSEARCH-UPDATE-TRIGGERS)).
A custom trigger is warranted only if the vector must depend on logic that a
generated expression cannot express.

### Query formulation and ranking

For a free-text search box, `websearch_to_tsquery` is a good interface:

```sql
WITH q AS (
    SELECT websearch_to_tsquery(
        'pg_catalog.english',
        :user_query
    ) AS query
)
SELECT
    j.id,
    j.title,
    ts_rank_cd(j.search_document, q.query, 32) AS lexical_score
FROM jobs AS j
CROSS JOIN q
WHERE j.search_document @@ q.query
ORDER BY lexical_score DESC, j.updated_at DESC
LIMIT :limit OFFSET :offset;
```

`websearch_to_tsquery` accepts raw user text without syntax errors, treats
unquoted terms as AND, supports quoted phrases, `OR`, and dash/NOT, and ignores
other punctuation
([PostgreSQL: parsing queries](https://www.postgresql.org/docs/current/textsearch-controls.html#TEXTSEARCH-PARSING-QUERIES)).
`phraseto_tsquery` is appropriate when adjacency/order is required. Prefix
matching exists through `to_tsquery`'s `:*` label, but it requires a controlled
query builder rather than raw web-search syntax.

For an automatically generated profile query, do **not** pass the entire resume
or profile summary to `plainto_tsquery`: it inserts AND between every surviving
word, so almost no job will satisfy a long profile. Instead:

- choose explicit desired-role and canonical skill terms;
- decide intentionally which concepts are required and which are alternatives;
- combine role/skill alternatives with OR for candidate recall;
- preserve quoted multiword phrases where phrase meaning matters; and
- keep hard constraints such as location, work mode, salary, and job freshness
  as typed SQL predicates rather than prose tokens.

FTS ranks a document against a query; it is not a `tsvector`-to-`tsvector`
similarity operator. PostgreSQL's `ts_rank` considers matching lexeme frequency,
while `ts_rank_cd` also accounts for proximity. Both can use the A–D labels in
the generated vector, and both support document-length normalization. The
built-in relevance functions use local lexical/positional/structural
information, not global corpus statistics, and PostgreSQL explicitly expects
applications to combine rank with domain factors
([PostgreSQL: ranking search results](https://www.postgresql.org/docs/current/textsearch-controls.html#TEXTSEARCH-RANKING)).
The `32` flag above only maps rank into `rank/(rank+1)`; it does not change order
or turn the value into a calibrated probability.

That means a HireJourney score can deliberately combine, for example:

- FTS rank from desired roles and job title/description;
- canonical skill overlap, with separate weights for required versus
  nice-to-have skills when that data is available;
- structured preference matches; and
- freshness or later semantic similarity.

Ranking all lexical matches can still be expensive when a query is extremely
broad because ranking must consult each matching document. Keep query terms
discriminating, apply structured filters early, cap candidate retrieval, and
measure the worst common terms; PostgreSQL calls out this ranking cost in the
same ranking documentation.

## Stemming, dictionaries, and multiple languages

`to_tsvector` parses text into typed tokens and passes each token through the
selected configuration's dictionaries. Dictionaries can remove stop words,
normalize inflections, define synonyms/thesauri, and reduce vector size
([PostgreSQL: dictionaries](https://www.postgresql.org/docs/current/textsearch-dictionaries.html)).
The built-in English Snowball dictionary stems variant word forms; Snowball
stemmer dictionaries exist for many languages.

That behavior should be tested against employment vocabulary rather than
accepted blindly:

- English stemming is useful for prose variants such as `develop`, `developer`,
  and `developing` when they reduce as intended.
- Technology identities containing punctuation or very short tokens—`C++`,
  `.NET`, `Node.js`, `Go`, `R`, `AI`—can be parsed or normalized differently
  from the application's domain identity. Keep canonical skills structured, or
  design a separate `simple`/custom configuration for exact technology terms.
- The `simple` dictionary lowercases tokens without stemming; this can preserve
  original word forms but loses linguistic recall
  ([PostgreSQL: simple dictionary](https://www.postgresql.org/docs/current/textsearch-dictionaries.html#TEXTSEARCH-SIMPLE-DICTIONARY)).

Use `ts_debug(config, sample)` to inspect every token, its type, chosen
dictionary, and emitted lexemes. Build a fixture set from actual job descriptions
and profiles—especially punctuated skills and abbreviations—before choosing a
configuration
([PostgreSQL: testing configurations](https://www.postgresql.org/docs/current/textsearch-debugging.html#TEXTSEARCH-CONFIGURATION-TESTING)).

For multilingual inventory, record the search configuration per row (typically
a `regconfig` column) and use it consistently in both vector creation and query
construction. PostgreSQL supports expression indexes such as
`to_tsvector(config_name, body)` specifically for mixed-language collections,
provided the query uses the matching expression
([PostgreSQL: mixed configurations in an FTS index](https://www.postgresql.org/docs/current/textsearch-tables.html#TEXTSEARCH-TABLES-INDEX)).
A single English configuration applied to all languages will produce poor
stemming and stop-word behavior. Language detection and the fallback policy are
application concerns; a sensible fallback for unknown/mixed language text is a
tested non-stemming configuration rather than pretending it is English.

## Where `pg_trgm` fits

If the product must preserve current literal substring semantics, index the
plain-text column, not the HTML:

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX CONCURRENTLY jobs_description_text_trgm_gin
ON jobs USING GIN (description_text gin_trgm_ops);

SELECT id, title
FROM jobs
WHERE description_text ILIKE '%' || :phrase || '%';
```

This can be a useful compatibility path, but it should not become the only job
retrieval model. It has no stemming or built-in relevance model, very short or
low-trigram patterns are weak, and common substrings can still return many rows.
For spelling support, PostgreSQL explicitly describes trigram matching as a
complement to FTS for input words that lexical search would otherwise miss
([PostgreSQL: trigram/FTS integration](https://www.postgresql.org/docs/current/pgtrgm.html#PGTRGM-TEXT-SEARCH)).

Choose GIN versus GiST from the actual query shape. For boolean containment
tests such as `ILIKE '%phrase%'`, begin by benchmarking GIN. If the requirement
is nearest fuzzy matches ordered by trigram distance with a small `LIMIT`, GiST
has a documented efficient nearest-neighbor formulation that GIN does not.

## Why `CLUSTER` is not the first fix

`CLUSTER` physically reorders a table according to an existing index. It can
help when a range or one repeated indexed value returns many physically adjacent
rows, reducing heap-page reads. It does not create a usable access path for a
leading-wildcard `ILIKE`, does not supply tokenization/ranking, and is not a
substitute for GIN.

It also has material operating costs: clustering is one-time and new/updated
rows are not kept in cluster order; the command takes an `ACCESS EXCLUSIVE` lock,
requires substantial temporary disk space, and should be followed by `ANALYZE`
([PostgreSQL: `CLUSTER`](https://www.postgresql.org/docs/current/sql-cluster.html)).
HireJourney continuously upserts jobs, so any physical ordering would decay.
Consider clustering only later, for an observed range/group access pattern with
measured heap-I/O benefit and an acceptable maintenance window.

## Write and maintenance costs

Indexes move work from reads to storage and writes. Expression values are
computed on inserts and non-HOT updates, and PostgreSQL recommends expression
indexes when retrieval speed justifies that maintenance cost
([PostgreSQL: indexes on expressions](https://www.postgresql.org/docs/current/indexes-expressional.html)).
The stored vector additionally occupies table space but avoids repeated document
parsing during search.

GIN writes deserve particular attention in this ingestion workflow. One job row
can emit many lexeme entries. With the default `fastupdate`, PostgreSQL first
places entries in a pending list; searches must scan that list as well as the
main index. Vacuum/autoanalyze, `gin_clean_pending_list`, or the configured
pending-list threshold folds it into the main structure. A large pending list
can slow searches, and a foreground cleanup can create latency spikes; the
documentation recommends proper autovacuum tuning and discusses the update
speed/response consistency tradeoff
([PostgreSQL: GIN fast update](https://www.postgresql.org/docs/current/gin.html#GIN-FAST-UPDATE)).

Operationally:

- backfill `description_text` in bounded batches and verify HTML/text parity;
- build the production GIN index with `CREATE INDEX CONCURRENTLY` when blocking
  writes is unacceptable, understanding that the concurrent build performs
  more work and cannot run inside a transaction block
  ([PostgreSQL: building indexes concurrently](https://www.postgresql.org/docs/current/sql-createindex.html#SQL-CREATEINDEX-CONCURRENTLY));
- keep autovacuum/autoanalyze effective on `jobs`, especially after bulk upserts;
- monitor index size, pending-list behavior, write duration, and query buffers;
- benchmark common, rare, short, phrase, and no-result queries at production-like
  cardinality; and
- run `ANALYZE` after the backfill/index rollout so planner statistics are
  current.

## Relationship to embeddings

Lexical search and embeddings solve different retrieval failures:

- FTS is strong at explicit role names, required technologies, quoted phrases,
  explainable matches, and exact negative/boolean constraints.
- Embeddings can recover semantic neighbors that share meaning but not wording,
  career-direction concepts, and softer transferable experience.
- Structured fields remain the reliable source for hard eligibility and user
  preferences.

The next pipeline should therefore be hybrid, not an embedding replacement for
lexical search:

1. Apply hard structured predicates.
2. Retrieve a bounded lexical top-K using FTS and a bounded semantic top-K using
   embeddings.
3. Union/deduplicate the candidates.
4. Rerank with explicit features: title/body FTS score, required/nice-to-have
   skill overlap, semantic similarities (intent and experience separately),
   structured preference matches, freshness, and eventually observed outcomes.

Having one canonical `description_text` now also prevents the embedding stage
from encoding markup, URLs, or presentation artifacts. Record the text
normalization version alongside the future embedding model/version so a change
to either can trigger a controlled re-embedding backfill.

## Recommended decision for the first pipeline step

Adopt **sanitized HTML + normalized text + stored weighted FTS vector + GIN** as
the default job-description retrieval foundation. Move candidate filtering,
ranking, sorting, and pagination into PostgreSQL. Preserve normalized skills and
structured preferences outside the prose index. Add trigram indexing only for
explicit substring/fuzzy requirements, and defer `CLUSTER` until a measured
physical-locality problem exists.

Before implementation, freeze a small relevance set of profile/job pairs and
record both retrieval quality and latency for:

- current in-memory keyword scoring;
- trigram-backed literal substring search;
- FTS with candidate profile-query formulations; and
- later hybrid FTS plus embeddings.

That evaluation will prevent a fast but over-constrained all-AND query—or a broad
but noisy all-OR query—from becoming the scoring foundation.
