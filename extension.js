const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const http = require('http');

const MAX_HISTORY = 30;

function getStoragePaths(context) {
  const dir = context.globalStorageUri.fsPath;
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return {
    customRulesPath: path.join(dir, 'custom_errors.json'),
    historyPath: path.join(dir, 'history.json')
  };
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonSafe(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function loadAllRules(context) {
  const builtInPath = path.join(context.extensionPath, 'errors.json');
  const builtIn = readJsonSafe(builtInPath, []);
  const { customRulesPath } = getStoragePaths(context);
  const custom = readJsonSafe(customRulesPath, []);
  return [...custom, ...builtIn];
}

function applyDynamicGroups(text, matchResult) {
  if (!text || !matchResult) return text;
  return text.replace(/\$(\d+)/g, (_, idx) => matchResult[Number(idx)] || '');
}

function findMatchingRule(rules, errorText) {
  for (const rule of rules) {
    try {
      const regex = new RegExp(rule.pattern, 'i');
      const res = regex.exec(errorText);
      if (res) {
        return {
          ...rule,
          title: applyDynamicGroups(rule.title, res),
          en: applyDynamicGroups(rule.en, res),
          bn: applyDynamicGroups(rule.bn, res),
          fix: applyDynamicGroups(rule.fix, res)
        };
      }
    } catch {
      // Ignore invalid regex in user custom rules
    }
  }
  return null;
}

function saveHistory(context, rawError, matched) {
  const { historyPath } = getStoragePaths(context);
  const history = readJsonSafe(historyPath, []);
  const entry = {
    time: new Date().toLocaleString(),
    error: rawError.slice(0, 300),
    title: matched ? matched.title : 'Unmatched Error',
    tech: matched ? matched.tech : 'Unknown'
  };
  history.unshift(entry);
  writeJsonSafe(historyPath, history.slice(0, MAX_HISTORY));
}

function queryLocalOllama(promptText) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      model: 'llama3',
      prompt: `Explain this programming error briefly in English and simple Bangla, then give a quick fix:\n\n${promptText}`,
      stream: false
    });

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: 11434,
        path: '/api/generate',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        },
        timeout: 15000
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            resolve(parsed.response || 'No response from Ollama.');
          } catch {
            reject(new Error('Invalid response from Ollama.'));
          }
        });
      }
    );

    req.on('error', () => reject(new Error('Ollama is not running on localhost:11434.')));
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Ollama request timed out.'));
    });
    req.write(payload);
    req.end();
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getWebviewHtml(rawError, match) {
  const escapedError = escapeHtml(rawError);
  if (!match) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 20px; background: #0f172a; color: #e2e8f0; line-height: 1.6; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 20px; margin-bottom: 16px; }
    .badge { display: inline-block; background: #f59e0b22; color: #fbbf24; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
    pre { background: #020617; border-left: 3px solid #f59e0b; padding: 12px; border-radius: 8px; overflow-x: auto; color: #fde68a; white-space: pre-wrap; }
    input, textarea { width: 100%; box-sizing: border-box; margin: 6px 0 12px; padding: 8px 10px; border-radius: 6px; border: 1px solid #475569; background: #0f172a; color: #f8fafc; font-family: inherit; }
    button { background: #38bdf8; color: #082f49; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 700; cursor: pointer; margin-right: 8px; }
    button.ai-btn { background: #a855f7; color: #faf5ff; }
    button:hover { opacity: 0.9; }
    label { font-size: 12px; color: #94a3b8; font-weight: 600; }
    #ollamaResult { display: none; margin-top: 12px; background: #020617; border-left: 3px solid #a855f7; padding: 12px; border-radius: 8px; white-space: pre-wrap; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">FixLens Local • Not Found</span>
    <h2>Error matched hoyni</h2>
    <pre>${escapedError}</pre>
    <button class="ai-btn" onclick="askOllama()">Ask Local AI (Ollama)</button>
    <div id="ollamaResult"></div>
  </div>

  <div class="card">
    <h3>+ Add This Error to My Local DB</h3>
    <label>Tech Stack</label>
    <input id="tech" placeholder="e.g. Python, JS, SQL" value="Custom" />
    <label>Regex Pattern (or simple error keyword)</label>
    <input id="pattern" value="${escapedError.slice(0, 80)}" />
    <label>Title</label>
    <input id="title" placeholder="Short title" />
    <label>English Explanation</label>
    <textarea id="en" rows="2"></textarea>
    <label>Bangla Explanation</label>
    <textarea id="bn" rows="2"></textarea>
    <label>Quick Fix Code / Command</label>
    <textarea id="fix" rows="3"></textarea>
    <button onclick="saveRule()">Save to Local DB</button>
  </div>

  <script>
    const vscode = acquireVsCodeApi();
    function saveRule() {
      vscode.postMessage({
        type: 'saveRule',
        rule: {
          id: 'custom-' + Date.now(),
          tech: document.getElementById('tech').value || 'Custom',
          pattern: document.getElementById('pattern').value,
          title: document.getElementById('title').value || 'Custom Error',
          en: document.getElementById('en').value,
          bn: document.getElementById('bn').value,
          fix: document.getElementById('fix').value
        }
      });
    }
    function askOllama() {
      const box = document.getElementById('ollamaResult');
      box.style.display = 'block';
      box.innerText = 'Asking local Ollama (localhost:11434)...';
      vscode.postMessage({ type: 'askOllama', errorText: ${JSON.stringify(rawError)} });
    }
    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (msg.type === 'ollamaResponse') {
        const box = document.getElementById('ollamaResult');
        box.style.display = 'block';
        box.innerText = msg.text;
      }
    });
  </script>
</body>
</html>`;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 20px; background: #0f172a; color: #e2e8f0; line-height: 1.6; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 20px; }
    .top-bar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
    .badge { display: inline-block; background: #38bdf822; color: #38bdf8; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
    .lang-toggle button { background: #0f172a; color: #94a3b8; border: 1px solid #334155; padding: 4px 10px; border-radius: 6px; font-size: 12px; cursor: pointer; }
    .lang-toggle button.active { background: #38bdf8; color: #082f49; border-color: #38bdf8; font-weight: 700; }
    h2 { margin: 14px 0 8px; color: #f8fafc; }
    .section { margin-top: 16px; }
    .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #94a3b8; margin-bottom: 6px; font-weight: 700; }
    .raw { background: #020617; border-left: 3px solid #ef4444; padding: 10px 12px; border-radius: 6px; font-size: 13px; color: #fca5a5; white-space: pre-wrap; overflow-x: auto; }
    .fix { background: #020617; border-left: 3px solid #22c55e; padding: 12px; border-radius: 6px; font-size: 13px; color: #86efac; white-space: pre-wrap; }
    .copy-btn { margin-top: 12px; background: #22c55e; color: #052e16; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 700; cursor: pointer; }
    .copy-btn:hover { background: #16a34a; }
  </style>
</head>
<body>
  <div class="card">
    <div class="top-bar">
      <span class="badge">${escapeHtml(match.tech)} • 100% Offline</span>
      <div class="lang-toggle">
        <button id="btnBoth" class="active" onclick="setLang('both')">Both</button>
        <button id="btnEn" onclick="setLang('en')">English</button>
        <button id="btnBn" onclick="setLang('bn')">Bangla</button>
      </div>
    </div>

    <h2>${escapeHtml(match.title)}</h2>
    <div class="raw">${escapedError}</div>

    <div class="section" id="secEn">
      <div class="label">English Explanation</div>
      <div>${escapeHtml(match.en)}</div>
    </div>

    <div class="section" id="secBn">
      <div class="label">Bangla Explanation</div>
      <div>${escapeHtml(match.bn)}</div>
    </div>

    <div class="section">
      <div class="label">Quick Fix</div>
      <div class="fix" id="fixCode">${escapeHtml(match.fix)}</div>
      <button class="copy-btn" id="copyBtn" onclick="copyFix()">Copy Fix</button>
    </div>
  </div>

  <script>
    function setLang(mode) {
      document.getElementById('secEn').style.display = (mode === 'both' || mode === 'en') ? 'block' : 'none';
      document.getElementById('secBn').style.display = (mode === 'both' || mode === 'bn') ? 'block' : 'none';
      document.getElementById('btnBoth').classList.toggle('active', mode === 'both');
      document.getElementById('btnEn').classList.toggle('active', mode === 'en');
      document.getElementById('btnBn').classList.toggle('active', mode === 'bn');
    }
    function copyFix() {
      const text = document.getElementById('fixCode').innerText;
      navigator.clipboard.writeText(text);
      const btn = document.getElementById('copyBtn');
      btn.innerText = 'Copied!';
      setTimeout(() => btn.innerText = 'Copy Fix', 1500);
    }
  </script>
</body>
</html>`;
}

function openExplainPanel(context, errorText) {
  const rules = loadAllRules(context);
  const matched = findMatchingRule(rules, errorText);
  saveHistory(context, errorText, matched);

  const panel = vscode.window.createWebviewPanel(
    'fixlensLocalPanel',
    'FixLens Local',
    vscode.ViewColumn.Beside,
    { enableScripts: true }
  );

  panel.webview.html = getWebviewHtml(errorText, matched);

  panel.webview.onDidReceiveMessage(async (msg) => {
    if (msg.type === 'saveRule') {
      const { customRulesPath } = getStoragePaths(context);
      const existing = readJsonSafe(customRulesPath, []);
      existing.unshift(msg.rule);
      writeJsonSafe(customRulesPath, existing);
      vscode.window.showInformationMessage('FixLens Local: Custom rule saved!');
      panel.webview.html = getWebviewHtml(errorText, msg.rule);
    } else if (msg.type === 'askOllama') {
      try {
        const reply = await queryLocalOllama(msg.errorText);
        panel.webview.postMessage({ type: 'ollamaResponse', text: reply });
      } catch (err) {
        panel.webview.postMessage({ type: 'ollamaResponse', text: 'Error: ' + err.message });
      }
    }
  });
}

class FixLensCodeActionProvider {
  provideCodeActions(document, range, context) {
    const actions = [];
    for (const diagnostic of context.diagnostics) {
      const action = new vscode.CodeAction(
        'Explain with FixLens Local',
        vscode.CodeActionKind.QuickFix
      );
      action.command = {
        command: 'fixlens-local.explainError',
        title: 'Explain with FixLens Local',
        arguments: [diagnostic.message]
      };
      action.diagnostics = [diagnostic];
      actions.push(action);
    }
    return actions;
  }
}

function activate(context) {
  // 1. Explain Error Command (Selection, Argument from Lightbulb, or Clipboard)
  const explainCmd = vscode.commands.registerCommand('fixlens-local.explainError', async (providedError) => {
    let errorText = typeof providedError === 'string' ? providedError.trim() : '';

    if (!errorText) {
      const editor = vscode.window.activeTextEditor;
      if (editor && !editor.selection.isEmpty) {
        errorText = editor.document.getText(editor.selection).trim();
      }
    }

    if (!errorText) {
      const clipboardText = await vscode.env.clipboard.readText();
      const input = await vscode.window.showInputBox({
        prompt: 'Paste your error message / stacktrace to explain offline',
        placeHolder: "e.g. ModuleNotFoundError: No module named 'fastapi'",
        value: clipboardText && clipboardText.length < 500 ? clipboardText.trim() : ''
      });
      if (!input) return;
      errorText = input.trim();
    }

    openExplainPanel(context, errorText);
  });

  // 2. Searchable Cheat Sheet
  const browseCmd = vscode.commands.registerCommand('fixlens-local.browseErrors', async () => {
    const rules = loadAllRules(context);
    const items = rules.map((r) => ({
      label: `${r.title}`,
      description: r.tech,
      detail: r.bn,
      rule: r
    }));
    const picked = await vscode.window.showQuickPick(items, {
      placeHolder: 'Search all offline errors (Python, JS, C, Git, Custom)...',
      matchOnDescription: true,
      matchOnDetail: true
    });
    if (picked) {
      const panel = vscode.window.createWebviewPanel(
        'fixlensLocalPanel',
        'FixLens Local',
        vscode.ViewColumn.Beside,
        { enableScripts: true }
      );
      panel.webview.html = getWebviewHtml(`Cheat Sheet: ${picked.rule.title}`, picked.rule);
    }
  });

  // 3. History Viewer
  const historyCmd = vscode.commands.registerCommand('fixlens-local.viewHistory', async () => {
    const { historyPath } = getStoragePaths(context);
    const history = readJsonSafe(historyPath, []);
    if (!history.length) {
      vscode.window.showInformationMessage('FixLens Local: No fix history yet.');
      return;
    }
    const items = history.map((h) => ({
      label: h.title,
      description: `${h.tech} • ${h.time}`,
      detail: h.error,
      error: h.error
    }));
    const picked = await vscode.window.showQuickPick(items, {
      placeHolder: 'Select a past error to view again'
    });
    if (picked) {
      openExplainPanel(context, picked.error);
    }
  });

  // 4. Import Community Rule Pack
  const importCmd = vscode.commands.registerCommand('fixlens-local.importPack', async () => {
    const uris = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { 'JSON Rule Pack': ['json'] }
    });
    if (!uris || !uris.length) return;
    try {
      const newRules = JSON.parse(fs.readFileSync(uris[0].fsPath, 'utf8'));
      if (!Array.isArray(newRules)) throw new Error('JSON file must be an array of rules.');
      const { customRulesPath } = getStoragePaths(context);
      const existing = readJsonSafe(customRulesPath, []);
      writeJsonSafe(customRulesPath, [...newRules, ...existing]);
      vscode.window.showInformationMessage(`FixLens Local: Imported ${newRules.length} rules!`);
    } catch (err) {
      vscode.window.showErrorMessage('Import failed: ' + err.message);
    }
  });

  // 5. Export Custom Rules
  const exportCmd = vscode.commands.registerCommand('fixlens-local.exportPack', async () => {
    const { customRulesPath } = getStoragePaths(context);
    const custom = readJsonSafe(customRulesPath, []);
    if (!custom.length) {
      vscode.window.showInformationMessage('FixLens Local: No custom rules to export yet.');
      return;
    }
    const uri = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file('fixlens-custom-pack.json'),
      filters: { 'JSON Rule Pack': ['json'] }
    });
    if (!uri) return;
    writeJsonSafe(uri.fsPath, custom);
    vscode.window.showInformationMessage(`FixLens Local: Exported ${custom.length} rules!`);
  });

  // 6. Diagnostics Quick Fix Provider (Lightbulb on red underlines)
  const codeActionProvider = vscode.languages.registerCodeActionsProvider(
    '*',
    new FixLensCodeActionProvider(),
    { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }
  );

  context.subscriptions.push(
    explainCmd,
    browseCmd,
    historyCmd,
    importCmd,
    exportCmd,
    codeActionProvider
  );
}

function deactivate() {}

module.exports = { activate, deactivate };