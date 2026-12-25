# Ruleta en casa

Tablero de apuestas para jugar con una ruleta **física**. La web no hace girar nada: pone el tapete, las fichas, el temporizador y las cuentas.

**Jugar:** https://llucdiazrosello.github.io/ruleta-en-casa/

Las fichas son ficticias. No hay pagos ni dinero real.

## Cómo se juega

1. Una persona crea la sala (la banca) y comparte el código, el enlace o el QR.
2. Cada jugador entra con su nombre desde su móvil y tiene su propio tapete.
3. La banca abre las apuestas. El tiempo acaba a la vez en todos los móviles.
4. No va más: se gira la ruleta y se pone en la web el número que ha salido.
5. La web paga a cada uno y apunta la ronda. Si el número estaba mal, la banca puede corregirlo.

Para apostar, elige una ficha y toca el tapete. En el centro de una casilla es un pleno; en una línea, un caballo; en una esquina, un cuadro; en el borde con las docenas, una transversal o una seisena.

| Apuesta | Paga |
| --- | --- |
| Pleno (1 número) | 35 a 1 |
| Caballo (2) | 17 a 1 |
| Transversal (3) | 11 a 1 |
| Cuadro (4) | 8 a 1 |
| Cinco números (solo con 00) | 6 a 1 |
| Seisena (6) | 5 a 1 |
| Docena y columna | 2 a 1 |
| Rojo/negro, par/impar, 1–18/19–36 | 1 a 1 |

Con el 0 (o el 00) pierden las apuestas sencillas, las docenas y las columnas.

## Lo que conviene saber

- **La banca debe tener la página abierta.** Su móvil lleva las cuentas. Si se recarga o se cierra, puede volver a la sala desde el inicio en ese mismo móvil sin perder nada.
- **El registro** de cada partida se guarda en el navegador de cada participante y se descarga en CSV.
- **No es un sistema seguro.** Los mensajes pasan sin cifrar por dos servidores MQTT públicos (EMQX y HiveMQ) y solo contienen nombres, fichas y apuestas. Sirve para jugar entre amigos, no para apostar dinero.

## Desarrollo

Es HTML, CSS y JavaScript sin compilación. Sirve la carpeta con cualquier servidor estático (`python3 -m http.server`) y ejecuta las pruebas con `npm test`.

- `js/engine.js`: reglas, pagos y rondas
- `js/net.js`: mensajes entre móviles
- `js/app.js`: interfaz

Incluye [MQTT.js](https://github.com/mqttjs/MQTT.js) y [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT), y las tipografías Abril Fatface y Figtree (SIL OFL).
