# WhatsApp Cloud API: dónde sacar cada ID

El código ya está listo. Solo falta poner estos valores en `infra/.env` y reiniciar con `docker compose up -d`.
Los nombres de los menús pueden variar un poco; Meta cambia el panel con frecuencia.

## 0. Antes de empezar

1. Portafolio comercial (Meta Business) en [business.facebook.com](https://business.facebook.com). Por ahora se usa el de **Solem** para desarrollar (ver "Desarrollo con el portafolio de Solem" al final).
2. En [developers.facebook.com/apps](https://developers.facebook.com/apps) → **Crear app** → caso de uso **Conectarse con clientes a través de WhatsApp** (o tipo **Business**) → asóciala al portafolio.
3. En la app, agrega el producto **WhatsApp** si no quedó agregado. Meta crea una cuenta de WhatsApp Business de prueba con un número de prueba.

## 1. Valores

| Variable | Dónde está |
| --- | --- |
| `WHATSAPP_LINES` | Los números conectados, como `PhoneNumberID:Nombre` separados por coma. Ver paso 7. |
| `WHATSAPP_PHONE_NUMBER_ID` | Alternativa a `WHATSAPP_LINES` cuando hay un solo número; si `WHATSAPP_LINES` tiene valor, se ignora. App → **WhatsApp → Configuración de la API** (API Setup). Debajo del número "De" (From) aparece **Identificador del número de teléfono** (Phone number ID). No es el número de teléfono: es un número largo. |
| `WHATSAPP_WABA_ID` | Misma pantalla: **Identificador de la cuenta de WhatsApp Business** (WhatsApp Business Account ID). También en business.facebook.com → Configuración → Cuentas → Cuentas de WhatsApp. |
| `WHATSAPP_ACCESS_TOKEN` | Para probar: botón **Generar token de acceso** en Configuración de la API (vence en 24 horas). Para producción: ver paso 2. |
| `WHATSAPP_APP_SECRET` | App → **Configuración de la app → Básica** → **Clave secreta de la app** → Mostrar. |
| `WHATSAPP_VERIFY_TOKEN` | Lo inventas tú (ej. `openssl rand -hex 16`). Se pone igual en el `.env` y en Meta (paso 3). |
| `WHATSAPP_GRAPH_VERSION` | Déjalo en `v26.0` salvo que Meta la retire. |

## 2. Token permanente (producción)

1. business.facebook.com → **Configuración del negocio → Usuarios → Usuarios del sistema → Agregar**. Rol: administrador.
2. **Asignar activos**: la app (control total) y la cuenta de WhatsApp (control total).
3. **Generar nuevo token** → elige la app → caducidad **Nunca** → permisos `whatsapp_business_messaging` y `whatsapp_business_management`.
4. Cópialo una sola vez a `WHATSAPP_ACCESS_TOKEN`. No lo guardes en el repositorio ni lo compartas por chat.

## 3. Webhook

App → **WhatsApp → Configuración** → Webhook → **Editar**:

- URL de devolución: `https://api-unomovil.solemdev.com/webhook/whatsapp`
- Token de verificación: el mismo `WHATSAPP_VERIFY_TOKEN`
- **Verificar y guardar** (la API debe estar corriendo con el `.env` ya puesto).
- En **Campos del webhook**, suscríbete a `messages`. Si el número está en coexistencia con la app WhatsApp Business, también a `smb_message_echoes`.

Con `messages` llegan los mensajes de los clientes y los estados de entrega (enviado, entregado, leído, fallido) de lo que manda el sistema.

## 4. Probar

1. En Configuración de la API, en el campo **Para** (To), agrega tu celular como destinatario de prueba (máximo 5 mientras la app esté en desarrollo) y confírmalo con el código que llega.
2. Desde la app de la administradora, o con su token de sesión:

   ```bash
   # Qué variables faltan y qué responde Meta (cada línea, calidad, plantillas aprobadas)
   curl -H "Authorization: Bearer <token de la administradora>" https://api-unomovil.solemdev.com/whatsapp/estado

   # Envía la plantilla hello_world (la crea Meta en toda cuenta nueva)
   curl -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
     -d '{"to":"57XXXXXXXXXX"}' https://api-unomovil.solemdev.com/whatsapp/prueba
   ```

3. Escribe desde tu celular al número de prueba: debe aparecer en la bandeja y llegarte la respuesta automática.

## 5. Para salir a producción

- Pasa el número real de la cooperativa a la API: ver paso 6. La coexistencia se descartó porque Meta la reserva a Solution Partners y Tech Providers.
- Agrega un método de pago en WhatsApp Manager: desde el 1 de octubre de 2026 cobra también las respuestas dentro de las 24 horas, después de las primeras 1.000 al mes por número. Sin método de pago, al pasar de esas 1.000 deja de entregarlas ([precios de Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/)). El sistema envía al menos 2 mensajes por servicio (acuse y confirmación), así que el cupo gratis alcanza para unos 500 servicios al mes, menos lo que se responda a mano.
- La verificación del negocio sube el límite de conversaciones diarias.
- Fuera de la ventana de 24 horas solo se pueden enviar plantillas aprobadas (`sendTemplate` en `MessagingProvider`). Si un mensaje falla por eso, queda `FALLIDO` con código `131047` en `OutboundMessage`.

## 6. Pasar el número actual solo a la API

El número deja de funcionar en la app WhatsApp Business: la cuenta se borra del celular y desde ahí la administradora responde solo por la app de Móvil-Uno. Hazlo en una hora de poco movimiento.

### Antes de tocar el celular

1. La API debe estar en el VPS, no en el PC con el túnel: `https://api-unomovil.solemdev.com/health` responde `{"ok":true}`. Si la API se cae, nadie ve los mensajes, porque ya no llegan al celular.
2. En `infra/.env` del VPS, `ENABLE_SIMULATOR=false`.
3. El webhook de Meta (paso 3) apunta al dominio del VPS y está suscrito a `messages`.
4. Prueba el ciclo completo con el número de prueba: mensaje, bandeja, respuesta de la administradora, asignación y confirmación al cliente.
5. Usa el portafolio de la **cooperativa**, no el de Solem (ver "Desarrollo con el portafolio de Solem").
6. Agrega el método de pago y publica la app (menú **Publicar**; pide ícono, política de privacidad y URL de eliminación de datos).
7. Ten a mano la SIM: Meta manda un código por SMS o llamada.
8. En el celular, haz copia de seguridad de los chats y exporta los que se necesiten. Al registrar el número en la API **se pierde el historial**, y los chats viejos no aparecen en Móvil-Uno. Guarda también los contactos.

### El cambio

1. En el celular: WhatsApp Business → **Ajustes → Cuenta → Eliminar mi cuenta**. Desinstalar la app no sirve. El número puede tardar hasta 3 minutos en quedar libre.
2. En Meta: App → **WhatsApp → Configuración de la API → Agregar número de teléfono**. Pon el nombre visible (Uno-Móvil), el número con +57 y el código que llega.
3. Copia el **Phone number ID** y el **WABA ID** del número nuevo. Son distintos a los de prueba.
4. En **Configuración del negocio → Usuarios del sistema**, asigna la cuenta de WhatsApp nueva al usuario del sistema con control total. Si el portafolio o la app cambiaron, genera otro token (paso 2 de esta guía).
5. Pon en `infra/.env` los valores nuevos de `WHATSAPP_LINES` (o `WHATSAPP_PHONE_NUMBER_ID` si es un solo número), `WHATSAPP_WABA_ID` y, si cambió, `WHATSAPP_ACCESS_TOKEN` y `WHATSAPP_APP_SECRET`.
6. Registra el número y suscribe la app a la cuenta. Agregarlo en el panel no lo registra. En el VPS, dentro de `infra/`:

   ```bash
   val() { grep "^$1=" .env | cut -d= -f2- | tr -d '\r'; }
   TOKEN=$(val WHATSAPP_ACCESS_TOKEN); WABA=$(val WHATSAPP_WABA_ID)
   read -rp "Phone number ID del número que se registra: " PHONE_ID
   read -rsp "PIN de 6 dígitos: " PIN; echo

   curl -X POST "https://graph.facebook.com/v26.0/$PHONE_ID/register" \
     -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
     -d "{\"messaging_product\":\"whatsapp\",\"pin\":\"$PIN\"}"

   curl -X POST "https://graph.facebook.com/v26.0/$WABA/subscribed_apps" -H "Authorization: Bearer $TOKEN"
   ```

   Los dos deben responder `{"success":true}`. Si el número ya tenía verificación en dos pasos, usa ese PIN; si no, inventa uno y guárdalo en un lugar seguro. Meta permite 10 intentos de registro cada 72 horas (después, error `133016`).
7. `docker compose up -d` para que la API tome los valores nuevos.
8. Escribe al número desde otro celular: debe llegar a la bandeja y volver la respuesta automática. Responde desde la app y confirma que llega.

### Si hay que devolverse

`POST https://graph.facebook.com/v26.0/PHONE_ID/deregister` con el mismo token, y luego registrar el número otra vez en la app WhatsApp Business. No cuentes con recuperar los chats.

## 7. Conectar un segundo número

Los dos números van en la **misma cuenta de WhatsApp Business** (WABA) y en la misma app: comparten token, webhook y plantillas. Un portafolio nuevo admite 2 números registrados; Meta lo sube a 20 al verificar el negocio ([números de teléfono](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/phone-numbers.md)).

1. Si el número ya se usa en WhatsApp o WhatsApp Business, hay que borrar esa cuenta del celular. Aplica todo lo del paso 6: se pierde el historial y ese número se atiende solo desde Móvil-Uno.
2. Agrégalo en **Configuración de la API → Agregar número de teléfono** y copia su **Phone number ID**.
3. Regístralo con el `register` del paso 6. Cada número se registra por aparte. `subscribed_apps` es por cuenta: si ya se hizo con el primero, no se repite.
4. En `infra/.env`, pon los dos. El primero es la línea principal, así que deja de primero el número que ya estaba funcionando:

   ```bash
   WHATSAPP_LINES=111111111111111:Principal,222222222222222:Domicilios
   ```

5. `docker compose up -d`. Si `WHATSAPP_LINES` está mal escrita, la API no arranca y `docker compose logs api` dice cuál línea corregir.
6. Revisa `GET /whatsapp/estado`: debe traer las dos líneas en `lines`, sin `error`. Para probar el envío por una, agrega `"line":"Domicilios"` al cuerpo de `POST /whatsapp/prueba`.
7. Escribe a cada número desde otro celular y confirma que la respuesta vuelve del mismo número.

Cómo se comporta:

- El acuse, las respuestas de la administradora y la confirmación del conductor salen por la línea a la que escribió el cliente. La bandeja y el detalle muestran el nombre de la línea cuando hay más de una.
- Si un cliente escribe a los dos números dentro de `REQUEST_WINDOW_MINUTES`, sigue siendo **una sola solicitud**, para no despachar dos carros. Se le responde por el último número que usó.
- Las solicitudes anteriores a este cambio no tienen línea guardada y se responden por la principal.
- Lo que llegue a un número que no está en `WHATSAPP_LINES` **se descarta** y queda un error en `docker compose logs api` con su Phone number ID. Agrega el número al `.env` antes de publicarlo a los clientes.
- Si quitas una línea de `WHATSAPP_LINES`, las solicitudes abiertas que llegaron por ella intentan responder por el mismo número, nunca por otro.
- El cupo gratis y la calidad que mide Meta son por número.

## Validación legal (pendiente)

- Ley 1581 de 2012: el primer mensaje al cliente debería enlazar la política de tratamiento de datos. Validarlo con quien lleve lo legal.
- Meta exige que el cliente haya aceptado recibir mensajes (opt-in) antes de enviarle plantillas por iniciativa de la empresa.

## Desarrollo con el portafolio de Solem (temporal)

Mientras se crea el portafolio de la cooperativa, la app y la cuenta de WhatsApp Business de prueba quedan bajo el portafolio de **Solem**. Para el código no cambia nada: solo son valores del `.env`.

- Usar **solo el número de prueba** que da Meta. No registrar el número real de la cooperativa en la cuenta de Solem: quedaría ligado a ella y habría que migrarlo.
- Cuando exista el portafolio de la cooperativa, crear ahí la cuenta de WhatsApp Business definitiva (y su app, o agregar la cuenta a la misma app), registrar el número real **directamente en esa cuenta**, y cambiar en el `.env` `WHATSAPP_WABA_ID`, `WHATSAPP_LINES`, `WHATSAPP_ACCESS_TOKEN` (usuario del sistema del portafolio nuevo) y, si cambia la app, `WHATSAPP_APP_SECRET` y el webhook.
- Las plantillas no pasan solas de una cuenta a otra: hay que crearlas y aprobarlas de nuevo en la definitiva.
- Si el número real llegara a quedar en la cuenta de Solem, Meta permite moverlo a otra cuenta de WhatsApp Business ([guía de migración de números](https://developers.secure.facebook.com/docs/whatsapp/business-management-api/guides/migrating-phone-numbers-between-wabas-programmatically)), pero es un trámite que conviene evitar.
- Los datos de los clientes que lleguen en esta etapa son de prueba. Si se prueba con clientes reales, Solem actúa como encargado del tratamiento de la cooperativa (Ley 1581): dejarlo por escrito.
