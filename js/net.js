// Mensajes entre móviles por brokers MQTT públicos. Se usan dos a la vez: si uno cae, sigue el otro.
// Todos los mensajes toleran duplicados (número de versión o de secuencia).
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];

export function connect(code, { onMessage, onStatus, topics }) {
  let urls = BROKERS;
  try { urls = JSON.parse(localStorage.getItem('brokers')) || BROKERS; } catch {}
  const base = `ruleta-en-casa/1/${code}/`;
  const status = () => onStatus(clients.some(c => c.connected));
  const clients = urls.map(u => {
    const c = mqtt.connect(u, { reconnectPeriod: 2500, connectTimeout: 8000, keepalive: 20, queueQoSZero: false });
    c.on('connect', () => { c.subscribe(topics.map(t => base + t)); status(); onMessage('up', null); });
    c.on('close', status); c.on('error', () => {});
    c.on('message', (t, p) => {
      if (!p.length) return;
      let m; try { m = JSON.parse(p.toString()); } catch { return; }
      onMessage(t.slice(base.length), m);
    });
    return c;
  });
  return {
    send(t, m, retain = false) { const s = JSON.stringify(m); for (const c of clients) if (c.connected) c.publish(base + t, s, { retain, qos: retain ? 1 : 0 }); },
    close() { clients.forEach(c => c.end(true)); },
  };
}
