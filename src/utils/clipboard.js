// Copy text to the system clipboard with whatever the OS provides. Never throws.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

function isWSL(platform) {
  if (platform !== 'linux') return false;
  try { return /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8')); } catch { return false; }
}

export function clipboardCandidates(platform = process.platform, env = process.env) {
  if (platform === 'darwin') return [['pbcopy', []]];
  if (platform === 'win32') {
    return [
      // PowerShell handles UTF-8 correctly; clip.exe is the always-present fallback.
      ['powershell', ['-NoProfile', '-NonInteractive', '-Command',
        '[Console]::InputEncoding=[Text.Encoding]::UTF8; Set-Clipboard -Value ([Console]::In.ReadToEnd())']],
      ['clip', []],
    ];
  }
  const list = [];
  if (env.WAYLAND_DISPLAY) list.push(['wl-copy', []]);
  list.push(['xclip', ['-selection', 'clipboard']], ['xsel', ['--clipboard', '--input']]);
  if (isWSL(platform)) list.push(['clip.exe', []]);
  return list;
}

/** @returns {{copied: boolean, via?: string, reason?: string}} */
export function copyToClipboard(text, { platform = process.platform, env = process.env } = {}) {
  if (env.AGENTHANDOFF_NO_CLIPBOARD) return { copied: false, reason: 'disabled' };
  for (const [cmd, args] of clipboardCandidates(platform, env)) {
    // stdout/stderr ignored: xclip/wl-copy fork a daemon that would otherwise hold our pipes open.
    const r = spawnSync(cmd, args, { input: text, stdio: ['pipe', 'ignore', 'ignore'], timeout: 4000, windowsHide: true });
    if (!r.error && r.status === 0) return { copied: true, via: cmd };
  }
  return { copied: false, reason: 'no clipboard tool found' };
}
