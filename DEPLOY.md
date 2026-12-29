# Ubuntu 24.04 Serverga deploy qo'llanma

## Talablar

- Ubuntu 24.04 LTS
- Domain nomi (masalan, `resca.uz`)
- 80 va 443 portlar ochiq

---

## 1. Serverni tayyorlash

```bash
ssh user@server-ip

sudo apt update && sudo apt upgrade -y

sudo apt install -y git curl nginx certbot python3-certbot-nginx

curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker
```

## 2. Loyihani yuklash

```bash
cd /opt
sudo git clone <repo-url> restocrm
sudo chown -R $USER:$USER restocrm
cd restocrm
```

## 3. Muhit sozlamalari

```bash
cat > backend/.env << EOF
DATABASE_URL=postgresql+psycopg://restouser:restopass@db:5432/restocrm
JWT_SECRET=$(openssl rand -hex 32)
OWNER_PASSWORD=$(openssl rand -hex 8)
JWT_ALG=HS256
JWT_EXPIRES_MINUTES=10080
CORS_ORIGINS=https://resca.uz
EOF
chmod 600 backend/.env
```

Fayl bor bo'lsa, bu buyruqni qayta bajarmang: kalit almashsa, hamma qaytadan kirishi kerak bo'ladi.
`JWT_SECRET` tasodifiy belgilar bo'lishi kerak, `$(openssl ...)` matnining o'zi emas.
`OWNER_PASSWORD` faqat bo'sh bazada, birinchi ishga tushishda egasi akkauntini ochish uchun ishlatiladi.

## 4. Ishga tushirish

Avval 8-bo'limdagi firewall buyruqlarini bajaring (80 va 443 ochiq bo'lmasa SSL olinmaydi), keyin:

```bash
bash deploy/deploy.sh
```

Skript konteynerlarni quradi, SSL sertifikat oladi, nginx ni `deploy/nginx-resca.uz.conf` bilan sozlaydi va saytni tekshiradi.

## 8. Firewall

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

## 9. Yangi versiya chiqarish

```bash
cd /opt/restocrm
git pull
bash deploy/deploy.sh
```

## 10. Backup

```bash
docker compose -f docker-compose.prod.yml exec db pg_dump -U restouser restocrm > /opt/restocrm/dump-$(date +%Y%m%d).sql

# Cron
crontab -e
# 0 3 * * * docker compose -f /opt/restocrm/docker-compose.prod.yml exec -T db pg_dump -U restouser restocrm > /opt/restocrm/dump-$(date +\%Y\%m\%d).sql
```

## 11. Xizmatlar

| Xizmat    | URL                              |
|-----------|----------------------------------|
| Frontend  | https://resca.uz                 |
| Backend   | https://resca.uz/api/docs        |
| PostgreSQL| faqat ichki tarmoq (`db:5432`)   |

## 12. Muammolar

**Backend ishga tushmayapti:**
```bash
docker compose -f docker-compose.prod.yml logs backend
docker compose -f docker-compose.prod.yml logs db
```

**Frontend backendga ulana olmayapti:**
```bash
sudo nginx -t
curl http://127.0.0.1:8001/api/healthz
```

**Port band:**
```bash
sudo lsof -i :80
sudo lsof -i :443
```
