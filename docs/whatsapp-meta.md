# WhatsApp Cloud API: dónde sacar cada ID

El código ya está listo. Solo falta poner estos valores en `infra/.env` y reiniciar con `docker compose up -d`.
Los nombres de los menús pueden variar un poco; Meta cambia el panel con frecuencia.

## 0. Antes de empezar

1. Portafolio comercial (Meta Business) creado: "Uno movil popayan" en [business.facebook.com](https://business.facebook.com).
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
