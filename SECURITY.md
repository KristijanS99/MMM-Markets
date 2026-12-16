# Security policy

## Reporting a vulnerability

Please report security problems **privately**, through GitHub's [private vulnerability reporting](https://github.com/KristijanS99/MMM-Markets/security/advisories/new) (the Security tab, then "Report a vulnerability"). Don't open a public issue, and don't post details in the forum.

Include what you found, how to reproduce it, which version of MMM-Markets you use (the version in `package.json`, or the commit), and what an attacker could do with it. Never include a real API key. The report stays private until a fix is released.

## Supported versions

Only the latest version is supported. Fixes land on `main` and in the next release; update with `git pull` as described in the README's [Update](README.md#update) section.

## Out of scope

- **MagicMirror² serves its whole config, keys included, to every browser that can open the mirror page.** That is how MagicMirror² works, not a flaw in this module. Keep your mirror reachable only from your own network (see [Data sources and terms](README.md#data-sources-and-terms)).
- **A key you published yourself**, for example in a forum post or an issue: regenerate it in your Tiingo or Alpha Vantage account.
- Problems in MagicMirror² itself or in the price sources: report those to their projects.
