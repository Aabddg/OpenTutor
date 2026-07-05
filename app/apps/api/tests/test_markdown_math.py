from services.ingestion.markdown_math import normalize_markdown_math, prepare_markdown_for_render


def test_paren_latex_to_dollar():
    raw = (
        '映射：( \\text{最终UI} = f(\\text{行业}, \\text{目标用户}) ) 结束'
    )
    out = normalize_markdown_math(raw)
    assert "( \\text{" not in out
    assert "$\\text{最终UI}" in out


def test_frac_becomes_display_and_percent_escaped():
    raw = (
        "( \\text{色彩} \\approx \\frac{\\text{主色60%} + \\text{辅色30%}}{1} )"
    )
    out = prepare_markdown_for_render(raw)
    assert "60\\%" in out
    assert "$$" in out
    assert "\\frac" in out
