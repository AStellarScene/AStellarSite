# Every-page screenshot check

Merge gate for [adamlaloge.com](https://adamlaloge.com). It rebuilds the site from a PR head and from the base branch, visits every generated page, and writes a review report. Visual diffs are flagged for a person to inspect. Hard layout assertions fail the check.

Never hand-edit the generated HTML. Change `build_pages.py`, `styles.css`, or page CSS, then rebuild.

## Local command

From the repo root:

```
python3 -m pip install -r tools/verify/requirements.txt
python3 -m playwright install --with-deps chromium webkit
python3 tools/verify/run.py --base main
```

`--head` defaults to the working tree. Pass a git ref to check a commit instead:

```
python3 tools/verify/run.py --base main --head HEAD
```

The report lands in `tools/verify/out/index.html`. Open that file before pushing. `summary.json` and `pr-comment.md` sit next to it.

Useful subsets while debugging:

```
python3 tools/verify/run.py --base main --pages index.html,resume.html --browsers chromium --widths 390 --themes dark
```

## What it does

1. Exports the base ref and the head tree, runs `build_pages.py` on each, and serves both locally.
2. Discovers pages from the build output (`*.html` in the site root, excluding the hand-kept `reading.html` redirect).
3. Visits every page in Playwright Chromium and WebKit at widths 360, 390, 430, 768, and 1440, in dark and light themes, with `prefers-reduced-motion: reduce`. `Math.random` is seeded. The hero liquid canvas, Atlas canvas, hero orbit, and the photography/bookshelf cover-flow stages are masked in the diff. The full-page ambient canvas is hidden during capture so it cannot cover the layout.
4. Diffs head against base per page, viewport, browser, and theme. The HTML report shows base, head, and diff images, sorted by change size. Changed pixels above a small threshold are flagged for review and do not fail the check.
5. Hard assertions fail the check:
   - No horizontal overflow.
   - Every `h1`, `h2`, and `h3` ink box sits inside its nearest visual container with at least that container's inner padding, and nothing is clipped.
   - No overlapping text boxes.
   - The first visual block's top sits at the computed `--nav-content-gap` below the nav bottom, within 1px. Atlas is full-bleed and is exempt.
   - Small-caps plate or spec bars do not wrap to two lines, and do not wrap if they were one line on base.
   - The mobile menu and the Personal dropdown open.
   - No console errors and no asset 404s. A missing `favicon.ico` is warn-only.
   - The build is idempotent.

## GitHub Actions

`.github/workflows/every-page-screenshot-check.yml` runs on pull requests targeting `main`. The check name is **`every-page screenshot check`**. Adam can mark that name required. The workflow uploads `tools/verify/out` as an artifact and comments on the PR with changed pages, assertion failures, and a link to the run.

The job fails when assertions fail. Intended visual changes stay green so they can be reviewed in the report.
