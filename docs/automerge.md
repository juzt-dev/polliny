# Auto-merge after CI

Once both workflows are on the default branch, create a repository label named `automerge` if it does not exist. Add it to a non-draft PR from a branch in this repository targeting the default branch. The bot checks again when CI finishes, when the label is added, or when the PR is marked ready. Remove the label to opt out before the merge starts.

The bot squash-merges only after the latest **Polliny CI** run for that PR's current commit passes. CI runs workspace tests and type checks and checks that the Solana program compiles. PRs that change GitHub Actions workflows must be merged manually. GitHub still enforces any required reviews and branch rules; if those block a merge, reapply the label after the requirements are met.

The bot uses the built-in `GITHUB_TOKEN`, so it does not need a separate secret or the repository's native auto-merge setting. A merge made with this token will not trigger another Actions workflow on `push`; use a GitHub App token for the merge if you later add push-triggered deployments.
