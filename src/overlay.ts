import { remoteScreenPos, type PresenceSnapshot } from "./emerald/ramReader";
import { speciesName } from "./emerald/species";

export interface RemotePlayer {
  id: string;
  name: string;
  presence: PresenceSnapshot | null;
  displayX: number;
  displayY: number;
}

const COLORS = ["#f2c14e", "#7bd389", "#6cb6ff", "#f28b82"];

export class PresenceOverlay {
  constructor(private canvas: HTMLCanvasElement) {}

  draw(local: PresenceSnapshot | null, remotes: RemotePlayer[], scale: number): void {
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!local?.inOverworld) return;
    remotes.forEach((remote, index) => {
      const presence = remote.presence;
      if (!presence?.inOverworld) return;
      if (presence.mapGroup !== local.mapGroup || presence.mapNum !== local.mapNum) return;
      const target = remoteScreenPos(local, presence);
      remote.displayX += (target.x - remote.displayX) * 0.35;
      remote.displayY += (target.y - remote.displayY) * 0.35;
      const x = remote.displayX * scale;
      const y = remote.displayY * scale;
      const color = COLORS[index % COLORS.length];
      ctx.save();
      ctx.translate(x + 8 * scale, y + 8 * scale);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(0, 2 * scale, 6 * scale, 7 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1b1b1b";
      const face = presence.facing;
      const fx = face === 4 ? 3 : face === 3 ? -3 : 0;
      const fy = face === 1 ? 3 : face === 2 ? -3 : 0;
      ctx.beginPath();
      ctx.arc(fx * scale, fy * scale, 1.6 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = "rgba(12, 18, 14, 0.78)";
      ctx.font = `${Math.max(10, 6 * scale)}px sans-serif`;
      const label = presence.name || remote.name;
      const width = ctx.measureText(label).width + 8;
      ctx.fillRect(x + 8 * scale - width / 2, y - 12 * scale, width, 12 * scale);
      ctx.fillStyle = "#f4f1e8";
      ctx.fillText(label, x + 8 * scale - width / 2 + 4, y - 3 * scale);
    });
  }
}

export function renderPlayerList(
  root: HTMLElement,
  local: PresenceSnapshot | null,
  remotes: RemotePlayer[],
): void {
  const rows: string[] = [];
  if (local) {
    rows.push(playerRow("You", local, true));
  }
  for (const remote of remotes) {
    if (!remote.presence) {
      rows.push(`<div class="player"><strong>${escapeHtml(remote.name)}</strong><span>Waiting for game data</span></div>`);
      continue;
    }
    rows.push(playerRow(remote.presence.name || remote.name, remote.presence, false));
  }
  root.innerHTML = rows.join("") || `<p class="muted">No players yet.</p>`;
}

function playerRow(label: string, p: PresenceSnapshot, you: boolean): string {
  const where = p.inOverworld
    ? `Map ${p.mapGroup}.${p.mapNum} · (${p.x}, ${p.y})`
    : "Not in the overworld";
  const mon = p.partySpecies ? speciesName(p.partySpecies) : "No party";
  const gender = p.gender === 1 ? "Girl" : "Boy";
  return `<div class="player ${you ? "you" : ""}">
    <strong>${escapeHtml(label)}</strong>
    <span>${escapeHtml(where)}</span>
    <span>${gender} · ${escapeHtml(mon)}</span>
  </div>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch] ?? ch);
}
