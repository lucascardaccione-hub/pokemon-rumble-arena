// Elige en qué equipo corre el combate: el del jugador que mejor se conecta al servidor.
// Cada miembro trae `rtt` (ida y vuelta, medida por el servidor) y `net` (lo que informa su equipo).
// No hace falta que los jugadores se conecten entre ellos para elegir: así nadie ve la IP de nadie.

const UNKNOWN_RTT = 300;
const KEEP_MARGIN = 15; // ms de ventaja que hacen falta para quitarle el lugar al elegido actual

export function hostCost({ rtt, net }) {
  const { fps = 60, touch = false, hidden = false } = net || {};
  return (rtt ?? UNKNOWN_RTT) + Math.max(0, 50 - fps) * 5 + (touch ? 30 : 0) + (hidden ? 60 : 0);
}

export function pickHost(members, ownerId, currentId) {
  // Una pestaña con la versión anterior del juego no sabe hostear por elección: queda el creador de la sala
  if (members.length < 2 || members.some((m) => !m.net)) return ownerId;
  const byId = (id) => members.find((m) => m.clientId === id);
  const current = byId(currentId) || byId(ownerId) || members[0];
  const best = members.reduce((a, b) => (hostCost(b) < hostCost(a) ? b : a));
  return (hostCost(best) < hostCost(current) - KEEP_MARGIN ? best : current).clientId;
}

export function cleanReport(msg) {
  return {
    fps: Number.isFinite(msg.fps) ? Math.min(240, Math.max(0, msg.fps)) : 60,
    touch: Boolean(msg.touch),
    hidden: Boolean(msg.hidden),
    direct: msg.direct === true, // permiso explícito para mostrar su IP a quien también lo dio
  };
}
