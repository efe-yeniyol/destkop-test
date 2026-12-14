# Contributing

Thank you for helping. A few rules keep the tool working on every Windows PC:

- **PowerShell files must stay ASCII-only** and compatible with Windows PowerShell 5.1.
- **C# code compiled with `Add-Type` must be C# 5**: no `$"..."` strings, `?.`, `nameof` or other newer features. Reference only `mscorlib` and `System`.
- **The interface has no dependencies or build step.** Keep it plain HTML, CSS and JavaScript.
- **No test may be skipped automatically.** Every check either finishes or is reported as failed or skipped by the operator.
- **The report is in English** and contains no logos or brand names.

When you report a problem, attach the `.log` file from the `Reports` folder and the Windows version. Remove the serial number if you want to.
