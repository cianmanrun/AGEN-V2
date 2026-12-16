# Reviewing documentation in agen/v2

Start with the [documentation checker](../app/worker/index.html) to inspect one Markdown file. It checks inline links to files and directories in the same repository. External websites, anchors and reference-style links are outside its scope.

For a release review, collect the repository-relative paths of the documents you changed. Record the full Git commit SHA alongside your results so that a later reviewer can recover the same source.

A file link can be found, missing, invalid or unverified. A truncated repository tree cannot establish that an unlisted link target is missing. A file that could not be read has no findings.

Open [Agent activity](../app/work/index.html) to inspect the reports saved in this browser. Download a completed report for your records or copy its replay link for another reviewer.
