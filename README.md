# AStellarSite
My static portfolio website. Pending.

## Building

The pages are generated, not hand-written. `build_pages.py` holds the site's
copy, data, templates, and Atlas map generator and writes the HTML pages in
this repo. Run it from this directory with Pillow and Markdown installed:

    python3 build_pages.py

The homepage loads `liquid-hero.js` and keeps the original liquid shader
inline as a fallback. For hero changes, generate the pages first, then run:

    npm --prefix _volume ci
    npm --prefix _volume test

This builds the production bundle from the homepage shader and the sources
in [_volume](./_volume/README.md), then runs the Chrome checks. Commit the
bundle with its sources. The local review HTML files are not published.

`make_resume_pdf.py` builds `resume.pdf` from the same resume content
(requires fpdf2). GitHub Pages serves the committed files as-is; there is
no build step on GitHub's side, so regenerate and commit the output with
any source change. (reading.html is a hand-kept redirect stub and is not
generated.)

## License

The site's code (the generator, templates, stylesheets, and scripts) is
licensed under the MIT + NO ANTHROPIC License (MITNA-1.0). See
[LICENSE](./LICENSE). SPDX identifier: `LicenseRef-MITNA-1.0`.

The site's content is not covered by that license: the writing, photos,
and artwork on this site are © Adam Joseph Laloge, all rights reserved.
