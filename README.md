# FixLens Local

**100% Offline, Bilingual (English + Bangla) Error Explainer for VS Code.**

Stop switching tabs to Google or AI tools for common terminal and code errors. Select any error, click the lightbulb Quick Fix, or copy it from your terminal—press `Ctrl + Alt + E` to get an instant explanation and ready-to-copy fix right inside VS Code.

## Features
- **100% Offline & Privacy-First:** No internet, no API keys, and your code/stacktraces never leave your machine.
- **Bilingual Explanations (English + Bangla):** Built-in toggle button inside the panel to switch between **Both**, **English**, and **Bangla**.
- **Dynamic Variable Extraction:** Automatically extracts names from errors (e.g., `ModuleNotFoundError: No module named 'pandas'` becomes `pip install pandas`).
- **Diagnostics Quick Fix (Lightbulb 💡):** Click on any red underline error in VS Code and select **"Explain with FixLens Local"**.
- **Custom Rule Builder:** When an error isn't in the local database yet, add your own rule and fix directly from the side panel.
- **Searchable Error Cheat Sheet:** Press `Ctrl + Alt + B` to browse and search all offline errors—great for quick revision.
- **Fix History Log:** Tracks your last 30 explained errors offline (`FixLens Local: View Fix History`).
- **Community Rule Packs (Import / Export):** Share or load custom JSON error packs across projects and teams.
- **Optional Local AI Fallback (Ollama):** If an error isn't matched locally and you have **Ollama** running on `localhost:11434`, ask it for an offline explanation in one click.

## Supported Stacks (v1.0.0)
- **Python / FastAPI / PowerShell:** `ModuleNotFoundError`, `uvicorn` not recognized, `IndentationError`, `SyntaxError`, `KeyError`, missing `DATABASE_URL`
- **JavaScript / Web:** `TypeError`, `ReferenceError`, CORS policy errors, `JSON.parse` errors
- **C / C++ / GCC:** `Permission denied` on `.exe`, missing semicolon (`;`)
- **Git:** Push rejected, merge conflicts

## Keyboard Shortcuts & Commands
| Action | Shortcut / Command |
| :--- | :--- |
| **Explain Error** | `Ctrl + Alt + E` (Mac: `Cmd + Alt + E`) |
| **Browse All Errors (Cheat Sheet)** | `Ctrl + Alt + B` (Mac: `Cmd + Alt + B`) |
| **View Fix History** | `Ctrl + Shift + P` → `FixLens Local: View Fix History` |
| **Import Community Rule Pack** | `Ctrl + Shift + P` → `FixLens Local: Import Community Rule Pack` |
| **Export My Custom Rules** | `Ctrl + Shift + P` → `FixLens Local: Export My Custom Rules` |

## Project Structure
```text
fixlens-local/
├── package.json     # Extension manifest, commands & keybindings
├── extension.js     # Core logic, Webview UI, Diagnostics & Ollama fallback
├── errors.json      # Offline regex rule database
└── README.md        # Documentation
```

## How to Run Locally
1. Open the `fixlens-local` folder in **VS Code**.
2. Press **`F5`** to launch the **Extension Development Host** window.
3. Open any file with an error (or copy an error from the terminal) and press **`Ctrl + Alt + E`**.

## Contributing Custom Rules
To add a new error rule to `errors.json`, follow this format:

```json
{
  "id": "unique-rule-id",
  "tech": "Python",
  "pattern": "YourRegexPatternHere",
  "title": "Short Error Title",
  "en": "Clear explanation in English.",
  "bn": "Shohoj explanation in Bangla.",
  "fix": "Ready-to-copy fix command or code snippet"
}
```

Use `\$1`, `\$2`, etc. to inject matched regex groups directly into `title`, `en`, `bn`, and `fix`.

---
Built by **Tanay Biswas** (`tanaybiswas-exe`)
