# Alcance funcional

Qué entrega el sistema, por fases. Es la fuente única: el README resume y la cláusula de
alcance del contrato ([clausula-alcance.md](clausula-alcance.md)) se redacta a partir de aquí.

La fase 4 (módulo de clientes e historial) **no se implementa**.

## Fase 0 — Recepción automática por WhatsApp (en operación)

1. **Canal oficial de WhatsApp.** El número de Uno-Móvil conectado a la Cloud API de Meta; los
   mensajes de los clientes entran al sistema en tiempo real.
2. **Registro automático del cliente** por su número y su nombre de perfil de WhatsApp, sin
   digitación.
3. **Apertura automática de la solicitud.** Mientras el cliente tenga una solicitud
   abierta, todos sus mensajes siguen en ella. Se abre otra si la anterior ya se finalizó o canceló,
   o si lleva `REQUEST_INACTIVITY_HOURS` (12 h) sin mensajes ni cambios.
4. **Ubicación.** Si el cliente comparte su ubicación, quedan guardadas latitud, longitud y
   dirección en la solicitud.
5. **Acuse de recibo automático** al cliente, con texto configurable (`AUTO_REPLY_TEXT`).
6. **Historial completo**: cada mensaje recibido y enviado, con fecha y hora, ligado al cliente
   y a su solicitud, más el mensaje original de Meta como respaldo.
7. **Coexistencia con el celular de la oficina.** Lo que se responde a mano desde WhatsApp
   Business queda en el historial y marca la solicitud como respondida desde el celular, así la
   operación actual sigue sin interrupción.
8. **Estados de la solicitud**: Nueva → Publicada → Asignada → En curso → Finalizada /
   Cancelada.
9. **Seguridad del canal**: firma criptográfica de Meta validada en cada webhook y control de
   duplicados por reintentos.
10. **Infraestructura**: VPS con Docker (API, PostgreSQL, HTTPS con renovación automática),
    endpoint de salud y guía de instalación.

## Fase 1 — Bandeja de la administradora

1. App Android para la administradora, con inicio de sesión.
2. Bandeja de solicitudes entrantes que se actualiza en tiempo real, sin recargar.
3. Detalle de la solicitud: cliente, historial de mensajes, dirección y ubicación.
4. Responder al cliente desde la app y cambiar el estado de la solicitud.
5. Oír las notas de voz y ver las fotos que manda el cliente, hasta 7 días después de recibidas
   (el plazo lo pone WhatsApp).

## Fase 2 — App del conductor y asignación manual

El flujo completo, tal como lo opera la cooperativa:

1. **El cliente pide el carro** por WhatsApp (fase 0): se abre la solicitud.
2. **La solicitud se publica a todos los conductores.** Cada conductor con la app abierta y en
   servicio recibe la nueva solicitud de viaje con su dirección y ubicación.
3. **Los conductores interesados se reportan.** Varios pueden marcar interés en el mismo
   viaje; la app los registra con la hora en que se reportaron.
4. **La administradora ve la solicitud con la lista de conductores interesados** en el panel y
   decide a quién asignarla — el criterio es suyo, normalmente la cercanía. **La asignación es
   manual: el sistema no asigna solo.**
5. **Asigna el servicio a uno solo.** La acción de asignar deja al conductor elegido como
   responsable y cierra el interés de los demás, que ven que el viaje ya fue tomado.
6. **Aviso en la app al asignar**: mensaje de "servicio asignado" a la administradora
   (confirmación) y al conductor elegido (su viaje).
7. **Confirmación al cliente por WhatsApp**, automática: su servicio quedó confirmado, con el
   nombre del conductor y el móvil asignado.
8. **Avance del servicio.** El conductor reporta en curso y finalizado, o se cancela.

Esto exige datos que la fase 0 no tiene todavía: conductores (con usuario y nombre), móviles
(número del carro, placa) y el registro de interés de cada conductor por solicitud.

## Fase 3 — Mora de los conductores

No es cobro a clientes: es el **control de la mensualidad que cada conductor paga a
Uno-Móvil**.

1. Registro de la mensualidad que debe cada conductor y de los pagos que hace.
2. Estado de cada conductor al día o en mora, con los meses y el monto que debe.
3. Listado para la administradora de los conductores en mora, para su seguimiento.

## Fase 4 — No se implementa

El módulo de clientes e historial consultable queda fuera del alcance. Buscar a un cliente por su celular solo existe
para eliminar sus datos cuando él lo pide (Ley 1581).
