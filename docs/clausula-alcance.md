# Cláusula de alcance (borrador para el contrato)

Redactada a partir de [alcance-funcional.md](alcance-funcional.md). Los campos en blanco
(`_____`) se negocian. **No la ha revisado un abogado**: hazla revisar antes de firmar.

---

## CLÁUSULA — OBJETO Y ALCANCE DE LOS SERVICIOS

**PRIMERA. OBJETO.** EL CONTRATISTA se obliga con EL CONTRATANTE a desarrollar, implementar y
poner en funcionamiento un sistema de despacho de servicios de transporte, compuesto por (i) un
servidor de aplicaciones y base de datos, (ii) la integración con el canal oficial de WhatsApp
Business del CONTRATANTE, y (iii) aplicaciones móviles para el personal administrativo y para
los conductores, conforme al alcance y a las fases descritas en la cláusula siguiente.

**SEGUNDA. ALCANCE.** El alcance se divide en las fases y entregables descritos a continuación.
Las partes reconocen que la Fase 0 se encuentra desarrollada y en operación a la fecha de firma
de este contrato.

### 2.1. Fase 0 — Recepción automática de solicitudes por WhatsApp *(entregada)*

Las partes declaran que, a la fecha de firma, el siguiente alcance se encuentra desarrollado,
instalado y en funcionamiento:

a) **Integración con el canal oficial de WhatsApp.** Conexión del número de WhatsApp del
CONTRATANTE con el sistema, mediante la WhatsApp Cloud API de Meta Platforms, Inc., de modo que
los mensajes de los clientes ingresen al sistema en tiempo real.

b) **Registro automático de clientes.** Creación y actualización automática de la ficha del
cliente a partir de su número telefónico y su nombre de perfil de WhatsApp, sin digitación
manual.

c) **Apertura automática de solicitudes de servicio.** Generación de una solicitud por cada
contacto del cliente, agrupando en una misma solicitud los mensajes sucesivos recibidos dentro
de una ventana de tiempo parametrizable, fijada inicialmente en treinta (30) minutos.

d) **Captura de ubicación.** Almacenamiento de las coordenadas geográficas y la dirección
cuando el cliente comparte su ubicación por WhatsApp.

e) **Respuesta automática de acuse de recibo.** Envío automático al cliente de un mensaje de
confirmación de recepción de su solicitud, cuyo texto es parametrizable por EL CONTRATANTE.

f) **Historial de conversaciones.** Registro y conservación de todos los mensajes recibidos y
enviados, con fecha y hora, asociados al cliente y a la solicitud correspondiente, incluyendo el
contenido original remitido por el proveedor de mensajería como respaldo.

g) **Coexistencia con la operación manual.** Registro en el historial de las respuestas que el
personal del CONTRATANTE envíe manualmente desde la aplicación WhatsApp Business instalada en el
teléfono de la oficina, con marcación de la solicitud como atendida por ese medio, de forma que
la operación manual actual pueda continuar sin interrupción.

h) **Ciclo de estados de la solicitud.** Implementación de los estados: Nueva, Publicada,
Asignada, En curso, Finalizada y Cancelada.

i) **Seguridad del canal.** Validación de la firma criptográfica de cada notificación entrante y
control de mensajes duplicados, a fin de impedir el ingreso de solicitudes no originadas en el
canal oficial.

j) **Infraestructura y despliegue.** Instalación del sistema en servidor virtual privado
mediante contenedores Docker, con base de datos PostgreSQL, cifrado HTTPS con renovación
automática de certificado, verificación del estado del servicio y documentación de instalación y
operación.

### 2.2. Fase 1 — Bandeja de solicitudes para la administración

a) Aplicación móvil para el personal administrativo del CONTRATANTE, con autenticación de
usuario.

b) Bandeja de solicitudes entrantes que se actualiza en tiempo real, sin necesidad de recargar.

c) Visualización del detalle de cada solicitud: cliente, historial de mensajes, dirección y
ubicación.

d) Posibilidad de responder al cliente desde la aplicación y de modificar el estado de la
solicitud.

**Plazo de entrega:** _____ días calendario contados desde _____.

### 2.3. Fase 2 — Aplicación del conductor y asignación manual del servicio

a) Aplicación móvil para conductores, con autenticación de usuario, y registro en el sistema de
los conductores y de los móviles o vehículos de la cooperativa.

b) **Publicación de la solicitud a todos los conductores.** Al generarse una solicitud, el
sistema la pone a disposición de la totalidad de los conductores habilitados y en servicio, con
la dirección y la ubicación informadas por el cliente.

c) **Manifestación de interés.** Cada conductor podrá manifestar desde su aplicación su interés
en atender la solicitud; el sistema registrará a todos los conductores interesados, con la fecha
y hora de su manifestación.

d) **Asignación manual por la administración.** El panel administrativo mostrará cada solicitud
con la relación de los conductores que manifestaron interés, y dispondrá de una acción que
permita asignar la solicitud a uno solo de ellos. **Las partes reconocen y aceptan expresamente
que la asignación del conductor y del móvil es una decisión manual y discrecional del personal
administrativo del CONTRATANTE, quien la adopta según su propio criterio operativo, usualmente la
cercanía del vehículo. EL CONTRATISTA no desarrollará mecanismos de asignación automática, de
cálculo de rutas, de distancias o de tarifas, ni responde por el criterio con que se realice la
asignación.**

