# Agent contract

Codex reviews every pull request on its own. After each push, wait a few minutes for its review of
the current head, read every finding and check it against the code. Before merging, fix the ones that
are true; answer the others with the reason and resolve their thread. If no review comes, say so in
the pull request.
