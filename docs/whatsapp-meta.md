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
| `WHATSAPP_PHONE_NUMBER_ID` | App → **WhatsApp → Configuración de la API** (API Setup). Debajo del número "De" (From) aparece **Identificador del número de teléfono** (Phone number ID). No es el número de teléfono: es un número largo. |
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
   # Qué variables faltan y qué responde Meta (número, calidad, plantillas aprobadas)
   curl -H "Authorization: Bearer <token de la administradora>" https://api-unomovil.solemdev.com/whatsapp/estado

   # Envía la plantilla hello_world (la crea Meta en toda cuenta nueva)
   curl -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
     -d '{"to":"57XXXXXXXXXX"}' https://api-unomovil.solemdev.com/whatsapp/prueba
   ```

3. Escribe desde tu celular al número de prueba: debe aparecer en la bandeja y llegarte la respuesta automática.

## 5. Para salir a producción

- Agrega el número real de la cooperativa en WhatsApp Manager (debe ser un número sin WhatsApp activo, o usar coexistencia) y espera la aprobación del nombre visible.
- Agrega un método de pago en WhatsApp Manager: Meta cobra por plantilla enviada. Responder dentro de las 24 horas desde el último mensaje del cliente no tiene costo por mensaje (validar tarifas vigentes para Colombia en la página de precios de Meta).
- La verificación del negocio sube el límite de conversaciones diarias.
- Fuera de la ventana de 24 horas solo se pueden enviar plantillas aprobadas (`sendTemplate` en `MessagingProvider`). Si un mensaje falla por eso, queda `FALLIDO` con código `131047` en `OutboundMessage`.

## Validación legal (pendiente)

- Ley 1581 de 2012: el primer mensaje al cliente debería enlazar la política de tratamiento de datos. Validarlo con quien lleve lo legal.
- Meta exige que el cliente haya aceptado recibir mensajes (opt-in) antes de enviarle plantillas por iniciativa de la empresa.

## Desarrollo con el portafolio de Solem (temporal)

Mientras se crea el portafolio de la cooperativa, la app y la cuenta de WhatsApp Business de prueba quedan bajo el portafolio de **Solem**. Para el código no cambia nada: solo son valores del `.env`.

- Usar **solo el número de prueba** que da Meta. No registrar el número real de la cooperativa en la cuenta de Solem: quedaría ligado a ella y habría que migrarlo.
- Cuando exista el portafolio de la cooperativa, crear ahí la cuenta de WhatsApp Business definitiva (y su app, o agregar la cuenta a la misma app), registrar el número real **directamente en esa cuenta**, y cambiar en el `.env` `WHATSAPP_WABA_ID`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN` (usuario del sistema del portafolio nuevo) y, si cambia la app, `WHATSAPP_APP_SECRET` y el webhook.
- Las plantillas no pasan solas de una cuenta a otra: hay que crearlas y aprobarlas de nuevo en la definitiva.
- Si el número real llegara a quedar en la cuenta de Solem, Meta permite moverlo a otra cuenta de WhatsApp Business ([guía de migración de números](https://developers.secure.facebook.com/docs/whatsapp/business-management-api/guides/migrating-phone-numbers-between-wabas-programmatically)), pero es un trámite que conviene evitar.
- Los datos de los clientes que lleguen en esta etapa son de prueba. Si se prueba con clientes reales, Solem actúa como encargado del tratamiento de la cooperativa (Ley 1581): dejarlo por escrito.
