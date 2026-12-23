# Instalación en el VPS (fase 0)

Objetivo: que un mensaje de WhatsApp llegue a `https://api-unomovil.solemdev.com/webhook/whatsapp` y quede guardado en PostgreSQL.

Probado para Ubuntu 22.04, 2 vCPU, 2 GB de RAM. Consumo esperado: unos 600 MB entre PostgreSQL, la API y Caddy.

## 1. DNS y firewall

1. En el proveedor del dominio `solemdev.com`, crea un registro **A** `api-unomovil` apuntando a la **IP pública** del VPS (no a la 172.26.x.x, que es privada).
2. En la consola de AWS (Lightsail > Networking, o el Security Group si es EC2), abre los puertos **80** y **443** TCP. El 22 ya debería estar abierto.
3. Comprueba desde tu PC: `nslookup api-unomovil.solemdev.com` debe devolver la IP pública.

## 2. Docker

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
sudo usermod -aG docker ubuntu   # luego cierra sesión y vuelve a entrar
```

## 3. Código y configuración

```bash
git clone https://github.com/AndresArias28/movil-uno-repo.git
cd movil-uno-repo/infra
cp .env.example .env
nano .env   # pon POSTGRES_PASSWORD (openssl rand -hex 24) y WHATSAPP_VERIFY_TOKEN
docker compose up -d --build
docker compose logs -f api
```

Prueba: `curl https://api-unomovil.solemdev.com/health` debe responder `{"ok":true}`.

La primera compilación de la imagen puede tardar varios minutos con 2 GB de RAM; el swap de 2 GB que ya tienes la cubre.

## 4. Conectar WhatsApp (Meta)

Guía detallada de dónde sacar cada ID: [whatsapp-meta.md](whatsapp-meta.md).

1. En [Meta for Developers](https://developers.facebook.com/apps), crea una app tipo **Business** ligada a la cuenta de Meta Business de la cooperativa y agrega el producto **WhatsApp**.
2. En WhatsApp > Configuración de la API copia el **Phone number ID**, el **WhatsApp Business Account ID** y un token. Para producción crea un **usuario del sistema** en Meta Business con token permanente (el token temporal dura 24 horas).
3. En Configuración de la app > Básica copia el **App Secret**.
4. Pon los valores en `infra/.env` y ejecuta `docker compose up -d`.
5. En WhatsApp > Configuración > Webhook:
   - URL de devolución: `https://api-unomovil.solemdev.com/webhook/whatsapp`
   - Token de verificación: el mismo `WHATSAPP_VERIFY_TOKEN` del `.env`
   - Suscríbete al campo **messages**. Si el número está en coexistencia con la app WhatsApp Business, suscríbete también a **smb_message_echoes**, para que las respuestas enviadas desde el celular queden en el historial.
6. Escribe desde tu celular al número de prueba. En `docker compose logs api` debe aparecer el mensaje, y debes recibir la respuesta automática.

## Variante: VPS compartido (instalación actual)

El VPS de Lightsail ya corre otros dos servicios con nginx en 80/443, así que ahí **no** se usa Caddy ni los pasos 2 y 3.

- Carpeta en el servidor: `/home/ubuntu/apps/movil-uno`, con `docker-compose.yml`, `docker-compose.vps.yml` y `.env` (incluye `COMPOSE_FILE`, que une los dos archivos).
- La API escucha solo en `127.0.0.1:3335`. El sitio de nginx es `infra/nginx-api-unomovil.conf` y el certificado lo renueva certbot (webroot `/var/www/html`).
- Docker es el paquete `docker.io` de Ubuntu y se usa con `sudo`. No instalar además `docker-ce`.
- Cambiar el `.env`: `nano .env && sudo docker compose up -d`.
- Actualizar la API, desde el PC en `backend/` (la imagen no se compila en el servidor para no quitarle RAM a los otros servicios):

```bash
docker build --platform linux/amd64 -t movil-uno-api:latest .
docker save movil-uno-api:latest | gzip | ssh -i LLAVE.pem ubuntu@IP_DEL_VPS 'gunzip | sudo docker load && cd ~/apps/movil-uno && sudo docker compose up -d'
```

## Operación

- Ver registros: `docker compose logs -f api`
- Actualizar: `git pull && docker compose up -d --build`
- Respaldo manual: `docker compose exec db pg_dump -U unomovil unomovil | gzip > respaldo-$(date +%F).sql.gz`
