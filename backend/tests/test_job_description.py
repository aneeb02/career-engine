"""Canonical job-description text and temporary storage contract tests."""

from app.job_description import (
    merge_plain_text,
    normalize_job_description_text,
    stored_plain_text,
)


def test_html_text_retains_semantic_headings_and_lists():
    text = normalize_job_description_text(
        html=(
            "<h2>Requirements</h2><ul><li>Python</li><li>PostgreSQL</li></ul>"
            "<p>Build <strong>reliable</strong> services.</p>"
        )
    )

    assert text == "Requirements\n- Python\n- PostgreSQL\nBuild reliable services."


def test_provider_plain_text_wins_and_uses_canonical_whitespace():
    text = normalize_job_description_text(
        plain_text="  Provider description  \r\n\r\n  Second   line ",
        html="<p>HTML fallback</p>",
    )

    assert text == "Provider description\nSecond line"


def test_html_text_discards_nonvisible_content_but_keeps_visible_entities():
    text = normalize_job_description_text(
        html=(
            "<p>Use &lt;script&gt; literally &amp; safely.</p>"
            "<script>do_not_include()</script><style>.hidden {}</style>"
        )
    )

    assert text == "Use <script> literally & safely."


def test_plain_text_storage_helpers_preserve_other_parsed_metadata():
    merged = merge_plain_text({"required_skills": ["Python"]}, "Build APIs")

    assert merged == {
        "required_skills": ["Python"],
        "plain_text": "Build APIs",
    }
    assert stored_plain_text(merged) == "Build APIs"
    assert stored_plain_text(None) is None