e) **Efectos de la asignación.** Al asignarse la solicitud, el conductor elegido queda registrado
como responsable del servicio y las manifestaciones de interés de los demás conductores quedan
cerradas, informándoles que el servicio ya fue asignado.

f) **Avisos dentro de las aplicaciones.** Realizada la asignación, el sistema mostrará un aviso
de servicio asignado tanto al personal administrativo, como confirmación de la operación, como al
conductor asignado, informándole el servicio a su cargo.

g) **Confirmación automática al cliente por WhatsApp.** El sistema enviará automáticamente al
cliente, por el canal oficial de WhatsApp, un mensaje confirmando su servicio e informándole el
nombre del conductor y el móvil asignados.

h) **Avance del servicio.** Registro por parte del conductor del inicio y la finalización del
servicio, así como su cancelación.

**Plazo de entrega:** _____ días calendario contados desde _____.

### 2.4. Fase 3 — Control de la mensualidad de los conductores

Esta fase comprende exclusivamente el control, por parte de la administración del CONTRATANTE, de
la cuota mensual que los conductores pagan al CONTRATANTE. No comprende el cobro a los clientes
del servicio de transporte.

a) Registro del valor de la cuota mensual a cargo de cada conductor y de los pagos que este
realice, con su fecha.

b) Determinación del estado de cada conductor como al día o en mora, con indicación de los
períodos y del valor pendiente.

c) Listado de los conductores en mora, para el seguimiento por parte de la administración.

**Plazo de entrega:** _____ días calendario contados desde _____.

**TERCERA. EXCLUSIONES.** Salvo pacto expreso y por escrito, no forman parte del alcance:

(i) el módulo de administración de clientes y de consulta de historial, el cual las partes
excluyen expresamente del presente contrato;

(ii) todo mecanismo de asignación automática de servicios, de cálculo de rutas, distancias,
tiempos o tarifas, y de rastreo satelital permanente de los vehículos;

(iii) la recepción de pagos en línea, la integración de pasarelas de pago y el recaudo de las
cuotas de los conductores, limitándose la Fase 3 al registro y control de los pagos que el
CONTRATANTE reciba por sus propios medios;

(iv) la publicación de las aplicaciones en Google Play o App Store y las cuentas de desarrollador
que ello requiera;

(v) el desarrollo para el sistema operativo iOS, limitándose las aplicaciones móviles al sistema
operativo Android;

(vi) la integración con sistemas contables, de facturación electrónica o con terceros no
mencionados expresamente;

(vii) la migración de datos históricos provenientes de otros sistemas;

(viii) el suministro de equipos, teléfonos o planes de datos;

(ix) la capacitación del personal más allá de _____ sesiones; y

(x) toda funcionalidad no descrita en la cláusula segunda.

**CUARTA. SERVICIOS Y COSTOS DE TERCEROS.** EL CONTRATANTE será titular y responsable de las
cuentas y servicios de terceros necesarios para la operación, en particular la cuenta de WhatsApp
Business de Meta Platforms, Inc., el nombre de dominio y el servidor virtual privado, así como de
los costos periódicos que estos generen, incluidos los cargos que Meta cobre por el envío de
mensajes. EL CONTRATISTA no responde por la suspensión, modificación, descontinuación o cambio de
condiciones, precios o políticas de dichos servicios, ni por fallas atribuibles a ellos.

**QUINTA. OBLIGACIONES DEL CONTRATANTE.** Para el cumplimiento de los plazos, EL CONTRATANTE se
obliga a: (i) entregar oportunamente los accesos, credenciales y autorizaciones de las cuentas
señaladas en la cláusula cuarta; (ii) suministrar la información de los conductores y de los
móviles de la cooperativa requerida para la Fase 2; (iii) designar una persona de contacto con
capacidad de decisión y resolver las consultas del CONTRATISTA dentro de _____ días hábiles; y
(iv) revisar y pronunciarse sobre cada entregable dentro del plazo previsto en la cláusula sexta.
Los plazos de entrega se suspenderán por el tiempo que EL CONTRATANTE demore en cumplir estas
obligaciones.

**SEXTA. RECEPCIÓN Y APROBACIÓN DE ENTREGABLES.** EL CONTRATISTA notificará por escrito la
terminación de cada fase. EL CONTRATANTE contará con _____ días hábiles para revisarla y formular
por escrito las observaciones relativas a funcionalidades comprendidas en el alcance que no operen
conforme a lo descrito. Vencido dicho plazo sin observaciones, la fase se entenderá recibida y
aprobada a satisfacción. Las observaciones referidas a funcionalidades no incluidas en el alcance
se tramitarán como cambios conforme a la cláusula séptima.

**SÉPTIMA. CAMBIOS AL ALCANCE.** Toda funcionalidad adicional o modificación de lo descrito en la
cláusula segunda requerirá acuerdo escrito y suscrito por las partes, en el que se precisen su
descripción, su valor y el efecto sobre los plazos de entrega.
